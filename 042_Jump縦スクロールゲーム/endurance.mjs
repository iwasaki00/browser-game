import { chromium, webkit } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const baseline = process.argv.includes("--baseline")
const html = await readFile("index.html","utf8")
const page = baseline ? html.replaceAll("FOX VILLAGE","SKY EXPLORER").replace("v0.5.0","v0.4.0").replace(/<section id="town".*\n/,"").replace(/<div class="row"><button id="village".*\n/,'<button id="museum">✦　天空博物館</button>\n') : html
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
  res.end(file==="index.html"?page:await readFile(file));
});

await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await chromium.launch({
  args: ["--enable-precise-memory-info"],
});
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  p.on("pageerror", (e) => console.error(e));
  await p.addInitScript(() => {
    window.voices = window.activeNodes = window.peakNodes = 0;
    const old = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () {
      window.voices++;
      const node = old.call(this);
      window.peakNodes=Math.max(window.peakNodes,++window.activeNodes)
      node.addEventListener("ended",()=>window.activeNodes--,{once:true})
      return node;
    };
  });
  await p.goto("http://127.0.0.1:" + server.address().port);
  await p.click("#lab");
  await p.click("#cpu");
  await p.click("#reset");
  await p.evaluate(
    () => (document.querySelector("#bench").dataset.active = "1"),
  );
  const client=await p.context().newCDPSession(p)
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
    const nodes=await p.evaluate(()=>[window.activeNodes,window.peakNodes])
    const dom=await client.send("Memory.getDOMCounters")
    if(i===9)await client.send("HeapProfiler.collectGarbage")
    console.log(JSON.stringify({row,nodes,dom,heap:(await client.send("Runtime.getHeapUsage")).usedSize}));
  }
} finally {
  await browser.close();
  server.close();
}
