import { preview } from "vite";
import { chromium } from "playwright-core";
import fs from "node:fs";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 4214 } });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  p.setDefaultTimeout(9000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto(server.resolvedUrls.local[0]);
  await p.click("#settings");
  await p.selectOption("#motion", "0");
  await p.click("#home");
  await p.click("#infinite");
  await p.click("#g0");
  await p.waitForSelector("#hint");
  const start = Date.now(),
    keys = [],
    samples = [];
  for (let i = 0; i < 200; i++) {
    const a = await p.evaluate(
      () => JSON.parse(localStorage.getItem("sb4-current")).a,
    );
    assert.notEqual(keys.at(-1), a.key);
    keys.push(a.key);
    await p.evaluate((parts) => {
      document.querySelector("#mode1").click();
      return new Promise((ok) =>
        queueMicrotask(async () => {
          for (const b of parts) {
            for (const q of b) {
              const tile = document.querySelector(
                '.board [data-q="' + q + '"]',
              );
              const ev = {
                pointerId: 1,
                isPrimary: true,
                button: 0,
                bubbles: true,
              };
              const node = tile.parentElement;
              const before = node.setPointerCapture;
              node.setPointerCapture = () => {};
              tile.dispatchEvent(new PointerEvent("pointerdown", ev));
              tile.dispatchEvent(new PointerEvent("pointerup", ev));
              node.setPointerCapture = before;
            }
            document.querySelector("#confirm").click();
            await Promise.resolve();
          }
          ok();
        }),
      );
    }, a.parts);
    await p.waitForSelector("#skip");
    assert.equal(await p.locator("#rating,#saveArt,#skipFx").count(),0);
    samples.push(
      await p.evaluate(() => ({
        heap: performance.memory.usedJSHeapSize,
        dom: document.querySelectorAll("*").length,
      })),
    );
    if (i < 199) {
      await p.click("#skip");
      await p.waitForSelector("#hint");
    }
  }
  assert.deepEqual(errors, []);
  const data = {
    n: keys.length,
    distinct: new Set(keys).size,
    ms: Date.now() - start,
    heap: Math.max(...samples.map((x) => x.heap)),
    dom: Math.max(...samples.map((x) => x.dom)),
    samples,
  };
  fs.writeFileSync("results/v7/stress.json", JSON.stringify(data, null, 2));
  console.log(data.n, data.distinct, data.ms, data.heap, data.dom);
} finally {
  await browser.close();
  server.httpServer.close();
}
