import { preview } from "vite";
import { chromium, webkit } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const server = await preview({ preview: { host: "127.0.0.1", port: 4287 } });
const log = [];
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
      p.setDefaultTimeout(12000);
      await p.goto(server.resolvedUrls.local[0]);
      await p.click("#start");
      await p.locator("#hint").waitFor();
      await p.evaluate(async () => {
        window.events = [];
        window.addEventListener("hintTiming", (e) =>
          window.events.push(e.detail),
        );
        document.querySelector("#hint").click();
        await Promise.resolve();
        document.querySelector("#stopHint").click();
      });
      await p.waitForTimeout(400);
      assert.equal(await p.evaluate(() => window.events.length), 0);
      if (engine === chromium) {
        const c = await p.context().newCDPSession(p);
        await c.send("Page.setWebLifecycleState", { state: "frozen" });
        await p.waitForTimeout(500);
        await c.send("Page.setWebLifecycleState", { state: "active" });
      }
      await p.click("#hint");
      await p.locator("#more").waitFor();
      const recovered = await p.evaluate(() => window.events);
      assert.equal(recovered.length, 1);
      assert.equal(recovered[0].status, "MOVE");
      await p.click("#home");
      await p.goto(server.resolvedUrls.local[0] + "?lab");
      await p.locator("#tab13").waitFor({ state: "attached" });
      const tabs = [];
      for (const width of [320, 375, 390, 430, 1280, 844]) {
        await p.setViewportSize({ width, height: width === 844 ? 390 : 844 });
        for (let i = 0; i < 14; i++) {
          const btn = p.locator("#tab" + i);
          await btn.click();
          await p.locator("main > section:not([hidden])").waitFor();
          assert(await btn.evaluate((el) => el.classList.contains("active")));
          const sections = await p
            .locator("main section:visible")
            .evaluateAll((els) =>
              els
                .filter((el) => el.parentElement.tagName === "MAIN")
                .map((el) => el.id),
            );
          assert.equal(sections.length, 1);
          tabs.push([width, i, sections[0]]);
        }
        assert.equal(new Set(tabs.slice(-14).map((t) => t[2])).size, 14);
      }
      assert.deepEqual(errors, []);
      log.push({ engine: engine.name(), recovered, tabs });
      fs.writeFileSync(
        "results/v092/regression/lab.json",
        JSON.stringify(log, null, 2),
      );
      console.log(engine.name(), tabs.length);
    } finally {
      await b.close();
    }
  }
} finally {
  server.httpServer.close();
}
