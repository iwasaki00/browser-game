import { preview } from "vite";
import { chromium, webkit } from "playwright-core";
import fs from "node:fs";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 4298 } });
const log = [];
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
      p.setDefaultTimeout(9000);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      const click = (id) => p.click("#" + id);
      const state = () =>
        p.evaluate(() => JSON.parse(localStorage.getItem("sb4-current")));
      const mode = async (i) => {
        await click("modeMenu");
        await click("mode" + i);
        await p.locator("#modeMenu").filter({ hasText: "ABCD"[i] }).waitFor();
      };
      const tile = (q) => p.locator('.board i[data-q="' + q + '"]');
      const pos = async (q) => {
        let r = await tile(q).boundingBox();
        return [r.x + r.width / 2, r.y + r.height / 2];
      };
      await p.goto(server.resolvedUrls.local[0]);
      await click("start");
      await mode(1);
      const original = await p.locator(".board").boundingBox();
      await click("note");
      await tile(0).tap();
      await click("note");
      await mode(2);
      await mode(3);
      await mode(0);
      await mode(1);
      assert.equal((await state()).notes[0], "☆");
      assert(
        Math.abs(original.y - (await p.locator(".board").boundingBox()).y) < 2,
      );
      await click("zoom");
      const zoom = await p.locator(".board").boundingBox();
      assert(zoom.width > original.width);
      await p.setViewportSize({ width: 844, height: 390 });
      await click("center");
      await tile(0).tap();
      await tile(1).tap();
      await tile(1024).tap();
      await click("confirm");
      assert.equal((await state()).parts.length, 1);
      for (const action of ["reset", "answer", "next"]) {
        await click("options");
        const dialog = p.waitForEvent("dialog");
        const done = click(action);
        await (await dialog).dismiss();
        await done;
        assert.equal((await state()).parts.length, 1);
        assert(!(await state()).s.answer);
      }
      await click("undo");
      await mode(3);
      await click("zoom");
      await click("pen1");
      let [x, y] = await pos(0);
      let [z] = await pos(1);
      await p.touchscreen.tap((x + z) / 2, y);
      assert.equal((await state()).edges["0,1"], "JOIN");
      await p.setViewportSize({ width: 375, height: 667 });
      await click("undo");
      await click("zoom");
      await click("pen0");
      [x, y] = await pos(0);
      [z] = await pos(1);
      await p.touchscreen.tap((x + z) / 2, y);
      assert.equal((await state()).edges["0,1"], "WALL");
      await click("undo");
      await click("home");
      await click("resume");
      await mode(2);
      await tile(0).tap();
      assert.equal((await state()).parts.length, 1);
      await click("home");
      await click("list");
      await click("nextP");
      const prior = await p.innerText("#p0");
      await click("p0");
      await p.locator("#hint").waitFor();
      await click("home");
      await click("list");
      await p.locator("#p0").waitFor();
      assert.equal(
        (await p.innerText("#p0")).split("\n")[0],
        prior.split("\n")[0],
      );
      assert.match(await p.innerText("#p0"), /途中/);
      await click("home");
      await click("collectionLink");
      await click("size8");
      await click("collectionNext");
      const item = p.locator("#collection button").first();
      const shape = await item.innerText();
      await item.click();
      await click("backShapes");
      await item.waitFor();
      assert.equal(await item.innerText(), shape);
      await click("home");
      await click("settings");
      await click("cat1");
      await p.selectOption("#theme", "2");
      await click("cat3");
      await click("cat1");
      assert.equal(await p.inputValue("#theme"), "2");
      await click("default6");
      await p.locator("#cat0").waitFor();
      await click("cat1");
      assert.equal(await p.inputValue("#theme"), "0");
      assert.deepEqual(errors, []);
      log.push({ engine: engine.name(), original, zoom, prior, shape });
      fs.writeFileSync("results/v094/touch.json", JSON.stringify(log, null, 2));
      console.log(log.at(-1));
    } finally {
      await browser.close();
    }
  }
} finally {
  server.httpServer.close();
}
