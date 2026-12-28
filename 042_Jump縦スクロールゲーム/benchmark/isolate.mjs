import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import os from "node:os";
const b = await chromium.launch({ args: ["--enable-precise-memory-info"] });
const results = { errors: [], tests: [] };
const save = () =>
  writeFileSync("benchmark/isolate.json", JSON.stringify(results, null, 2));
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  p.on("pageerror", (e) => {
    console.error(e);
    results.errors.push(e.message);
  });
  p.setDefaultTimeout(16000);
  await p.goto(pathToFileURL("index.html").href);
  const click = (id) => p.locator("#" + id).evaluate((e) => e.click()),
    wait = (n) => p.waitForTimeout(n),
    select = (id, n) => p.selectOption("#" + id, String(n), { force: true });
  await p.click("#lab");
  await select("quality", 1);
  await click("cpu");
  const cd = await p.context().newCDPSession(p);
  const env = async () => ({
    cpus: os.cpus().map((c) => c.times),
    mhz: os.cpus()[0].speed,
    processes: (
      await browserCD.send("SystemInfo.getProcessInfo")
    ).processInfo.map((p) => [p.id, p.type, p.cpuTime]),
  });
  const browserCD = await b.newBrowserCDPSession();
  async function sample(key, ms, opts = {}) {
    const before = await env();
    const row = await p.evaluate(
      async ({ key, ms, opts }) => {
        const btn = (id) => document.querySelector("#" + id).click();
        if (opts.alt) {
          document.querySelector("#alt").value = String(opts.alt);
          btn("travel");
        } else if (!opts.keep) btn("reset");
        if (opts.replay) btn("playPerf");
        else if (opts.record) btn("capturePerf");
        else if (key !== "base") window.perfTest(opts.condition || key);
        const begin = performance.now(),
          intervals = [], windows=[];
        let then = begin;
        await new Promise((done) => {
          function tick() {
            const now = performance.now();
            intervals.push(now - then);
            then = now;
            if(key==="fixed" && now-begin>=10000*(windows.length+1))windows.push({t:now-begin,n:intervals.length,heap:performance.memory.usedJSHeapSize,peak:window.perfRead().stats.peak});
            if (opts.replay ? !!window.perfRead().status : now - begin >= ms)
              done();
            else if (now - begin > ms + 5000) done();
            else requestAnimationFrame(tick);
          }
          requestAnimationFrame(tick);
        });
        if (opts.record) btn("capturePerf");
        intervals.sort((a, b) => a - b);
        return {
          key,
          opts,
          windows,duration: then - begin,
          fps: (intervals.length * 1000) / (then - begin),
          p95: intervals[Math.floor(0.95 * intervals.length)],
          heap: performance.memory?.usedJSHeapSize,
          ...(key === "base" ? {} : window.perfRead()),
        };
      },
      { key, ms, opts },
    );
    const end = await env();
    const delta = end.cpus.map((c, i) =>
      Object.fromEntries(
        Object.keys(c).map((k) => [k, c[k] - before.cpus[i][k]]),
      ),
    );
    row.hostBusy =
      1 -
      delta.reduce((n, c) => n + c.idle, 0) /
        delta.reduce(
          (n, c) => n + Object.values(c).reduce((s, v) => s + v, 0),
          0,
        );
    row.mhz = end.mhz;
    row.processCPUSeconds = end.processes.map(([id, type, n]) => [
      type,
      n - (before.processes.find((x) => x[0] === id)?.[2] ?? n),
    ]);
    results.tests.push(row);
    save();
    console.log(key, row.fps.toFixed(1), row.height, row.status || "");
    if (opts.replay) assert.equal(row.status, "再現一致");
  }
  for (const alt of [5000, 8000, 10000])
    await sample("alt-" + alt, 5500, { alt, condition: "profile" });
  await sample("base", 6000);
  await sample("profile", 6000);
  await sample("record", 6000, { record: true });
  await p.locator("#comparePerf").evaluate((e) => (e.checked = true));
  for (const mode of [
    "profile",
    "no-bg",
    "no-fx",
    "no-audio",
    "no-highlight",
    "no-snapshot",
    "no-ui",
    "records",
    "no-save",
    "no-log",
  ]) {
    await select("perfMode", mode);
    await sample("replay-" + mode, 6000, { replay: true, keep: true });
  }
  for (const quality of [0, 2, 3]) {
    await select("quality", quality);
    await select("perfMode", "profile");
    await sample("quality-" + quality, 6000, { replay: true, keep: true });
  }
  await select("quality", 1);
  await sample("fixed", 120000);
  // Separate synthetic stress experiment, same paused frame, no timing claims about real gameplay.
  await click("reset");
  await wait(1100);
  await click("stop");
  const depth = async (n) =>
    p.evaluate((n) => {
      const c = document.querySelector("canvas").getContext("2d");
      for (let i = 0; i < Math.abs(n); i++) {
        if (n > 0) {
          c.save();
          c.lineWidth = (i % 2) + 1;
        } else c.restore();
      }
    }, n);
  for (const [key, n] of [
    ["flat", 0],
    ["deep", 90000],
    ["restored", -90000],
  ]) {
    await depth(n);
    await wait(600);
    await sample(key, 8000, { keep: true, condition: "profile" });
  }
  await cd.send("Profiler.enable");
  await cd.send("Profiler.start");
  const trace = [];
  cd.on("Tracing.dataCollected", (x) => trace.push(...x.value));
  await cd.send("Tracing.start", {
    categories: "devtools.timeline,v8,blink.user_timing",
    transferMode: "ReportEvents",
  });
  await sample("trace", 5500, { condition: "profile" });
  const done = new Promise((r) => cd.once("Tracing.tracingComplete", r));
  await cd.send("Tracing.end");
  await done;
  const { profile } = await cd.send("Profiler.stop");
  writeFileSync("benchmark/cpu.cpuprofile", JSON.stringify(profile));
  const counts = {};
  for (const ev of trace) {
    if (ev.ph !== "X") continue;
    const c = (counts[ev.name] ??= { calls: 0, ms: 0 });
    c.calls++;
    c.ms += (ev.dur || 0) / 1000;
  }
  results.trace = counts;
  save();
  assert.deepEqual(results.errors, []);
} finally {
  await b.close();
}
