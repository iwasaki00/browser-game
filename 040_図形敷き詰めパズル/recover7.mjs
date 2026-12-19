import { preview } from "vite";
import { chromium, webkit } from "playwright-core";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 4231 } });
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch(
      engine === chromium ? { channel: "chrome" } : {},
    );
    try {
      const p = await browser.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      p.setDefaultTimeout(15000);
      await p.goto(server.resolvedUrls.local[0]);
      p.on("dialog", (d) => d.accept());
      await p.click("#start");
      await p.waitForSelector("#hint");
      const event = await p.evaluate(() => {
        const { a, s } = JSON.parse(localStorage.getItem("sb4-current"));
        return {
          a,
          start: s.start,
          slot: "sb4-current",
          trial: "",
          parts: a.parts,
          keep: true,
          result: {
            at: Date.now(),
            ms: 1000,
            hints: 0,
            day: "",
            theme: 0,
            answer: false,
          },
        };
      });
      for (let i = 0; i < 2; i++) {
        await p.evaluate(
          (e) => localStorage.setItem("sb7-pending", JSON.stringify(e)),
          event,
        );
        await p.reload();
        await p.waitForSelector("#start");
        assert(
          await p.evaluate(
            () =>
              !localStorage.getItem("sb7-pending") &&
              !localStorage.getItem("sb4-current"),
          ),
        );
        await p.click("#gallery");
        await p.click("#art0");
        assert.match(await p.innerText("#exhibit"), /1回完成/);
        await p.click("#home");
      }
      await p.click("#start");
      await p.click("#hint");
      await p.waitForSelector("#more");
      await p.click("#dismiss");
      await p.evaluate(() => {
        document.querySelector("#hint").click();
        document.querySelector("#reset").click();
      });
      await p.waitForTimeout(350);
      assert.equal(await p.locator("#more").count(), 0);
      await p.click("#hint");
      await p.waitForSelector("#more");
      console.log(engine.name(), "recovery, dedup, stale, retry OK");
    } finally {
      await browser.close();
    }
  }
} finally {
  server.httpServer.close();
}
