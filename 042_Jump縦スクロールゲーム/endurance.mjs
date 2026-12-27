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
const browser = await chromium.launch({
  args: ["--enable-precise-memory-info"],
});
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  p.on("pageerror", (e) => console.error(e));
  await p.addInitScript(() => {
    window.voices = 0;
    const old = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () {
      window.voices++;
      return old.call(this);
    };
  });
  await p.goto("http://127.0.0.1:" + server.address().port);
  await p.click("#lab");
  await p.click("#cpu");
  await p.click("#reset");
  await p.evaluate(
    () => (document.querySelector("#bench").dataset.active = "1"),
  );
  for (let i = 0; i < 10; i++) {
    const row = await p.evaluate(async () => {
      const start = performance.now(),
        v = window.voices;
      let prev = start,
        rows = [],
        worlds = new Set(),
        heaps = [];
      while (prev - start < 60000) {
        await new Promise(requestAnimationFrame);
        const t = performance.now(),
          sample = document
            .querySelector("#bench")
            .dataset.sample.split(",")
            .map(Number);
        rows.push([t - prev, ...sample]);
        worlds.add(sample[10]);
        prev = t;
        if (rows.length % 60 === 0)
          heaps.push(performance.memory.usedJSHeapSize);
      }
      return [
        rows.length,
        Math.round((rows.length * 1e5) / (prev - start)) / 100,
        window.voices - v,
        Math.min(...heaps),
        Math.max(...heaps),
        [...worlds],
        rows.at(-1).at(-1),
        ...[0, 1, 2, 3, 7, 8, 9, 10].map((i) => {
          const a = rows.map((r) => r[i]).sort((x, y) => x - y);
          return [
            a.reduce((x, y) => x + y) / a.length,
            a[Math.floor(0.95 * a.length)],
            a.at(-1),
          ].map((x) => +x.toFixed(3));
        }),
      ];
    });
    console.log(JSON.stringify(row));
  }
} finally {
  await browser.close();
  server.close();
}
