import { preview } from "vite";
import { chromium, webkit } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { watch, result } from "./measure92.mjs";
const root = "results/v100/",
  rows = [];
const server = await preview({ preview: { host: "127.0.0.1", port: 4295 } });
try {
  for (const engine of [chromium, webkit]) {
    const b = await engine.launch(
      engine === chromium ? { channel: "chrome" } : {},
    );
    try {
      const p = await b.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.setDefaultTimeout(15000);
      const click = (id) => p.click("#" + id),
        state = () =>
          p.evaluate(() => JSON.parse(localStorage.getItem("sb4-current")));
      const shot = (id) =>
        p.screenshot({ path: root + engine.name() + "-" + id + ".png" });
      async function filter(size) {
        const old = await p.waitForSelector("#baseSize");
        await p.selectOption("#baseSize", String(size));
        await old.waitForElementState("hidden");
        await p.waitForSelector("#baseSize");
        assert.equal(await p.inputValue("#baseSize"), String(size));
      }
      async function finish(group, size, i, measure = false) {
        await p.waitForSelector(".board:not(.finished)");if(await p.locator("#introOK").count())await click("introOK");
        const g = await state(),
          a = g.a;
        assert.equal(g.sizeChoice, size);
        if (size > 1) assert.equal(a.shape.length, size);
        if (size === 1) assert(a.shape.length <= 5);
        if (!size) assert.equal(a.dual?10:a.shape.length<=5?1:9,g.candidateSize);
        if (size === -1) assert(a.number >= 131);
        for (const [j, part] of a.parts.entries()) {
          if (group === "MINI") {
            for (const q of part)
              await p.locator('.board [data-q="' + q + '"]').tap();
          } else
            await p.evaluate((part) => {
              for (const q of part)
                document
                  .querySelector('.board [data-q="' + q + '"]')
                  .dispatchEvent(
                    new KeyboardEvent("keydown", {
                      key: "Enter",
                      bubbles: true,
                    }),
                  );
            }, part);
          if (measure && j === a.parts.length - 1) {
            await shot(group + "-before");
            await watch(p);
          }
          await click("confirm");
          if (j === 0 && i === 0 && group === "MINI") {
            await p.reload();
            await click("resume");
            await p.waitForSelector("#confirm");
            const resumed = await state();
            assert.equal(resumed.a.id, a.id);
            assert.deepEqual(resumed.parts, [part]);
            assert.equal(resumed.sizeChoice, size);
          }
        }
        await p.waitForSelector("#skip");
        const geometry = measure ? await result(p) : null;
        if (measure) await shot(group + "-after");
        await p.getByText("作品を保存しました", { exact: true }).waitFor();
        rows.push({
          engine: engine.name(),
          group,
          size,
          i,
          id: a.id,
          grade: a.grade,
          candidate: g.candidateSize,
          actual: a.shape.length,
          source: g.s.source,
          geometry,
        });
        fs.writeFileSync(root + "sessions.json", JSON.stringify(rows));
      }
      await p.goto(server.resolvedUrls.local[0]);
      await click("list");
      await filter(-1);
      await shot("mini-list");
      await click("home");
      await click("list");
      await filter(2);
      await click("p0");
      await click("modeMenu");
      await click("mode1");
      await finish("MINI", 2, 0, true);
      await click("skip");
      await finish("MINI", 2, 1);
      await click("home");
      await click("collectionLink");
      await click("size2");
      await shot("collection");
      assert.match(await p.innerText("#collection"), /#532/);
      await click("home");
      for (const size of [2, 3, 4, 5, 6, 7, 8, 1, 0]) {
        await click("infinite");
        if (size) await filter(size);
        await click("g0");
        const n = size === 0 ? 30 : size === 1 ? 10 : size === 2 ? 3 : 1;
        for (let i = 0; i < n; i++) {
          await finish(
            size === 0 ? "auto" : size === 1 ? "small" : "fixed",
            size,
            i,
            i === 0 && size === 1,
          );
          if (i + 1 < n) await click("skip");
        }
        console.log(engine.name(), size, n);
        await click("home");
      }
      assert.deepEqual(errors, []);
    } finally {
      await b.close();
    }
  }
} finally {
  server.httpServer.close();
}
