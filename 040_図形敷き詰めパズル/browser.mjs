import { preview } from "vite";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { generate, defaults } from "./src/generator.ts";
const server = await preview({ preview: { host: "127.0.0.1", port: 4189 } });
try {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({
        viewport: { width, height: 844 },
        hasTouch: width === 390,
      });
      const errors = [];
      page.on("pageerror", (e) => {
        console.log(e.message);
        errors.push(e.message);
      });
      page.setDefaultTimeout(15000);
      const click = (id) => page.locator("#" + id).click();
      const fill = (id, n) => page.fill("#" + id, String(n));
      const wait = (id, s) =>
        page
          .locator("#" + id)
          .filter({ hasText: s })
          .first()
          .waitFor();
      const fit = async () =>
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      await page.goto(server.resolvedUrls.local[0]+"?lab");
      await wait("progress", "0 / 8");
      await fit();
      await page.locator("#record summary").click();
      await click("recordStart");
      await page.reload();
      await wait("progress", "0 / 8");
      await page.locator("#record summary").click();
      await click("continue");
      const p = generate(defaults).problem;
      console.log(width, p.quality);
      for (const row of p.parts)
        for (const q of row) {
          const tile = page.locator('#surface [data-p="' + q + '"]');
          if (width === 390) await tile.tap();
          else await tile.click();
        }
      await wait("hint", "完成");
      await page.selectOption("#rate0", "3");
      await click("finish");
      const saved = await page.evaluate(() =>
        JSON.parse(localStorage.getItem("sb03-history")),
      );
      assert(
        saved[0].clear &&
          !saved[0].debug &&
          saved[0].confirmed === 8 &&
          saved[0].difficulty === 3,
      );

      await click("undo");
      await wait("progress", "7 / 8");
      await click("redo");
      await click("clear");
      await click("answer");
      await wait("hint", "正解");
      await click("tab5");
      await wait("tech", "SOLVED");
      await click("forward");
      await wait("frame", "STEP 1 /");
      await click("back");
      await wait("frame", "STEP 0 /");
      await click("end");
      await wait("frame", "未確定 0");
      await click("first");
      await click("auto");
      await click("pause");
      await page.selectOption("#level", "8");
      await click("infer");
      await page.waitForFunction(
        () => !document.querySelector("#notice").textContent,
      );
      await fit();
      await click("tab6");
      await page.selectOption("#target", "NORMAL");
      await click("revalue");
      await wait("scores", "初期強制率");
      await fit();
      await click("tab3");
      await fill("amount", 50);
      await click("run");
      await page.waitForFunction(() =>
        document.querySelector("#saveStatus").textContent.includes("保存済み"),
      );
      await page.click("#bench .stop");
      await wait("notice", "CANCELLED");
      await page.reload();
      await wait("progress", "0 / 8");
      await click("tab3");
      await click("resume");
      await wait("notice", "異なります");
      await fill("amount", 50);
      await click("resume");
      await wait("report", "200 / 200");
      console.log("logic quality resume OK");
      await click("tab4");
      await page.selectOption("#group", "8");
      assert.equal(await page.locator("#list button").count(), 369);
      await fit();
      await page.selectOption("#group", "3");
      await page.locator("#list button").first().click();
      await click("use");
      await fit();
      await page.uncheck("#unique");
      await fill("seed", 1);
      await click("make");
      await wait("preview", "SEED 1");
      await click("inspect");
      await click("search");
      await page.waitForFunction(
        () => !document.querySelector("#notice").textContent,
      );
      await fit();
      await click("heat");
      assert.equal(await page.locator("#diff").count(), 1);
      {
        await click("diff");
        assert.equal(await page.locator("#view .board").count(), 2);
        console.log("diff OK");
      }
      await click("tab1");
      await click("send");
      await wait("progress", "0 / 8");
      await click("tab3");
      await fill("pool", 2);
      await fill("amount", 5);
      await click("run");
      await wait("report", "20 / 20");
      await fit();
      for (const id of ["csv", "export"]) {
        const [download] = await Promise.all([
          page.waitForEvent("download"),
          click(id),
        ]);
        assert.equal(await download.failure(), null);
      }
      await fill("amount", 1000);
      await click("run");
      await page.click("#bench .stop");
      await wait("notice", "CANCELLED");
      await click("tab7");
      await wait("rank", "531 種類");
      await click("more");
      await click("prev");
      await page.selectOption("#rankSize", "3");
      await wait("rank", "2 種類");
      await fit();
      await page.locator("#rank summary").first().click();
      await click("pick0");
      await page.selectOption("#mode", "HYBRID");
      await page.uncheck("#unique");
      await click("make");
      await wait("preview", "HYBRID");
      await page.selectOption("#mode", "MUTATION");
      await click("make");
      await wait("preview", "MUTATION");
      await click("tab8");
      await page.selectOption("#goal", "EASY");
      await click("seekGoal");
      await wait("goalResult", "TARGET_MATCH");
      await fit();
      await click("goalPlay");
      await page.locator("#record summary").click();
      await click("recordStart");
      await click("answer");
      await page.locator("#record summary").click();
      await click("finish");
      const debug = await page.evaluate(() =>
        JSON.parse(localStorage.getItem("sb03-history")).at(-1),
      );
      assert(debug.debug && debug.answer);
      await click("tab9");
      await click("evolve");
      await wait("evoResult", "最高評価");
      await fit();
      await click("tab1");
      await page.selectOption("#mode", "RANDOM");
      await fill("count", 40);
      await fill("width", 160);
      await fill("height", 160);
      await fill("seed", 777);
      const measured = Date.now();
      await click("make");
      await wait("preview", "SEED 777");
      console.log(
        "40 pieces",
        Date.now() - measured,
        "ms",
        await page.evaluate(() => performance.memory?.usedJSHeapSize),
      );
      assert.deepEqual(errors, []);
      await page.close();
      console.log(width, "OK");
    }
  } finally {
    await browser.close();
  }
} finally {
  server.httpServer.close();
}
