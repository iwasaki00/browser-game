import { chromium, webkit } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const server = createServer(async (req, res) => {
  const mime = {
    "/": "text/html",
    "/style.css": "text/css",
    "/dist/game.js": "application/javascript",
  }[req.url];
  if (!mime) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.setHeader("content-type", mime + ";charset=utf-8");
  res.end(await readFile(req.url === "/" ? "index.html" : req.url.slice(1)));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      const p = await browser.newPage({
        viewport:
          engine === webkit
            ? { width: 390, height: 844 }
            : { width: 360, height: 680 },
      });
      const errors = [];
      p.on("pageerror", (e) => {
        errors.push(e.message);
        console.error(e.stack);
      });
      p.setDefaultTimeout(5000);
      const click = (s) => p.click("#" + s),
        select = (s, n) => p.selectOption("#" + s, String(n));
      const shot = async (name) =>
        p
          .locator("#game")
          .screenshot({ path: ".tmp-" + engine.name() + "-" + name + ".png" });
      const read = () =>
        p.evaluate(() => JSON.parse(localStorage.getItem("ji5.village")));
      await p.addInitScript(() => {
        Math.random = () => 2 / 4294967296;
      });
      await p.goto("http://127.0.0.1:" + server.address().port);
      await shot("home");
      await click("village");
      await shot("start");
      assert.equal(await p.locator(".lot").count(), 1);
      await click("vWear");
      await select("gear0", 1);
      await click("vClose");
      await click("vPlay");
      await p.waitForSelector("#visit", { timeout: 15000 });
      await click("visit");
      const first = await read();
      assert.equal(first.gear[0], 1);
      assert.equal(first.runs, 1);
      assert.equal(first.routes[0].steps[0].world, "草原");
      await click("vExit");
      await p.evaluate(() => {
        localStorage.setItem("jump-infinity.best.1", "1498");
        localStorage.setItem(
          "jump-infinity.v2",
          JSON.stringify({ version: 2, stars: { 2: "2026-10-12" } }),
        );
        localStorage.setItem(
          "ji3.profile",
          JSON.stringify({ coins: 51, labels: true, shake: 0 }),
        );
        const at = "2026-10-17T12:00:00.000Z";
        const entries = [
          "world/0",
          "world/1",
          "world/2",
          "world/3",
          "world/4",
          "world/5",
          "actor/0",
          "actor/1",
          "island/2",
          "tech/0",
        ];
        localStorage.setItem(
          "ji4.museum",
          JSON.stringify(
            Object.fromEntries(
              entries.map((id) => [
                id,
                {
                  id,
                  at,
                  count: 1,
                  image: 0,
                  height: 0,
                  seed: 1,
                  highlight: "",
                  notes: [],
                },
              ]),
            ),
          ),
        );
        const v = JSON.parse(localStorage.getItem("ji5.village"));
        v.rescued = [1, 2, 3, 4, 5];
        v.plants[0] = v.plants[2] = 3;
        localStorage.setItem("ji5.village", JSON.stringify(v));
      });
      await p.reload();
      await click("village");
      assert.equal(await p.locator(".lot").count(), 10);
      const v = await read();
      assert.equal(v.coins, 51);
      assert.equal(v.best, 1498);
      assert.equal(v.joined[7], "2026-10-12");
      await shot("full");
      await click("vFox");
      await select("resident", 7);
      await click("personal");
      await click("choose");
      await click("vWear");
      await select("gear0", 2);
      await click("keep");
      await shot("wear");
      await click("vClose");
      for (let i = 1; i < 10; i++) {
        await p.click('[data-site="' + i + '"]');
        if (i === 3) {
          await click("breed0");
          assert.equal((await read()).plants[8], 1);
        }
        if (i === 4) await shot("tank");
        if (i === 8) await click("fav0");
        await click(i === 2 ? "back" : "vClose");
      }
      await click("vTime");
      await select("clock", 5);
      await click("vClose");
      await shot("night");
      await p.keyboard.press("Escape");
      await p.reload();
      await click("village");
      const result = await read();
      assert.equal(result.id, 7);
      assert.equal(result.personal, true);
      assert.equal(result.clock, 5);
      assert.equal(result.sets[0][0], 2);
      assert(result.mail[0].fav);
      await click("vExit");
      const beforeLab = await read();
      await click("lab");
      await click("cpu");
      await click("reset");
      await p.waitForTimeout(250);
      await click("exit");
      assert.deepEqual(await read(), beforeLab);
      await click("play");
      await p.waitForSelector("#visit", { timeout: 15000 });
      const second = await read();
      assert.equal(second.stats[7].runs, 1);
      assert.ok(second.stats[7].best[1] > 0);
      assert.equal(second.stats[7].best[0], 0);
      assert.deepEqual(errors, []);
      console.log(
        engine.name(),
        "village navigation, results, migration, facilities, persistence and lab isolation OK",
      );
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}
