import assert from "node:assert/strict";
import { chromium, webkit } from "playwright-core";
import fs from "node:fs";
import { preview } from "vite";
import { watch, result } from "./measure92.mjs";
const root = "results/v100/",
  rows = [];
const server = await preview({ preview: { host: "127.0.0.1", port: 4296 } });
try {
  for (const engine of [chromium, webkit]) {
    const b = await engine.launch(
      engine === chromium ? { channel: "chrome" } : {},
    );
    try {
      const p = await b.newPage({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      });
      p.setDefaultTimeout(18000);
      const click = (id) => p.click("#" + id),
        tile = (q) => p.locator('.board [data-q="' + q + '"]');
      async function center(q) {
        const r = await tile(q).boundingBox();
        return [r.x + r.width / 2, r.y + r.height / 2];
      }
      await p.goto(server.resolvedUrls.local[0]);
      for (let mode = 0; mode < 4; mode++) {
        await click("list");
        const select = await p.waitForSelector("#baseSize");
        await p.selectOption("#baseSize", "2");
        await select.waitForElementState("hidden");
        await click("g0");
        await click("p0");
        await click("modeMenu");
        await click("mode" + mode);
        await click("options");
        await p.selectOption("#liveTheme", { index: mode });
        await click("closeOptions");
        const g = await p.evaluate(() =>
          JSON.parse(localStorage["sb4-current"]),
        );
        assert.equal(g.a.number, 131);
        if (mode === 3) await click("pen1");
        let vertical = g.a.shape[1] === 1024;
        for (const [i, [q, r]] of g.a.parts.entries()) {
          if (mode === 2 && vertical !== (r - q === 1024)) {
            await click("rotate");
            vertical = !vertical;
          }
          if (i === g.a.parts.length - 1) await watch(p);
          const [x, y] = await center(q),
            [u, v] = await center(r);
          if (mode === 0) {
            await p.mouse.move(x, y);
            await p.mouse.down();
            await p.mouse.move(u, v);
            await p.mouse.up();
          }
          if (mode === 1) {
            await tile(q).tap();
            await tile(r).tap();
            await click("confirm");
          }
          if (mode === 2) await tile(q).tap();
          if (mode === 3) await p.touchscreen.tap((x + u) / 2, (y + v) / 2);
        }
        const d = await result(p);
        rows.push({ engine: engine.name(), mode, ...d });
        console.log(engine.name(), mode, d.max);
        await p.screenshot({
          path: root + engine.name() + "-domino" + mode + ".png",
        });
        await click("home");
      }
      await p.evaluate(() => {
        const W = window.Worker;
        window.Worker = class extends W {
          postMessage(data) {
            if (data.grade && data.seen) {
              this.onmessage({ data: null });
              return;
            }
            super.postMessage(data);
          }
        };
      });
      await click("infinite");
      const select = await p.waitForSelector("#baseSize");
      await p.selectOption("#baseSize", "2");
      await select.waitForElementState("hidden");
      await click("g0");
      await p.waitForSelector(".board");
      const g = await p.evaluate(() => JSON.parse(localStorage["sb4-current"]));
      assert.equal(g.s.source, "FALLBACK");
      assert.equal(g.a.shape.length, 2);
      assert.equal(g.a.grade, "BEGINNER");
      await click("home");
      await click("infinite");
      const s = await p.waitForSelector("#baseSize");
      await p.selectOption("#baseSize", "2");
      await s.waitForElementState("hidden");
      await click("g2");
      await p.waitForSelector("#retry");
      assert.equal(await p.locator(".board").count(), 0);
      await p.goto(server.resolvedUrls.local[0] + "?lab");
      await click("tab7");
      await p.click("#miniStudy summary");
      await p.waitForFunction(() =>
        document.querySelector("#miniTable")?.textContent.includes("#532"),
      );
      await p.screenshot({ path: root + engine.name() + "-study.png" });
      fs.writeFileSync(root + "domino.json", JSON.stringify(rows));
    } finally {
      await b.close();
    }
  }
} finally {
  server.httpServer.close();
}
