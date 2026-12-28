// Reproduce a run with keyboard events at 30 fps, no changes to the distribution.
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";
import { Game } from "./src/stage.ts";
import { defaults } from "./src/physics.ts";
import { startAt, worlds } from "./src/world.ts";
import { populate } from "./src/action.ts";
import { pathToFileURL } from "node:url";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const record = process.argv.includes("--movie"),
  root = "adventure-media/",
  tmp = ".tmp-sky-film/";
mkdirSync(tmp, { recursive: true });
const results = [],
  errors = [];
const b = await chromium.launch();
try {
  const p = await b.newPage({ viewport: { width: 360, height: 680 } });
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(() => {
    window.requestAnimationFrame = (fn) => {
      window.advance = fn;
      return 1;
    };
    Math.random = () => 1 / 4294967296;
    window.now = 1;
    performance.now = () => window.now;
  });
  await p.goto(pathToFileURL("index.html").href);
  const click = (selector) =>
    p.evaluate((s) => document.querySelector(s).click(), selector);
  const snap = (n) => p.screenshot({ path: root + n + ".png", timeout: 5000 });
  await p.evaluate(() => window.advance(now));
  await click("#adventure");
  let count = 0;
  const hold = async (frames) => {
    if (!record) return;
    const image = await p.screenshot();
    for (let i = 0; i < frames; i++)
      writeFileSync(tmp + String(count++).padStart(5, "0") + ".png", image);
  };
  await hold(60);
  for (let id = 6; id < 12; id++) {
    const g = new Game({ ...defaults }, 1);
    startAt(g, id, worlds[id].m);
    populate(g);
    const keys = [];
    while (keys.length < 900 && !g.over && !g.sky.quest.won) {
      const u = Math.round(g.cpu());
      keys.push(u);
      for (let j = 0; j < 4; j++) g.step(u);
    }
    assert(g.sky.quest.won);
    await click('[data-sky="' + id + '"]');
    await hold(75);
    await click("#fly");
    const start = count;
    for (let a = 0; a < keys.length + 5; a += 16) {
      const frames = await p.evaluate(
        ({ a, list, record }) => {
          const frames = [];
          const screen = document.querySelector("#game>canvas");
          for (const [i, u] of list.entries()) {
            for (const [key, dir] of [
              ["ArrowLeft", -1],
              ["ArrowRight", 1],
            ])
              window.dispatchEvent(
                new KeyboardEvent(dir === u ? "keydown" : "keyup", {
                  code: key,
                }),
              );
            window.advance((window.now += 1000 / 30 + (a + i === 0 ? 0.2 : 0)));
            if (record)
              frames.push(screen.toDataURL("image/png").split(",")[1]);
            if (!document.querySelector("#overlay").hidden) break;
          }
          return frames;
        },
        { a, list: keys.concat([0, 0, 0, 0, 0]).slice(a, a + 16), record },
      );
      for (const frame of frames)
        writeFileSync(
          tmp + String(count++).padStart(5, "0") + ".png",
          Buffer.from(frame, "base64"),
        );
      if (record) await p.waitForTimeout(140);
      if (await p.locator("#nextSky").count()) break;
    }
    const status = await p.locator("#card").textContent();
    const result = await p.evaluate(() => ({
      height: document.querySelector("#score").textContent,
      relics: JSON.parse(localStorage.getItem("ji5.village"))?.relics,
      best: localStorage.getItem("jump-infinity.best.1"),
    }));
    console.log(id, g.score, keys.length, status, result, errors);
    results.push({ id, frames: keys.length, start, ...result });
    assert.equal(result.relics, (1 << (id - 5)) - 1);
    assert.equal(result.best, null);
    await hold(48);
    if (id === 10) await snap("victory");
    await click("#nextSky");
  }
  await snap("relics");
  await hold(60);
  await click("#skyVillage");
  await click("#living");
  await click("#page16");
  await p.evaluate(
    () => (document.querySelector("#destination").selectedIndex = 5),
  );
  await hold(48);
  await click("#depart");
  for (let n = 0; n < 20; n++) {
    await p.evaluate(() => {
      for (let i = 0; i < 10; i++) window.advance((window.now += 100));
    });
    if (n === 1) await hold(45);
  }
  await snap("returned");
  await hold(75);
  await p.reload();
  await p.evaluate(() => window.advance(now));
  await click("#adventure");
  await snap("restored");
  await hold(75);
  const v = await p.evaluate(() =>
    JSON.parse(localStorage.getItem("ji5.village")),
  );
  console.log(v.relics, v.surveyed, v.life.reports[0]);
  assert.equal(v.surveyed, 16);
  assert.deepEqual(errors, []);
  writeFileSync(
    record ? root + "play.json" : ".tmp-adventure-play.json",
    JSON.stringify(
      {
        results,
        record,
        count,
        errors,
        restored: v.relics & v.surveyed,
        report: v.life.reports[0],
      },
      null,
      2,
    ),
  );
  if (record)
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-y",
      "-framerate",
      "30",
      "-i",
      tmp + "%05d.png",
      "-frames:v",
      String(count),
      "-vf",
      "scale=720:1360:flags=neighbor,format=yuv420p",
      "-c:v",
      "libx264",
      "-threads",
      "1",
      "-preset",
      "veryfast",
      "-crf",
      "17",
      "-movflags",
      "+faststart",
      root + "sky-adventure.mp4",
    ]);
} finally {
  await b.close();
}
