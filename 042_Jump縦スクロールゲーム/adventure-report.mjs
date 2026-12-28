import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const root = "adventure-media/";
const data = ["052", "060"].map((v) => {
  const a = JSON.parse(
    readFileSync("benchmark/" + v + "-chromium-base-600.json", "utf8"),
  );
  assert(a.gcEnd && a.rows.length === 10 && !a.errors.length);
  let prev = 0,
    n = 0,
    ms = 0;
  const rows = a.rows.map((r, i) => {
    const task = r.cpu.find((m) => m.name === "TaskDuration").value;
    const seconds = task - prev;
    prev = task;
    n += r.n;
    ms += r.dt;
    return {
      minute: i + 1,
      height: parseInt(r.height),
      fps: r.fps,
      p95: r.p95,
      p99: r.p99,
      slow: r.slow,
      task: +seconds.toFixed(3),
      heap: +(r.heap / 1e6).toFixed(3),
      js: r.ms,
      balance: r.balance,
      raf: r.max,
      osc: r.live,
      peak: r.peak,
    };
  });
  const first = rows[0],
    last = rows.at(-1);
  return {
    version: v === "052" ? "v0.5.2" : "v0.6.0",
    avg: +((n * 1000) / ms).toFixed(3),
    loss: +((100 * (first.fps - last.fps)) / first.fps).toFixed(3),
    gc: [a.gcStart, a.gcEnd].map((x) => +(x / 1e6).toFixed(3)),
    task: +prev.toFixed(3),
    slow: rows.reduce((n, r) => n + r.slow, 0),
    rows,
  };
});
const columns = Object.keys(data[0].rows[0]);
writeFileSync(
  root + "performance.csv",
  [
    "version," + columns.join(","),
    ...data.flatMap((a) =>
      a.rows.map((row) => [a.version, ...columns.map((k) => row[k])].join(",")),
    ),
  ].join("\n") + "\n",
);
writeFileSync(
  root + "performance.js",
  "const measurements=" + JSON.stringify(data, null, 2) + ";\n",
);
console.log(
  data.map(({ rows, ...a }) => ({
    ...a,
    first: rows[0],
    last: rows.at(-1),
    max: Math.max(...rows.map((x) => x.balance)),
    peak: Math.max(...rows.map((x) => x.peak)),
  })),
);
