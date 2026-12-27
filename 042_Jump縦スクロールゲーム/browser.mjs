import { chromium, webkit } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const server = createServer(async (req, res) => {
  const file = {
    "/": "index.html",
    "/style.css": "style.css",
    "/dist/game.js": "dist/game.js",
  }[req.url];
  if (!file) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.setHeader(
    "content-type",
    file.endsWith("js")
      ? "application/javascript"
      : file.endsWith("css")
        ? "text/css"
        : "text/html",
  );
  res.end(await readFile(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
try {
  for (const type of process.argv.includes("--webkit")
    ? [webkit]
    : [chromium, webkit]) {
    const name = type.name();
    const browser = await type.launch();
    try {
      const p = await browser.newPage({
        viewport:
          type === webkit
            ? { width: 390, height: 844 }
            : { width: 1280, height: 900 },
      });
      p.setDefaultTimeout(9000);
      const errors = [];
      p.on("pageerror", (e) => (console.log(e.stack), errors.push(e.message)));
      await p.addInitScript(() => {
        if (!localStorage.getItem("jump-infinity.best.1"))
          localStorage.setItem("jump-infinity.best.1", "777");
        if (!localStorage.getItem("jump-infinity.v2"))
          localStorage.setItem(
            "jump-infinity.v2",
            JSON.stringify({
              version: 2,
              previous: 100,
              maxCombo: 27,
              bonus: 400,
              rise: 5,
              saves: 4,
              stars: { 1: "2026-10-01T00:00:00.000Z" },
              settings: { volume: 28 },
              mode: "keys",
              reverse: false,
              mute: false,
              zero: 0,
            }),
          );
        window.plays = 0;
        if (window.AudioContext) {
          const start = AudioContext.prototype.createOscillator;
          AudioContext.prototype.createOscillator = function (...args) {
            window.plays++;
            return start.apply(this, args);
          };
        }
        Math.random = () => 2 / 4294967296;
        Object.defineProperty(window, "DeviceOrientationEvent", {
          value: { requestPermission: async () => "denied" },
        });
      });
      await p.goto("http://127.0.0.1:" + server.address().port);
      await p.waitForTimeout(300);
      await p.screenshot({ path: ".tmp-" + name + ".png" });
      await p.click("#settings");
      await p.selectOption("#mode", "tilt");
      await p.waitForFunction(
        () => document.querySelector("#mode").value === "touch",
      );
      await p.selectOption("#mode", "keys");
      await p.click("#done");
      await p.click("#play");
      await p.keyboard.down("ArrowRight");
      await p.waitForTimeout(500);
      await p.screenshot({ path: ".tmp-" + name + "-play.png" });
      await p.waitForSelector("#again", { timeout: 15000 }).catch(async (e) => {
        console.log(errors, await p.textContent("body"));
        throw e;
      });
      await p.keyboard.up("ArrowRight");
      const best = await p.evaluate(() =>
        Number(localStorage.getItem("jump-infinity.best.1")),
      );
      assert.equal(best, 777);
      await p.locator("#game").screenshot({ path: "result-" + name + ".png" });
      const plays = await p.evaluate(() => window.plays);
      await p.click("#music");
      await p.waitForTimeout(350);
      if (await p.evaluate(() => !!window.AudioContext))
        assert((await p.evaluate(() => window.plays)) > plays);
      else console.log("No Web Audio API");
      const saved = await p.evaluate(() => localStorage.getItem("ji3.profile"));
      assert.equal(
        await p.evaluate(
          () => JSON.parse(localStorage.getItem("jump-infinity.v2")).maxCombo,
        ),
        27,
      );
      await p.locator("[data-clip]").first().click();
      await p.waitForSelector("#again");
      assert.equal(
        await p.evaluate(() => localStorage.getItem("ji3.profile")),
        saved,
      );
      await p.click("#again");
      await p.click("#pause");
      await p.click("#exit");
      await p.reload();
      assert.equal(await p.textContent("#best"), String(best));
      await p.click("#lab");
      await p.click("#stop");
      const before = await p.textContent("#stats");
      await p.click("#step");
      await p.waitForFunction(
        (old) =>
          document.querySelector("#stats").textContent.split("\n")[1] !==
          old.split("\n")[1],
        before,
      );
      await p.click("#audit");
      assert.match(await p.textContent("#result"), /CPU成功 10/);
      await p.click("#practice");
      await p.waitForFunction(() =>
        document.querySelector("#info").textContent.includes("復元"),
      );
      await p.click("#action > summary");
      await p.selectOption("#pair", "0");
      await p.click("#fuse");
      await p.waitForTimeout(230);
      await p.locator("#game").screenshot({ path: "fusion-" + name + ".png" });
      await p.click("#search");
      await p.waitForFunction(
        () => document.querySelector("#report").textContent.includes("反復"),
        null,
        { timeout: 30000 },
      );
      await p.click("#watch");
      await p.waitForFunction(
        () => document.querySelector("#hint").textContent === "",
      );
      await p.click("#action > summary");
      await p.click("#save");
      await p.waitForFunction(() =>
        document.querySelector("#stats").textContent.includes("着地 1"),
      );
      await p.waitForFunction(() =>
        document.querySelector("#stats").textContent.includes("生還 1"),
      );
      await p.waitForTimeout(90);
      await p
        .locator("#game")
        .screenshot({ path: ".tmp-save-" + name + ".png" });
      await p.click("#sequence");
      await p.waitForFunction(() =>
        document.querySelector("#stats").textContent.includes("着地 3"),
      );
      await p.waitForTimeout(220);
      await p
        .locator("#game")
        .screenshot({ path: ".tmp-chain-" + name + ".png" });
      console.log(await p.textContent("#stats"));
      await p.click("#stars");
      await p.click("#cpu");
      await p.waitForFunction(() =>
        document.querySelector("#stats").textContent.includes("着地 3"),
      );
      await p.waitForFunction(() =>
        document.querySelector("#stats").textContent.includes("★ 1"),
      );
      await p
        .locator("#game")
        .screenshot({ path: ".tmp-stars-" + name + ".png" });
      await p.click("#cpu");
      for (const kind of ["normal", "moving", "crumble", "spring"]) {
        await p.click("[data-kind=" + kind + "]");
        await p.waitForFunction(() =>
          document.querySelector("#stats").textContent.includes("着地 1"),
        );
      }
      await p.click("#reset");
      await p.check("#special");
      await p.click("#cpu");
      const rate = await p.evaluate(async () => {
        const begin = performance.now();
        let frames = 0,
          work = 0,
          phys = 0;
        while (performance.now() - begin < 3000) {
          await new Promise(requestAnimationFrame);
          const m = document
            .querySelector("#stats")
            .textContent.match(/処理 ([0-9.]+) ms　物理 ([0-9.]+)/);
          frames++;
          work += Number(m[1]);
          phys += Number(m[2]);
        }
        return [
          (frames * 1000) / (performance.now() - begin),
          work / frames,
          phys / frames,
        ];
      });
      console.log("sample FPS, frame ms, physics ms", rate);
      await p.click("#exit");
      assert.equal(await p.textContent("#best"), String(best));
      assert.equal(
        await p.evaluate(() => localStorage.getItem("ji3.profile")),
        saved,
      );
      assert.deepEqual(errors, []);
      console.log(name, "OK", best);
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}
