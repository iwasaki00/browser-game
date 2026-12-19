import { preview } from "vite";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { rotate, norm } from "./src/geometry.ts";
const server = await preview({ preview: { host: "127.0.0.1", port: 4197 } });
const url = server.resolvedUrls.local[0];
const results = [];
try {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    for (const width of [390, 1280, 320]) {
      const mobile = width < 600,
        page = await browser.newPage({
          serviceWorkers: "block",
          viewport: { width, height: width === 320 ? 640 : 844 },
          hasTouch: mobile,
          isMobile: mobile,
        });
      page.setDefaultTimeout(6500);
      const errors = [];
      page.on("pageerror", (e) => {
        errors.push(e.message);
        console.log(e.message);
      });
      const click = (id) => page.locator("#" + id).click();
      const wait = (id) => page.waitForSelector("#" + id);
      const load = () =>
        page.evaluate(() => JSON.parse(localStorage.getItem("sb4-current")));
      const fit = async () =>
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      const tile = (q) => page.locator('.board i[data-q="' + q + '"]');
      const tap = (q) => (mobile ? tile(q).tap() : tile(q).click());
      await page.goto(url);
      await wait("start");
      await fit();
      await click("start");
      await wait("progress");
      await fit();
      const { a } = await load();
      console.log(width, a.parts);
      const row = a.parts[0];
      const points = await Promise.all(
        [1, 0, 1024].map(async (q) => {
          const box = await tile(q).boundingBox();
          return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        }),
      );
      const scroll = await page.evaluate(() => scrollY);
      if (mobile) {
        const session = await page.context().newCDPSession(page);
        for (const [i, p] of points.entries())
          await session.send("Input.dispatchTouchEvent", {
            type: i ? "touchMove" : "touchStart",
            touchPoints: [p],
          });
        await session.send("Input.dispatchTouchEvent", {
          type: "touchEnd",
          touchPoints: [],
        });
        await session.detach();
      } else {
        for (const [i, p] of points.entries()) {
          await page.mouse.move(p.x, p.y);
          if (!i) await page.mouse.down();
        }
        await page.mouse.up();
      }
      assert.equal(await page.evaluate(() => scrollY), scroll);
      assert.equal((await load()).parts.length, 1);
      await click("undo");
      assert.equal((await load()).parts.length, 0);
      await click("redo");
      await page.reload();
      await click("resume");
      assert.equal((await load()).parts.length, 1);
      await click("pause");
      await click("pause");
      await tap(row[0]);
      assert.equal((await load()).parts.length, 0);
      await click("modeMenu");
      await click("mode2");
      await click("flip");
      await click("flip");
      let shape = a.shape;
      for (let i = 0; i < 4 && String(shape) !== String(norm(row)); i++) {
        await click("rotate");
        shape = rotate(shape);
      }
      await tap(row[0]);
      assert.equal((await load()).parts.length, 1);
      await click("modeMenu");
      await click("mode1");
      for (const b of a.parts.slice(1)) {
        for (const q of b) await tap(q);
        await click("confirm");
      }
      await click("rating");
      await wait("rate");
      await page.selectOption("#fun", "4");
      await click("rate");
      await page.waitForSelector("#rate:disabled");
      assert(
        await page.evaluate(() => {
          const s = JSON.parse(localStorage.getItem("sb4-history"))[0];
          return (
            s.clear && s.fun === 4 && !s.debug && !s.answer && s.first >= 0
          );
        }),
      );
      await click("closeRating");
      await click("skip");
      await page.waitForFunction(
        (key) =>
          JSON.parse(localStorage.getItem("sb4-current"))?.a.key !== key &&
          localStorage.getItem("sb4-current"),
        a.key,
      );
      await click("star");
      await click("home");
      await click("favorites");
      await click("g0");
      await wait("p0");
      await click("home");
      await click("infinite");
      await click("g0");
      await wait("progress");
      const first = await load();
      assert(first.infinite && first.a.grade === "BEGINNER");
      page.once("dialog", (d) => d.accept());
      await click("options");
      await click("next");
      await wait("progress");
      assert.notEqual(first.a.key, (await load()).a.key);
      await click("home");
      await page.route("**/infinite-*.js", (r) => r.abort());
      await click("infinite");
      await click("g2");
      await wait("progress");
      assert.equal((await load()).s.source, "FALLBACK");
      assert.equal((await load()).a.grade, "NORMAL");
      await page.goto(url + "?lab");
      await click("tab10");
      await wait("row40");
      await fit();
      const search = await page.textContent("#bInfo");
      await click("row40");
      await click("bFav");
      await click("bVerify");
      await page.waitForFunction(() =>
        document.querySelector("#notice").textContent.includes("再検証"),
      );
      await click("tab11");
      await page.fill("#sBatch", "16");
      await click("sRun");
      await page.waitForSelector("#sRun:enabled");
      assert((await page.textContent("#sLog")).includes("UNIQUE"));
      await fit();
      await click("sSave");
      await click("tab10");
      await wait("row40");
      const t = Date.now(),
        [dl] = await Promise.all([
          page.waitForEvent("download"),
          click("bExport"),
        ]);
      const ms = Date.now() - t,
        path = await dl.path(),
        data = fs.readFileSync(path, "utf8").trim().split("\n").map(JSON.parse);
      const bytes = fs.statSync(path).size;
      const storage = await page.evaluate(async () => {
        const n = await navigator.storage.estimate();
        await new Promise((ok, no) => {
          const r = indexedDB.open("shape-bank");
          r.onsuccess = () => {
            const tx = r.result.transaction("bank", "readwrite");
            tx.objectStore("bank").clear();
            tx.oncomplete = () => {
              r.result.close();
              ok();
            };
            tx.onabort = no;
          };
        });
        return n.usageDetails?.indexedDB;
      });
      await page.setInputFiles("#bFile", path);
      for (const key of ["added", "duplicates"]) {
        await click("bImport");
        await page.waitForFunction(
          ({ key, n }) =>
            document
              .querySelector("#notice")
              .textContent.includes('"' + key + '":' + n),
          { key, n: data.length },
          { timeout: 30000 },
        );
      }
      await page.reload();
      await click("tab10");
      await wait("row40");
      assert((await page.textContent("#bInfo")).includes(data.length + " 件"));
      await page.evaluate(() => {
        IDBObjectStore.prototype.put = function () {
          throw new DOMException("full", "QuotaExceededError");
        };
      });
      await click("row40");
      await click("bFav");
      await page.waitForFunction(() =>
        document.querySelector("#notice").textContent.includes("容量不足"),
      );
      assert.deepEqual(errors, []);
      results.push({
        width,
        search,
        source: first.s.source,
        storage,
        bytes,
        exportMs: ms,
        added: data.length,
        duplicates: data.length,
      });
      console.log(results.at(-1));
      await page.close();
    }
    fs.writeFileSync(
      "results/v091/regression/regression.json",
      JSON.stringify(results, null, 2),
    );
  } finally {
    await browser.close();
  }
} finally {
  server.httpServer.close();
}
