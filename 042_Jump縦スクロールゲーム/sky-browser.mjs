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

import { execFileSync } from "node:child_process";
for (const type of process.argv.includes("--webkit") ? [webkit] : [chromium]) {
  const browser = await type.launch();
  try {
    const video = type === chromium;
    const p = await browser.newPage({
      viewport: { width: 1120, height: 780 },
      recordVideo: video
        ? { dir: ".tmp-movie", size: { width: 1120, height: 780 } }
        : undefined,
    });
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    await p.addInitScript(() => {
      localStorage.setItem("jump-infinity.best.1", "777");
      window.audioCount = 0;
      if (window.AudioContext) {
        const create = AudioContext.prototype.createOscillator;
        AudioContext.prototype.createOscillator = function () {
          window.audioCount++;
          return create.call(this);
        };
      }
    });
    await p.goto("http://127.0.0.1:" + server.address().port);
    const shot = async (name) => {
      if (video)
        await p.locator("#game").screenshot({ path: "sky-" + name + ".png" });
    };
    await p.waitForTimeout(180);
    await shot("title");
    await p.click("#museum");
    await p.click("#back");
    await p.click("#lab");
    await p.click("#world > summary");
    const select = (id, n) => p.selectOption("#" + id, String(n));
    const travel = async (w, i) => {
      await select("zone", w);
      await select("trial", i);
      await p.click("#travel");
    };
    const rect = await p.locator("#game").boundingBox();
    console.log("game", rect);
    for (let i = 1; i <= 6; i++) {
      await travel(i, 0);
      await p.waitForTimeout(550);
      await shot(i);
      console.log(i, await p.textContent("#worldStats"));
    }
    await travel(6, 4);
    await p.waitForTimeout(680);
    await shot("jelly");
    await travel(6, 3);
    await p.waitForTimeout(1840);
    await shot("whale");
    await travel(3, 2);
    await p.waitForTimeout(450);
    await shot("gates");
    await p.waitForTimeout(2400);
    await travel(2, 0);
    await p.click("#cpu");
    await p.waitForTimeout(900);
    await select("zone", 3);
    await p.click("#transition");
    await p.waitForTimeout(3000);
    await travel(3, 14);
    await p.waitForTimeout(4100);
    await p.click("#cpu");
    await p.click("#exit");
    assert.equal(await p.textContent("#best"), "777");
    assert.equal(
      await p.evaluate(() => localStorage.getItem("ji4.museum")),
      null,
    );
    await p.click("#play");
    await p.waitForTimeout(900);
    await p.click("#pause");
    await p.click("#exit");
    await p.click("#museum");
    assert((await p.locator(".entry").count()) >= 3);
    console.log(
      type.name(),
      errors,
      "voices",
      await p.evaluate(() => window.audioCount),
    );
    assert.deepEqual(errors, []);
    await p.close();
    if (video) {
      const file = await p.video().path();
      execFileSync("ffmpeg", [
        "-loglevel",
        "error",
        "-y",
        "-sseof",
        "-17",
        "-i",
        file,
        "-vf",
        "crop=" +
          2 * Math.floor(rect.width / 2) +
          ":780:" +
          Math.round(rect.x) +
          ":0",
        "-an",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "faststart",
        "sky-demo.mp4",
      ]);
    }
  } finally {
    await browser.close();
    server.close();
  }
}
