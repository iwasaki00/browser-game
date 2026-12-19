import { preview } from "vite";
import { chromium, webkit } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const server = await preview({ preview: { host: "127.0.0.1", port: 4227 } });
try {
  for (const engine of process.env.CAPTURES_ONLY
    ? [chromium]
    : [chromium, webkit]) {
    const browser = await engine.launch(
      engine === chromium ? { channel: "chrome" } : {},
    );
    try {
      for (const width of process.env.CAPTURES_ONLY
        ? [390, 1280]
        : [390, 320, 375, 430, 1280]) {
        const p = await browser.newPage({
          viewport: { width, height: width === 1280 ? 960 : 844 },
          isMobile: width < 600,
          hasTouch: width < 600,
        });
        p.setDefaultTimeout(15000);
        const errors = [];
        p.on("pageerror", (e) => {
          errors.push(e.message);
          console.error(e.message);
        });
        p.on("dialog", (d) => d.accept());
        const click = (id) => p.click("#" + id);
        const state = (k) =>
          p.evaluate((k) => JSON.parse(localStorage.getItem(k)), k);
        const shot = async (name, selector) => {
          await p.waitForSelector(selector);
          await p.evaluate(() => scrollTo(0, 0));
          assert(
            await p.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth + 1,
            ),
            name + " overflow " + width,
          );
          if (engine === chromium && [390, 1280].includes(width))
            if (process.env.FULL_SHOTS)
              await p.screenshot({
                path:
                  "results/v091/regression/screenshots/" +
                  width +
                  "-" +
                  name +
                  ".png",
                fullPage: true,
                animations: "disabled",
              });
        };
        await p.goto(server.resolvedUrls.local[0]);
        await click("journey");
        await shot("journey", "#stage0");
        await click("stage0");
        await p.waitForSelector("#hint");
        const saved = await state("sb4-current");
        await click("home");
        await click("recommend");
        await shot("recommend", "#stage0");
        for (let i = 0; i < 8; i++) await p.selectOption("#pick", String(i));
        await click("home");
        await click("dashboard");
        await shot("dashboard", "#badges");
        await p.getByText("章の進捗を見る", { exact: true }).click();
        await p.waitForSelector("#chapter0");
        await click("home");
        await click("challenge");
        await shot("challenge", "#launch");
        for (let i = 1; i < 7; i++)
          await p.selectOption("#trialMode", String(i));
        await click("launch");
        await click("normalPlay");
        await p.waitForSelector("#hint");
        assert((await state("sb7-trial")).normal);
        await click("home");
        await click("challenge");
        await click("continueTrial");
        await p.waitForSelector("#hint");
        assert.equal((await state("sb4-current")).s.start, saved.s.start);
        await click("home");
        if (width === 390 || width === 1280) {
          await click("challenge");
          await click("launch");
          for (let i = 0; i < 5; i++) {
            await p.waitForSelector("#hint");
            const a = (await state("sb7-board")).a;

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
            await p.waitForSelector("#saveArt");

            await click("skip");
          }
          await shot("session", ".routes .figures");
          assert.equal((await state("sb7-trial")).results.length, 5);
          await click("home");
          await click("gallery");
          await p.click("#sheet summary");
          await click("art0");
          await click("art1");
          await shot("board", "#montage");
          const [file] = await Promise.all([
            p.waitForEvent("download"),
            click("saveSheet"),
          ]);
          assert.equal(
            fs.readFileSync(await file.path()).readUInt32BE(16),
            1800,
          );
          await p.click("#sheet summary");
          await click("art0");
          await click("compare");
          await click("home");
        }
        await click("collectionLink");
        await p.locator("#collection button").first().click();
        await shot("forge", "#produce");
        if (width === 390) {
          await click("produce");
          await p.waitForSelector("#generated");
          await click("generated");
          await p.waitForSelector("#hint");
          const item = (await state("sb4-current")).a;
          assert.equal(item.grade, "BEGINNER");
          assert.equal(item.checks.exact, "UNIQUE");
        }
        assert.deepEqual(errors, []);
        console.log(engine.name(), width, "OK");
        await p.close();
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  server.httpServer.close();
}
