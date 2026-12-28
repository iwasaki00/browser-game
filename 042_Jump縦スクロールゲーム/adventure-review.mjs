import { chromium } from "playwright";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import fs from "node:fs";
const b = await chromium.launch();
try {
  const p = await b.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(pathToFileURL("adventure-media/index.html").href);
  for (const width of [360, 1100]) {
    await p.setViewportSize({ width, height: 800 });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.equal(await p.locator("img").count(), 12);
    assert.equal(await p.locator("button").count(), 7);
    for (let i = 0; i < 10; i++) {
      await p.selectOption("#metric", { index: i });
      assert.equal(await p.locator("#plot circle").count(), 10);
      assert(!/NaN|undefined/.test(await p.textContent("output")));
    }
    await p.selectOption("#metric", "fps");
    await p.screenshot({ path: ".tmp-sky-" + width + ".png" });
  }
  console.log(
    await p.evaluate(() => ({
      video: document.querySelector("video").duration,
      text: document.querySelector("#summary").textContent,
    })),
  );
  for (const href of await p.evaluate(() =>
    Array.from(document.querySelectorAll("[src],a"), (el) => el.src || el.href),
  ))
    assert(fs.existsSync(new URL(href)), href);
  if (await p.evaluate(() => !!document.querySelector("video").duration)) {
    await p.locator("button").nth(4).click();
    await p.waitForFunction(
      () => document.querySelector("video").currentTime > 66.5,
      {},
      { timeout: 5000 },
    );
  }
  assert.deepEqual(errors, []);
  const missing = [];
  for (const file of fs.readdirSync(".").filter((x) => x.endsWith(".md"))) {
    for (const [, s] of fs
      .readFileSync(file, "utf8")
      .matchAll(/\]\(([^)]+)\)/g)) {
      const key = s.split("#")[0];
      if (key && !key.startsWith("http") && !fs.existsSync(key))
        missing.push([file, key]);
    }
  }
  assert.deepEqual(missing, []);
  console.log("Layout, graph, local links OK");
} finally {
  await b.close();
}
