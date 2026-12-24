import { watch, result } from "./measure92.mjs";
import { preview } from "vite";
import { chromium, webkit } from "playwright-core";
import fs from "node:fs";
import assert from "node:assert/strict";
const root = "results/v100/",
  rows = [];
const bank = JSON.parse(fs.readFileSync("dist/set.json"))
  .map((a, i) => ({ ...a, number: i + 1 }))
  .sort((a, b) => a.cells.length - b.cells.length);
const server = await preview({ preview: { host: "127.0.0.1", port: 4292 } });
try {
  for (const engine of [chromium, webkit]) {
    const b = await engine.launch(
      engine === chromium ? { channel: "chrome" } : {},
    );
    try {
      const p = await b.newPage({
        hasTouch: true,
        isMobile: true,
        viewport: { width: 390, height: 844 },
      });
      p.setDefaultTimeout(12000);
      p.on("pageerror", console.error);
      await p.goto(server.resolvedUrls.local[0]);
      await p.click("#start");
      await p.waitForSelector("#hint");
      const game = await p.evaluate(() =>
        JSON.parse(localStorage["sb4-current"]),
      );
      await p.click("#home");
      for (const [width, height] of [
        [390, 844],
        [320, 568],
        [375, 667],
        [375, 812],
        [430, 932],
        [844, 390],
        [1280, 720],
        [1280, 900],
        [390, 650],
      ]) {
        await p.setViewportSize({ width, height });
        for (const [i, a] of [bank[0], bank[65], bank.at(-1)].entries()) {
          const zoom = i === 2,
            theme = rows.length % 4;
          await p.evaluate(
            ({ game, a }) => {
              game.a = a;
              game.parts = a.parts.slice(0, -1);
              Object.assign(game.s, {
                start: Date.now(),
                id: a.id,
                mode: "タップ",
                auto: true,
              });
              localStorage["sb4-current"] = JSON.stringify(game);
            },
            { game, a },
          );
          await p.reload();
          await p.click("#resume");
          await p.waitForSelector("#confirm");
          await p.evaluate((i) => {
            const e = document.querySelector("#liveTheme");
            e.selectedIndex = i;
            e.dispatchEvent(new Event("change"));
          }, theme);
          if (zoom) await p.click("#zoom");
          await p.evaluate((part) => {
            for (const q of part)
              document
                .querySelector('.board [data-q="' + q + '"]')
                .dispatchEvent(
                  new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
                );
          }, a.parts.at(-1));
          if (zoom) await p.click("#center");
          const shot = async (stage) => {
            if (width === 390 && height === 844)
              await p.screenshot({
                path: root + engine.name() + i + stage + ".png",
              });
          };
          await shot("before");
          await watch(p);
          await p.click("#confirm");
          await p.waitForSelector("#skip");
          await p.waitForTimeout(260);
          await shot("during");
          const d = await result(p);
          await shot("after");
          rows.push({
            engine: engine.name(),
            width,
            height,
            theme,
            zoom,
            number: a.number,
            size: a.cells.length,
            ...d,
          });
          fs.writeFileSync(root + "geometry.json", JSON.stringify(rows));
          console.log(rows.length, width, height, a.number, d.max, d.shift);
          await p.getByText("作品を保存しました", { exact: true }).waitFor();
          await p.evaluate(() => {
            const b = document.querySelector("#skip");
            b.click();
            b.click();
          });
          await p.waitForSelector(".board:not(.finished)");
          await p.click("#home");
        }
      }
    } finally {
      await b.close();
    }
  }
} finally {
  server.httpServer.close();
}
assert.equal(rows.length, 54);
