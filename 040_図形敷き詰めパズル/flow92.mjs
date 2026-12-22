import { watch, result } from "./measure92.mjs";
import { preview } from "vite";
import { chromium, webkit } from "playwright-core";
import fs from "node:fs";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 4293 } });
const rows = [];
try {
  for (const engine of [chromium, webkit]) {
    const b = await engine.launch(
      engine === chromium ? { channel: "chrome" } : {},
    );
    try {
      for (const [width, height] of [
        [390, 844],
        [320, 568],
        [844, 390],
      ]) {
        const p = await b.newPage({
          viewport: { width, height },
          hasTouch: true,
          isMobile: true,
        });
        p.setDefaultTimeout(10000);
        const click = (id) => p.click("#" + id),
          state = () =>
            p.evaluate(() => JSON.parse(localStorage["sb4-current"]));
        async function solveAndContinue(g) {
          for (const part of g.a.parts) {
            await p.evaluate((cells) => {
              for (const q of cells)
                document
                  .querySelector('.board [data-q="' + q + '"]')
                  .dispatchEvent(
                    new KeyboardEvent("keydown", {
                      key: "Enter",
                      bubbles: true,
                    }),
                  );
            }, part);
            await click("confirm");
          }
          await p.waitForSelector("#skip");
          await p.evaluate(() => {
            const button = document.querySelector("#skip");
            button.click();
            button.click();
          });
        }
        await p.goto(server.resolvedUrls.local[0]);
        await click("start");
        await click("modeMenu");
        await click("mode1");
        for (const q of [0, 1, 1024])
          await p.locator('.board [data-q="' + q + '"]').tap();
        await click("confirm");
        await click("hint");
        await click("more");
        await click("more");
        await p.waitForSelector("#applyHint");
        await watch(p);
        await click("applyHint");
        rows.push({ engine: engine.name(), width, ...(await result(p)) });
        await click("home");
        await click("recommend");
        await click("stage0");
        await p.waitForSelector("#confirm");
        const g = await state();
        assert.equal(g.s.source, "RECOMMEND");
        await solveAndContinue(g);
        await p.waitForSelector(".board:not(.finished)");
        const next = await state();
        assert.equal(next.s.source, "RECOMMEND");
        assert.notEqual(next.a.key, g.a.key);
        console.log(
          engine.name(),
          width,
          "hint clear, next recommendation",
          next.a.number,
        );
        if (width === 390) {
          for (const [screen, first, key] of [
            ["daily", "dailyStart", "sb6-daily"],
            ["journey", "stage0", "sb4-current"],
            ["infinite", "g0", "sb4-current"],
          ]) {
            if (await p.locator("#home").isVisible()) await click("home");
            await click(screen);
            await click(first);
            await p.waitForSelector("#confirm");
            const current = await p.evaluate(
              (k) => JSON.parse(localStorage[k]),
              key,
            );
            await solveAndContinue(current);
            if (screen === "daily") {
              await p.waitForSelector("#start");
              assert.equal(
                await p.evaluate(() => JSON.parse(localStorage.getItem("sb6-daily"))),
                null,
              );
            } else {
              await p.waitForSelector(".board:not(.finished)");
              const after = await state();
              assert.notEqual(after.a.key, current.a.key);
              if (screen === "journey") assert.equal(after.s.source, "JOURNEY");
              else assert(after.infinite && after.a.grade === current.a.grade);
            }
            console.log(engine.name(), screen, "clear and continue");
          }
        }
        await p.close();
        fs.writeFileSync("results/v095/flow.json", JSON.stringify(rows));
      }
    } finally {
      await b.close();
    }
  }
} finally {
  server.httpServer.close();
}
