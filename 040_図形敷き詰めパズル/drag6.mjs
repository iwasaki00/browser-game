import assert from "node:assert/strict";
import { preview } from "vite";
import { chromium, webkit } from "playwright-core";

const server = await preview({ preview: { host: "127.0.0.1", port: 4214 } });
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch(
      engine === chromium ? { channel: "chrome" } : {},
    );
    try {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      page.setDefaultTimeout(15000);
      await page.goto(server.resolvedUrls.local[0]);
      await page.click("#start");
      await page.click("#modeMenu");
      await page.click("#mode0");
      const cell = async (q) => {
        const tile = page.locator('.board [data-q="' + q + '"]');
        await tile.scrollIntoViewIfNeeded();
        const r = await tile.boundingBox();
        return [r.x + r.width / 2, r.y + r.height / 2];
      };
      const start = await cell(0),
        end = await cell(2);
      // The skipped middle cell completes an invalid straight triomino.
      await page.mouse.move(...start);
      await page.mouse.down();
      await page.mouse.move(...end);
      await page.mouse.up();
      await page
        .getByText("形をもう一度確認しよう", { exact: false })
        .first()
        .waitFor();
      await page.mouse.move(...start);
      await page.mouse.down();
      await page.mouse.move(1, start[1]);
      await page.mouse.up();
      await page
        .getByText("盤面外のため選択解除", { exact: false })
        .first()
        .waitFor();
      assert.equal(
        await page.evaluate(
          () => JSON.parse(localStorage.getItem("sb4-current")).parts.length,
        ),
        0,
      );
      console.log(engine.name(), "drag OK");
    } finally {
      await browser.close();
    }
  }
} finally {
  server.httpServer.close();
}
