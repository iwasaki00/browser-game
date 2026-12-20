import { preview } from "vite";
import { chromium, webkit } from "playwright-core";
import fs from "node:fs";
import assert from "node:assert/strict";
import { watch, result } from "./measure92.mjs";
import { blank, guide } from "./src/guide.ts";
const root = "results/v092/stability/";
const { p: target, answers } = JSON.parse(fs.readFileSync(root + "logic.json"));
const file = fs
  .readdirSync("dist/assets")
  .find((x) => x.startsWith("guideWorker-"));
const server = await preview({ preview: { host: "127.0.0.1", port: 4294 } });
const rows = [],
  workers = [],
  checks = [];
try {
  for (const engine of [chromium, webkit]) {
    const b = await engine.launch(
      engine === chromium ? { channel: "chrome" } : {},
    );
    try {
      const page = await b.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      page.setDefaultTimeout(15000);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const click = (id) => page.click("#" + id);
      const state = () =>
        page.evaluate(() => JSON.parse(localStorage.getItem("sb4-current")));
      async function scan(screen) {
        const found = await page.evaluate(() => {
          const root = document.getElementById("app");
          return [
            root.querySelectorAll(
              "#png,#saveArt,#sheet,#editor,#rating,#ratingPanel,#rate,#comment,#fun,#skipFx",
            ).length,
            ...(root.textContent.match(
              /PNG|コレクションボード|任意評価|評価する|評価を保存|体感難易度|面白さ|達成感|コメント|画像を保存|画像を共有/g,
            ) || []),
          ];
        });
        assert.deepEqual(found, [0], screen + " " + found);
        checks.push({ engine: engine.name(), screen });
      }
      await page.goto(server.resolvedUrls.local[0]);
      await page.waitForSelector("#start");
      await scan("home");
      await click("start");
      await click("modeMenu");
      await click("mode1");
      const seen = new Set();
      for (let n = 1; n <= 30; n++) {
        await page.waitForSelector("#confirm");
        const { a } = await state();
        assert(!seen.has(a.key));
        seen.add(a.key);
        const theme = (n - 1) % 4,
          zoom = n % 5 === 0;
        await page.evaluate((i) => {
          const el = document.getElementById("liveTheme");
          el.selectedIndex = i;
          el.dispatchEvent(new Event("change"));
        }, theme);
        for (let i = 0; i < a.parts.length; i++) {
          if (i === 1 && [6, 16, 26].includes(n)) {
            const before = await state();
            await page.reload();
            await click("resume");
            await page.waitForSelector("#confirm");
            const after = await state();
            assert.equal(after.s.start, before.s.start);
            assert.deepEqual(after.parts, before.parts);
            assert.equal(after.a.key, a.key);
          }
          const last = i === a.parts.length - 1;
          if (last && zoom) await click("zoom");
          await page.evaluate((part) => {
            for (const q of part)
              document
                .querySelector('.board [data-q="' + q + '"]')
                .dispatchEvent(
                  new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
                );
          }, a.parts[i]);
          if (last) {
            if (zoom) await click("center");
            await scan("play");
            await watch(page);
          }
          await click("confirm");
        }
        const d = await result(page);
        await page.getByText("作品を保存しました", { exact: true }).waitFor();
        await scan("complete");
        assert.equal(d.shift ?? 0, 0);
        assert.equal(await page.locator("#skip").innerText(), "次の問題へ");
        rows.push({
          engine: engine.name(),
          n,
          number: a.number,
          theme,
          zoom,
          ...d,
        });
        fs.writeFileSync(root + "play.json", JSON.stringify(rows));
        if (n % 5 === 0)
          console.log(engine.name(), n, a.number, d.max, d.shift);
        if (n < 30) {
          await page.evaluate(() => {
            const b = document.getElementById("skip");
            b.click();
            b.click();
          });
          await page.waitForSelector(".board:not(.finished)");
        }
      }
      await click("options");
      await scan("options");
      await click("closeOptions");
      await click("home");
      for (const screen of ["gallery", "settings", "records", "dashboard"]) {
        await click(screen);
        if (screen === "gallery") {
          await page.waitForSelector("#art0");
          await scan(screen);
          await click("art0");
          await page.waitForSelector("#master");
        }
        if (screen === "dashboard") await page.waitForSelector("#badges");
        await scan(screen === "gallery" ? "detail" : screen);
        await click("home");
      }
      const first = guide(target, blank());
      assert.equal(first.status, "MOVE");
      for (const reuse of [false, true]) {
        const replies = await page.evaluate(
          async ({ file, target, s, reuse }) => {
            const create = () =>
              new Worker("./assets/" + file, { type: "module" });
            const replies = [];
            let worker;
            for (let i = 0; i < 5; i++) {
              if (!worker) worker = create();
              const request = (task) =>
                new Promise((resolve, reject) => {
                  const t = setTimeout(
                    () => reject(Error("worker timeout")),
                    5000,
                  );
                  worker.onmessage = (e) => {
                    clearTimeout(t);
                    resolve(e.data);
                  };
                  worker.onerror = (e) => reject(Error(e.message));
                  worker.postMessage({ p: target, s, basic: true, task });
                });
              if (!(await request("warm")).ready) throw Error("worker failed");
              replies.push(await request("lab"));
              if (!reuse) {
                worker.terminate();
                worker = null;
              }
            }
            worker?.terminate();
            return replies;
          },
          { file, target, s: blank(), reuse },
        );
        for (const r of replies) {
          assert.deepEqual(r.move.row, first.move.row);
          assert.equal(r.move.level, first.move.level);
          assert.equal(r.verified, true);
          assert(
            answers.every(
              (a) => a.includes(String(r.move.row)) === (r.move.level === 1),
            ),
          );
          workers.push({
            engine: engine.name(),
            reuse,
            status: r.status,
            row: r.move.row,
            level: r.move.level,
            opposite: r.opposite,
          });
        }
      }
      assert.deepEqual(errors, []);
      fs.writeFileSync(
        root + "workers.json",
        JSON.stringify({ workers, checks }, null, 2),
      );
    } finally {
      await b.close();
    }
  }
} finally {
  server.httpServer.close();
}
