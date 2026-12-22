import fs from "node:fs";
import { chromium, webkit } from "playwright-core";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 4281 } });
const url = server.resolvedUrls.local[0];
const log = [];
function passed(s) {
  log.push(s);
  console.log(s);
  fs.writeFileSync(
    "results/v095/regression/integrity.json",
    JSON.stringify(log, null, 2),
  );
}
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch(
      engine === chromium ? { channel: "chrome" } : {},
    );
    try {
      const c = await browser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        reducedMotion: "reduce",
      });
      c.setDefaultTimeout(15000);
      let p = await c.newPage();
      let errors = [];
      c.on("weberror", (e) => errors.push(e.error().message));
      const go = async () => {
        await p.goto(url);
        await p.waitForSelector("#start");
      };
      const click = (id) => p.click("#" + id);
      const press = async (row) => {
        for (const q of row)
          await p.locator('.board [data-q="' + q + '"]').press("Enter");
        await click("confirm");
      };
      const state = () =>
        p.evaluate(() => JSON.parse(localStorage.getItem("sb4-current")));
      const check = async () =>
        p.evaluate(
          () =>
            new Promise((ok, no) => {
              const req = indexedDB.open("shape-bank");
              req.onsuccess = () => {
                const db = req.result,
                  r = db.transaction("bank").objectStore("bank").getAll();
                r.onsuccess = () => {
                  db.close();
                  ok(r.result.find((a) => a.number === 1));
                };
                r.onerror = no;
              };
            }),
        );
      await go();
      await click("start");
      await click("modeMenu");
      await click("mode1");
      await press([0, 1, 1024]);
      assert.equal((await state()).parts.length, 1);
      await p.reload();
      await click("resume");
      await p.waitForSelector("#hint");
      assert.equal((await state()).parts.length, 1);
      await p.evaluate(() => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (a, ...args) {
          const result = put.call(this, a, ...args);
          if (this.name === "bank" && a.art) this.transaction.abort();
          return result;
        };
      });
      await press([2, 1026, 1027]);
      await p.waitForFunction(() =>
        document.querySelector("#writeState")?.textContent.includes("失敗"),
      );
      assert.equal((await check()).clears, 0);
      assert(await p.evaluate(() => !!localStorage.getItem("sb7-pending")));
      await p.close();
      p = await c.newPage();
      await go();
      assert.equal((await check()).clears, 1);
      await p.reload();
      await p.waitForSelector("#start");
      assert.equal((await check()).clears, 1);
      passed(
        engine.name() +
          " keyboard, reload, IDB abort, close and journal retry, dedup",
      );
      await click("settings");
      await click("cat3");
      const backup = { ...(await check()), favorite: true };
      const restore = async (text) => {
        await p.setInputFiles("#restore6", {
          name: "qa.jsonl",
          mimeType: "application/x-ndjson",
          buffer: Buffer.from(text),
        });
        await p.waitForFunction(() =>
          document.querySelector("#feedback6").textContent.includes("中止"),
        );
      };
      await restore(JSON.stringify(backup) + "\n{broken");
      assert.equal((await check()).favorite, false);
      await restore(
        JSON.stringify({ ...backup, art: { ...backup.art, parts: [] } }),
      );
      assert.equal((await check()).favorite, false);
      await p.evaluate(() => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) {
          if (k === "sb6-style")
            throw new DOMException("quota", "QuotaExceededError");
          return original.call(this, k, v);
        };
      });
      const old = await p.evaluate(() => localStorage.getItem("sb6-style"));
      await click("cat2");
      await click("mute");
      await p.waitForSelector("#saveAlert");
      assert.equal(
        await p.evaluate(() => localStorage.getItem("sb6-style")),
        old,
      );
      await p.evaluate(() => localStorage.setItem("sb4-current", "{"));
      await p.reload();
      await p.waitForSelector("#start");
      await p.waitForSelector("#saveAlert");
      assert.equal(
        await p.evaluate(() => localStorage.getItem("sb4-current")),
        "{",
      );
      assert.equal((await check()).clears, 1);
      passed(
        engine.name() +
          " atomic corrupt restore, bad art, quota, bad JSON preserved",
      );
      await p.evaluate(() => localStorage.removeItem("sb4-current"));
      const other = await c.newPage();
      await other.goto(url);
      if (await p.evaluate(() => !!navigator.locks)) {
        await other.getByText("再試行", { exact: true }).waitFor();
        await p.reload();
        await p.locator("#start").waitFor();
        await Promise.all([
          other.waitForEvent("load"),
          other.getByText("再試行", { exact: true }).click(),
        ]);
        await other.getByText("再試行", { exact: true }).waitFor();
        passed(engine.name() + " leader reload still exclusive");
        await p.close();
        await other.getByText("再試行", { exact: true }).click();
        await other.waitForSelector("#start");
        passed(engine.name() + " tab conflict and takeover");
      } else await other.close();
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  }
} finally {
  server.httpServer.close();
}
