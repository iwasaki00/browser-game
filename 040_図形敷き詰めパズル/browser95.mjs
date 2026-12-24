import { preview } from "vite";
import { chromium, webkit } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { watch, result } from "./measure92.mjs";
import { norm, rotate, flip } from "./src/geometry.ts";
import { identify, category } from "./src/dualPlay.ts";
const root = "results/v100/",
  rows = [],
  long = process.argv.includes("--long"),
  server = await preview({
    preview: { port: long ? 4497 : 4496, host: "127.0.0.1" },
  });
const url = server.resolvedUrls.local[0];
try {
  for (const engine of long ? [chromium] : [chromium, webkit]) {
    const name = engine.name(),
      browser = await engine.launch(
        engine === chromium ? { channel: "chrome" } : {},
      );
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const errors = [];
    p.on("pageerror", (e) => {
      console.log(e.message);
      errors.push(e.message);
    });
    p.on("dialog", (d) => d.accept());
    p.setDefaultTimeout(14000);
    const click = (id) => p.click("#" + id),
      state = () =>
        p.evaluate(() => JSON.parse(localStorage["sb4-current"] || "null"));
    const shot = (id) =>
      p.screenshot({ path: root + name + "-" + id + ".png" });
    const wait = (id) => p.waitForSelector("#" + id);
    const mode = async (i) => {
      await click("modeMenu");
      await click("mode" + i);
      await p.waitForFunction(
        (i) =>
          document.querySelector("#modeMenu").textContent.startsWith("ABCD"[i]),
        i,
      );
    };
    const pick = async (n, infinite = false) => {
      await click(infinite ? "infinite" : "list");
      const old = await wait("baseSize");
      if (n) {
        await p.selectOption("#baseSize", String(n));
        await old.waitForElementState("hidden");
        await wait("baseSize");
      }
      if (!long) await shot(infinite ? "infinite" : "list" + n);
      await click(infinite ? "g0" : "p0");
      await wait("surface");
      if (await p.locator("#introOK").count()) {
        await shot("intro");
        await click("introOK");
      }
    };
    const tile = (q) => p.locator('.board [data-q="' + q + '"]');
    const center = async (q) => {
      const b = await tile(q).boundingBox();
      return [b.x + b.width / 2, b.y + b.height / 2];
    };
    const log = (v) => {
      rows.push({ name, ...v });
      fs.writeFileSync(
        root + (long ? "continuous" : "browser") + ".json",
        JSON.stringify(rows),
      );
    };
    const saved = async () => {
      await wait("skip");
      await p.getByText("作品を保存しました", { exact: true }).waitFor();
    };
    const fast = async () => {
      await p.evaluate(async () => {
        const g = JSON.parse(localStorage["sb4-current"]);
        for (const part of g.a.parts) {
          for (const q of part)
            document
              .querySelector('.board [data-q="' + q + '"]')
              .dispatchEvent(
                new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
              );
          const button = document.querySelector("#confirm");
          if (button.disabled) throw Error("confirm disabled " + part);
          button.click();
          await new Promise((r) => setTimeout(r, 0));
        }
      });
      await saved();
    };
    try {
      const at = Date.now();
      await p.goto(url);
      await p.waitForSelector("#start", { timeout: 6500 });
      console.log(name, "boot", Date.now() - at);
      if (long) {
        await p.evaluate(() => {
          localStorage.setItem("sb95-intro", "true");
          localStorage.setItem("sb4-mode", "1");
        });
        await p.reload();
        for (const [n, num] of [
          [0, 100],
          [10, 12],
          [11, 1],
          [12, 1],
          [13, 1],
          [14, 1],
          [-2, 1],
          [1, 1],
        ]) {
          await pick(n, true);
          for (let i = 0; i < num; i++) {
            await wait("confirm");
            const g = await state(),
              a = g.a;
            assert.equal(g.sizeChoice, n);
            assert(category(a, g.candidateSize));
            assert(category(a, n));
            assert.equal(a.grade, "BEGINNER");
            await fast();
            log({
              n,
              i,
              id: a.id,
              band: g.candidateSize,
              source: g.s.source,
              type: a.dual ? "dual" : a.shape.length <= 5 ? "small" : "large",
            });
            if (i % 10 === 0) console.log(n, i, g.s.source);
            if (i + 1 < num) await click("skip");
          }
          await click("home");
        }
      } else {
        await click("start");
        await wait("surface");
        await shot("single");
        await click("home");
        await pick(-1);
        await shot("mini");
        await click("home");
        await pick(11);
        await mode(1);
        await click("hint");
        await wait("more");
        await shot("hint1");
        await click("more");
        await shot("hint2");
        await click("more");
        await shot("hint3");
        await click("applyHint");
        await click("undo");
        await click("redo");
        await click("undo");
        const a = (await state()).a;
        assert(a.dual);
        for (const q of a.parts[0]) await tile(q).tap();
        await click("confirm");
        await click("zoom");
        await p.reload();
        await click("resume");
        await wait("surface");
        assert.deepEqual((await state()).parts, [a.parts[0]]);
        await p.waitForSelector(".board.large");
        await click("zoom");
        await click("undo");
        for (const [width, height] of [
          [320, 568],
          [375, 667],
          [375, 812],
          [430, 932],
          [844, 390],
          [1280, 720],
          [1280, 900],
          [390, 650],
          [390, 844],
        ]) {
          await p.setViewportSize({ width, height });
          await p.waitForTimeout(110);
          const layout = await p.evaluate(() => {
            const rect = (id) =>
              document.querySelector("#" + id).getBoundingClientRect();
            const v = [
              "piece0",
              "piece1",
              "modeMenu",
              "undo",
              "redo",
              "hint",
              "confirm",
            ].map((id) => rect(id));
            return {
              scroll: [
                document.documentElement.scrollWidth - innerWidth,
                document.documentElement.scrollHeight - innerHeight,
              ],
              min: Math.min(...v.map((t) => Math.min(t.width, t.height))),
              off: v.filter(
                (t) =>
                  t.x < 0 ||
                  t.right > innerWidth + 1 ||
                  t.y < 0 ||
                  t.bottom > innerHeight + 1,
              ).length,
            };
          });
          log({ width, height, layout });
          await shot("width" + width + "x" + height);
          assert(
            layout.min >= 43.99 &&
              layout.off === 0 &&
              layout.scroll.every((t) => t <= 0),
            JSON.stringify(layout),
          );
        }
        for (let m = 0; m < 4; m++) {
          if (m) {
            await click("home");
            await pick(11);
          }
          await mode(m);
          await click("options");
          await p.selectOption("#liveTheme", { index: m });
          await click("closeOptions");
          await shot("mode" + m);
          const a = (await state()).a;
          console.log(name, m, a.id);
          const parts = a.parts
            .slice()
            .sort((u, v) => identify(a.dual, u) - identify(a.dual, v));
          if (m === 3) {
            await click("pen1");
            const edges = parts.flatMap((row) =>
              row.flatMap((c) =>
                [1, 1024]
                  .filter((d) => row.includes(c + d))
                  .map((d) => [c, c + d]),
              ),
            );
            for (const [i, [x, y]] of edges.entries()) {
              const [u, v] = await center(x),
                [s, t] = await center(y);
              if (i === edges.length - 1) {
                await shot("before" + m);
                await watch(p);
              }
              await p.touchscreen.tap((u + s) / 2, (v + t) / 2);
            }
          } else
            for (const [i, row] of parts.entries()) {
              const index = identify(a.dual, row),
                last = i === parts.length - 1;
              if (index === 1 && identify(a.dual, parts[i - 1]) === 0)
                await shot("zero" + m);
              if (m === 0) {
                const c = row.find((x) =>
                  row.every((y) => [0, 1, 1024].includes(Math.abs(x - y))),
                );
                const [start, end] = row.filter((x) => x !== c);
                await p.mouse.move(...(await center(start)));
                await p.mouse.down();
                await p.mouse.move(...(await center(c)));
                await p.mouse.move(...(await center(end)));
                if (last) {
                  await shot("before" + m);
                  await watch(p);
                }
                await p.mouse.up();
              } else if (m === 1) {
                for (const q of row) await tile(q).tap();
                if (last) {
                  await shot("before" + m);
                  await watch(p);
                }
                await click("confirm");
              } else {
                await click("piece" + index);
                let form = (await state()).view.forms[index];
                for (
                  let r = 0;
                  r < 4 && String(form) !== String(norm(row));
                  r++
                ) {
                  await click("rotate");
                  form = rotate(form);
                }
                assert.equal(String(form), String(norm(row)));
                if (last) {
                  await shot("before" + m);
                  await watch(p);
                }
                await tile(row[0]).tap();
              }
            }
          const g = await result(p);
          await saved();
          await shot("after" + m);
          log({ m, id: a.id, g });
        }
        await click("home");
        if (engine === chromium) {
          await p.getByText("オフライン利用可能", { exact: true }).waitFor();
          await p.context().setOffline(true);
          await p.reload();
          await pick(10, true);
          await mode(1);
          await shot("offline");
          const g = await state();
          assert(g.a.dual);
          assert.notEqual(g.s.source, "FALLBACK");
          await click("hint");
          await wait("more");
          await click("dismiss");
          await p.reload();
          await click("resume");
          await wait("confirm");
          await fast();
          log({ offline: true, id: g.a.id, source: g.s.source });
        }
      }
      assert.deepEqual(errors, []);
    } catch (e) {
      await shot(long ? "long-error" : "error");
      console.log((await p.innerText("body")).slice(0, 300));
      throw e;
    } finally {
      await browser.close();
    }
  }
} finally {
  server.httpServer.close();
}
