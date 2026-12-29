import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const b = await chromium.launch();
const encoder = spawn(
  "ffmpeg",
  [
    "-loglevel",
    "error",
    "-y",
    "-f",
    "image2pipe",
    "-framerate",
    "15",
    "-vcodec",
    "png",
    "-i",
    "pipe:0",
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
    "final-media/expansion.mp4",
  ],
  { windowsHide: true, stdio: ["pipe", "ignore", "inherit"] },
);
const finished = once(encoder, "exit");
const chapters = [],
  errors = [];
let count = 0;
try {
  const p = await b.newPage({ viewport: { width: 360, height: 680 } });
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(() => {
    window.now = 10;
    performance.now = () => now;
    Math.random = () => 42 / 4294967296;
    window.requestAnimationFrame = (cb) => {
      window.frame = cb;
      return 1;
    };
    const json = JSON.stringify;
    JSON.stringify = function (obj, ...args) {
      if (obj?.stage?.ps && obj?.sky && obj?.b) window.game = obj;
      return json(obj, ...args);
    };
  });
  const click = (s) => p.evaluate((s) => document.querySelector(s).click(), s);
  const snap = async (n = 1) => {
    const png = await p.screenshot();
    for (let i = 0; i < n; i++) {
      if (!encoder.stdin.write(png)) await once(encoder.stdin, "drain");
      count++;
    }
  };
  const advance = async (n = 1, keys = false) =>
    p.evaluate(
      ({ n, keys }) => {
        for (let j = 0; j < n; j++) {
          if (keys && typeof window.game?.cpu === "function") {
            const u = Math.round(game.cpu());
            for (const [key, dir] of [
              ["ArrowLeft", -1],
              ["ArrowRight", 1],
            ])
              window.dispatchEvent(
                new KeyboardEvent(u === dir ? "keydown" : "keyup", {
                  code: key,
                }),
              );
          }
          frame((window.now += 1000 / 15 + 0.001));
        }
      },
      { n, keys },
    );
  const film = async (n, keys = false) => {
    for (let j = 0; j < n; j++) {
      await advance(1, keys);
      await snap();
    }
  };
  const chapter = (label) => chapters.push({ label, time: count / 15 });
  await p.goto(pathToFileURL("index.html").href);
  await advance();
  chapter("タイトル");
  await snap(24);
  await click("#play");
  await film(31, true);
  await click("#pause");
  await click("#exit");
  chapter("空の冒険");
  await click("#adventure");
  await snap(21);
  await p.evaluate(() => (document.querySelector("#card").scrollTop = 1000));
  await snap(22);
  await click("#skyBack");
  for (let i = 12; i < 20; i++) {
    await click("#spectate");
    await p.evaluate(
      (i) => (document.querySelector("#origin").selectedIndex = i),
      i,
    );
    if (i === 12) {
      chapter("自動観戦");
      await snap(31);
    }
    chapter(await p.locator("#origin option:checked").textContent());
    await click("#goAuto");
    await advance(15);
    await film(43);
    await click("#pause");
    if (i === 19) await snap(22);
    await click("#exit");
  }
  chapter("チャレンジ");
  for (let i = 1; i <= 6; i++) {
    await click("#trials");
    if (i === 1) await snap(22);
    await click('[data-rule="' + i + '"]');
    chapter(await p.textContent("#card h2"));
    await snap(20);
    await click("#goTrial");
    await advance();
    await film(36, true);
    if (await p.locator("#backBtn").count()) await click("#backBtn");
    else {
      await click("#pause");
      await click("#exit");
    }
    await click("#homeBtn");
  }
  chapter("キツネの村");
  await click("#village");
  await film(40);
  assert.deepEqual(errors, []);
  writeFileSync(
    "final-media/chapters.json",
    JSON.stringify({ chapters, count, errors }, null, 2),
  );
  console.log(count);
} finally {
  encoder.stdin.end();
  await b.close();
  assert.equal((await finished)[0], 0);
}
