import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile, writeFile, appendFile } from "node:fs/promises";
const version = JSON.parse(await readFile("package.json")).version;
const files = {};
for (const f of ["index.html", "style.css", "dist/game.js"])
  files["/" + f] = await readFile(f);
const server = createServer((req, res) => {
  const k = req.url === "/" ? "/index.html" : req.url;
  res.setHeader(
    "Content-Type",
    k.endsWith("js")
      ? "application/javascript"
      : k.endsWith("css")
        ? "text/css"
        : "text/html;charset=utf-8",
  );
  res.end(files[k]);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const seconds = Number(process.argv[2]) || 600;
async function measure(scene) {
  const browser = await chromium.launch({
    args: ["--enable-precise-memory-info"],
  });
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    p.setDefaultTimeout(9000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.addInitScript(() => {
      const m = (window.statsPerf = {
        voices: 0,
        live: 0,
        peak: 0,
        raf: 0,
        pending: 0,
        maxPending: 0,
        frames: 0,
        ms: 0,
        worst: 0,
      });
      const raf = (window.rawFrame = window.requestAnimationFrame.bind(window));
      window.requestAnimationFrame = (cb) => {
        m.maxPending = Math.max(m.maxPending, ++m.pending);
        return raf((t) => {
          m.pending--;
          const a = performance.now();
          cb(t);
          const ms = performance.now() - a;
          m.frames++;
          m.ms += ms;
          m.worst = Math.max(m.worst, ms);
        });
      };
      const make = AudioContext.prototype.createOscillator;
      AudioContext.prototype.createOscillator = function () {
        const node = make.call(this);
        m.voices++;
        m.peak = Math.max(m.peak, ++m.live);
        node.addEventListener("ended", () => --m.live, { once: true });
        return node;
      };
      const at = "2026-12-27T00:00:00Z";
      const seen = Object.fromEntries(
        [
          "world/0",
          "world/1",
          "world/2",
          "world/3",
          "world/4",
          "world/5",
          "actor/0",
          "actor/1",
          "star/0",
          "island/2",
        ].map((k) => [k, at]),
      );
      localStorage.setItem(
        "ji5.village",
        JSON.stringify({
          version: 5,
          seen,
          best: 3300,
          rescued: [1, 2, 3, 4, 5],
          tank: Array(8).fill(at),
          plants: Array(11).fill(4),
        }),
      );
    });
    await p.goto("http://127.0.0.1:" + server.address().port);
    const client = await p.context().newCDPSession(p);
    const mem = async (gc) => {
      if (gc) await client.send("HeapProfiler.collectGarbage");
      return (await client.send("Runtime.getHeapUsage")).usedSize;
    };
    if (scene.startsWith("jump")) {
      for (const id of ["lab", "cpu", "reset"]) await p.click("#" + id);
      if(scene==="jump-muted")await p.locator("#mute").evaluate(el=>el.click())
      if(scene==="jump-no-panel")await p.locator("aside").evaluate(el=>el.style.display="none")
    } else {
      await p.click("#village");
      if (scene === "tank") await p.click('[data-site="4"]');
    }
    await p.waitForTimeout(600);
    const file = "perf-" + version + "-" + scene + (process.env.PERF_SUFFIX || "") + ".jsonl";
    await writeFile(
      file,
      JSON.stringify({
        version,
        scene,
        seconds,
        browser: browser.version(),
        gcStart: await mem(true),
        dom: await client.send("Memory.getDOMCounters"),
      }) + "\n",
    );
    for (let left = seconds; left > 0; left -= 60) {
      const row = await p.evaluate(
        async (duration) => {
          const m = window.statsPerf;
          m.frames = m.ms = m.worst = m.maxPending = 0;
          const start = performance.now(),
            raf = [],
            heaps = [];
          let last = start;
          // Sample on an uninstrumented frame callback.
          const before = m.voices;
          const raw = window.rawFrame;
          await new Promise((resolve) => {
            function sample(t) {
              const now = performance.now();
              raf.push(now - last);
              last = now;
              if (raf.length % 30 === 0)
                heaps.push(performance.memory.usedJSHeapSize);
              if (now - start < duration * 1000) raw(sample);
              else resolve();
            }
            raw(sample);
          });
          raf.sort((a, b) => a - b);
          const v = JSON.parse(localStorage.getItem("ji5.village"));
          return {
            fps: +((m.frames * 1000) / (last - start)).toFixed(2),
            p95: raf[Math.floor(raf.length * 0.95)],
            ms: +(m.ms / m.frames).toFixed(3),
            worst: m.worst,
            live: m.live,
            peak: m.peak,
            total: m.voices,
            voices: m.voices - before,
            maxPending: m.maxPending,
            heap: [Math.min(...heaps), Math.max(...heaps)],
            events: v.life?.events?.length,
            size: localStorage.getItem("ji5.village").length,
            screen: document.querySelector("#town").hidden
              ? document.querySelector("#stats").textContent.slice(0, 76)
              : document.querySelector("#vSheet").hidden
                ? "村"
                : "水族館",
          };
        },
        Math.min(left, 60),
      );
      Object.assign(row, {
        used: await mem(false),
        dom: await client.send("Memory.getDOMCounters"),
        errors,
      });
      if (left <= 60) row.gcEnd = await mem(true);
      await appendFile(file, JSON.stringify(row) + "\n");
      console.log(
        scene,
        seconds - left,
        row.fps,
        row.ms,
        row.live,
        errors.length,
      );
    }
  } finally {
    await browser.close();
  }
}
try {
  await Promise.all(
    (process.argv.length > 3
      ? process.argv.slice(3)
      : ["jump", "village", "tank"]
    ).map(measure),
  );
} finally {
  server.close();
}
