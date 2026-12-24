import fs from "node:fs";
import { chromium, webkit } from "playwright-core";
import { preview } from "vite";
import assert from "node:assert/strict";
import { daily } from "./src/progress.ts";
const server = await preview({ preview: { host: "127.0.0.1", port: 4288 } });
const url = server.resolvedUrls.local[0];
const logs = [];
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch(
      engine === chromium ? { channel: "chrome" } : {},
    );
    try {
      const ctx = await browser.newContext({
        timezoneId: engine === chromium ? "Asia/Tokyo" : "America/New_York",
        hasTouch: true,
        isMobile: true,
        reducedMotion: "reduce",
        viewport: { width: 390, height: 844 },
      });
      ctx.setDefaultTimeout(18000);
      const p = await ctx.newPage(),
        errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.addInitScript(() => {
        const now = Date.now;
        window.delta = Date.parse("2028-02-29T14:40:00Z") - now();
        Date.now = () => now() + window.delta;
      });
      await p.goto(url);
      const click = (id) => p.locator("#" + id).click();
      await click("daily");
      await click("dailyStart");
      await p.locator("#hint").waitFor();
      const first = await p.evaluate(() =>
        JSON.parse(localStorage.getItem("sb6-daily")),
      );
      assert.equal(first.day, "2028-02-29");
      assert.equal(first.a.number, daily(first.day).index + 1);
      await p.evaluate(() => (window.delta += 3600000));
      await click("home");
      await click("daily");
      await click("dailyStart");
      await p.locator("#hint").waitFor();
      const next = await p.evaluate(() =>
        JSON.parse(localStorage.getItem("sb6-daily")),
      );
      assert.equal(next.day, "2028-03-01");
      assert.equal(next.a.number, daily(next.day).index + 1);
      await click("home");
      await click("start");
      await click("modeMenu");
      await click("mode1");
      const touch = p.locator('.board [data-q="0"]');
      await touch.tap();
      await touch.tap();
      assert.equal(await p.locator(".board .selected").count(), 0);
      const box = await touch.boundingBox();
      await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await p.mouse.down();
      await p.waitForTimeout(650);
      await p.mouse.up();
      assert.equal(await p.locator(".board .selected").count(), 1);
      await click("cancel");
      for (const width of [320, 375, 390, 430, 1280, 844]) {
        await p.setViewportSize({
          width,
          height: width === 844 ? 390 : width === 320 ? 640 : 844,
        });
        const buttons = await p.evaluate(() => {
          const rows = [...document.querySelectorAll("button")]
            .map((b) => [b.id, b.getBoundingClientRect()])
            .filter(([, r]) => r.width && r.height);
          return {
            width: innerWidth,
            overflow: document.documentElement.scrollWidth - innerWidth,
            reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
            dvh: CSS.supports("height", "100dvh"),
            min: Math.min(...rows.map(([, r]) => Math.min(r.width, r.height))),
            below44: rows
              .filter(([, r]) => Math.min(r.width, r.height) < 43.9)
              .map(([id]) => id),
            touchAction: getComputedStyle(document.querySelector(".board"))
              .touchAction,
          };
        });
        assert(buttons.overflow <= 1);
        assert(buttons.reduced);
        logs.push({ engine: engine.name(), ...buttons });
      }
      await p.setViewportSize({ width: 390, height: 844 });
      await click("pause");
      const t = await p.evaluate(
        () => JSON.parse(localStorage.getItem("sb4-current")).s.active,
      );
      await p.waitForTimeout(1050);
      await click("pause");
      assert.equal(
        await p.evaluate(
          () => JSON.parse(localStorage.getItem("sb4-current")).s.active,
        ),
        t,
      );
      await click("home");
      await click("dashboard");
      await p.locator("#badges").waitFor();
      assert.equal(await p.locator("#badges span").count(), 7);
      if (engine === chromium)
        await p.screenshot({ path: "results/v100/regression/dashboard.png" });
      assert.deepEqual(errors, []);
      fs.writeFileSync(
        "results/v100/regression/mobile.json",
        JSON.stringify(logs, null, 2),
      );
      console.log(engine.name(), first.a.number, next.a.number, logs.at(-1));
    } finally {
      await browser.close();
    }
  }
} finally {
  server.httpServer.close();
}
