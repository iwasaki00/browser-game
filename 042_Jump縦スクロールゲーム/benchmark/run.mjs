import { chromium, webkit } from "playwright";
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";
const [rev = "052", seconds = "600", mode = "base", engine = "chromium"] =
  process.argv.slice(2);
const b = await { chromium, webkit }[engine].launch({
  args: engine === "chromium" ? ["--enable-precise-memory-info"] : [],
});
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  p.setDefaultTimeout(8000);
  const errors = [];
  p.on("pageerror", (e) => {
    console.error(e);
    errors.push(e.message);
  });
  await p.addInitScript(() => {
    const depths = new WeakMap();
    window.balance = 0;
    for (const [key, d] of [
      ["save", 1],
      ["restore", -1],
    ]) {
      const orig = CanvasRenderingContext2D.prototype[key];
      CanvasRenderingContext2D.prototype[key] = function () {
        const n = (depths.get(this) || 0) + d;
        depths.set(this, n);
        if (
          this.canvas.width === 360 &&
          this.canvas.height === 680 &&
          this.canvas.isConnected
        )
          window.balance = n;
        return orig.call(this);
      };
    }
    const raw = window.requestAnimationFrame.bind(window);
    const r = (window.result = {
      times: [],
      js: [],
      live: 0,
      peak: 0,
      total: 0,
      pending: 0,
      max: 0,
    });
    window.requestAnimationFrame = (fn) => {
      r.max = Math.max(r.max, ++r.pending);
      return raw((t) => {
        r.pending--;
        const now = performance.now();
        fn(t);
        r.js.push(performance.now() - now);
        r.times.push(now);
      });
    };
    if (window.AudioContext) {
      const f = AudioContext.prototype.createOscillator;
      AudioContext.prototype.createOscillator = function () {
        const n = f.call(this);
        r.peak = Math.max(r.peak, ++r.live);
        r.total++;
        n.addEventListener("ended", () => r.live--, { once: true });
        return n;
      };
    }
  });
  await p.goto(
    pathToFileURL(rev === "040" ? ".tmp-040/index.html" : rev === "051" ? "benchmark/051/index.html" : "index.html")
      .href,
  );
  if(mode==="spectate"){
    await p.click("#settings")
    await p.selectOption("#quality","1",{force:true})
    await p.click("#done")
    await p.click("#spectate")
    await p.selectOption("#origin",{index:19})
    await p.click("#goAuto")
  }else{
  await p.click("#lab");
  await p.selectOption("#quality", "1", { force: true });
  await p.click("#cpu");
  await p.click("#reset");
  if (mode !== "base") await p.evaluate((mode) => window.perfTest(mode), mode);
  }
  const cd = engine === "chromium" ? await p.context().newCDPSession(p) : null;
  const mem = async () => {
    if (cd) {
      await cd.send("HeapProfiler.collectGarbage");
      return (await cd.send("Runtime.getHeapUsage")).usedSize;
    }
  };
  if (cd) await cd.send("Performance.enable");
  const out = {
    rev,
    seconds,
    mode,
    engine,
    browser: b.version(),
    start: new Date(),
    gcStart: await mem(),
    errors,
    rows: [],
  };
  const save = () =>
    writeFileSync(
      "benchmark/" + [rev, engine, mode, seconds].join("-") + ".json",
      JSON.stringify(out, null, 2),
    );
  await p.evaluate(() => {
    const r = window.result;
    r.js = [];
    r.times = [];
    r.start = performance.now();
  });
  for (let left = +seconds; left > 0; left -= 60) {
    await p.waitForTimeout(Math.min(60, left) * 1000);
    const row = await p.evaluate(() => {
      const r = window.result,
        now = performance.now(),
        dt = now - r.start,
        a = r.times
          .map((x, i) => x - (i ? r.times[i - 1] : r.start))
          .sort((a, b) => a - b),
        q = (f) => +a[Math.floor(f * a.length)]?.toFixed(2);
      const row = {
        balance: window.balance,
        n: a.length,
        dt,
        fps: +((a.length * 1000) / dt).toFixed(2),
        p50: q(0.5),
        p95: q(0.95),
        p99: q(0.99),
        slow: a.filter((x) => x > 25).length,
        ms: +(r.js.reduce((s, n) => s + n, 0) / a.length).toFixed(3),
        heap: performance.memory?.usedJSHeapSize,
        live: r.live,
        peak: r.peak,
        total: r.total,
        max: r.max,
        height: document.querySelector("#score").textContent,
        stats: document.querySelector("#stats")?.textContent,
        diag: window.perfRead?.(),
      };
      r.js = [];
      r.times = [];
      r.start = now;
      return row;
    });
    if (cd)
      row.cpu = (await cd.send("Performance.getMetrics")).metrics.filter((x) =>
        [
          "TaskDuration",
          "ScriptDuration",
          "LayoutDuration",
          "RecalcStyleDuration",
        ].includes(x.name),
      );
    out.rows.push(row);
    save();
    console.log(rev, mode, row.height, row.fps, row.ms, row.p95);
  }
  if(mode==="spectate"){
    await p.click("#pause")
    out.summary=await p.textContent("#card")
    await p.click("#exit")
    await p.waitForTimeout(1500)
    out.afterExit=await p.evaluate(()=>({voices:result.live,pending:result.pending,storage:Object.keys(localStorage),title:!document.querySelector("#home").hidden}))
  }
  out.gcEnd = await mem();
  save();
} finally {
  await b.close();
}
