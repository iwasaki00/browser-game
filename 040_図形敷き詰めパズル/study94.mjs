import fs from "node:fs";
import { piece, canonicalDual, exact, reason } from "./src/dual.ts";
import { grow, quality, policy } from "./src/dualGenerate.ts";
const root = "results/v094/",
  stage = Number(process.argv[2]),
  file = root + "stage" + stage + ".jsonl";
const ids = [532, ...Array.from({ length: 19 }, (_, j) => j + 1)],
  pairs = ids.flatMap((a, i) => ids.slice(i + 1).map((b) => [a, b])),
  focus = pairs.filter(([a, b]) => a !== 532 && b <= 7);
const counts = ["1+2", "2+2", "2+3", "3+3", "3+4", "4+4", "4+6"];
const read = (n) =>
  fs.existsSync(n)
    ? fs
        .readFileSync(n, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((x) => JSON.parse(x))
    : [];
const rows = Array.from({ length: stage }, (_, i) =>
  read(root + "stage" + (i + 1) + ".jsonl"),
).flat();
const seen = new Set(rows.map((t) => t.key)),
  done = new Set(rows.map((t) => t.seed));
const weights =
  stage === 4 ? JSON.parse(fs.readFileSync(root + "weights.json")) : [];
let serial = 0;
function run([a, b], counts, mode) {
  const seed = 94000000 + 100000 * stage + serial++,
    pair = a + "+" + b;
  if (done.has(seed)) return;
  let actual = mode;
  if (mode === 6) {
    const w = policy(weights, pair, "", seed);
    counts = w.counts;
    actual = w.mode;
  }
  const [i, j] = counts.split("+").map(Number),
    pieces = [piece(a, i), piece(b, j)];
  const t = {
    stage,
    seed,
    pair,
    counts,
    mode,
    actual,
    group: pieces.map((v) => v.shape.length).join("+"),
    area: pieces.reduce((s, v) => s + v.count * v.shape.length, 0),
  };
  const start = performance.now();
  let p;
  try {
    p = grow(pieces, seed, actual);
  } catch (e) {
    if (e.message !== "接続候補なし") throw e;
  }
  t.ms = performance.now() - start;
  if (p) {
    const q = quality(p),
      res = exact(p);
    Object.assign(t, {
      w: q.w,
      h: q.h,
      score: q.score,
      pass: q.pass,
      nodes: res.nodes,
      exactMs: res.ms,
      status: res.status,
    });
    if (res.status === "UNIQUE") {
      t.key = canonicalDual(p);
      t.fresh = !seen.has(t.key);
      seen.add(t.key);
      const l = reason(p);
      Object.assign(t, {
        logic: l.status,
        logicMs: l.ms,
        grade: l.difficulty,
        cost: l.score,
        uses: l.steps.map((u) => u.rule),
      });
    }
  } else t.status = "FAILED";
  t.rss = process.memoryUsage().rss;
  fs.appendFileSync(file, JSON.stringify(t) + "\n");
  rows.push(t);
}
if (stage === 1)
  for (const pair of pairs) for (let m = 1; m <= 5; m++) run(pair, "2+2", m);
if (stage === 2)
  for (const pair of focus)
    for (const c of counts)
      for (let m = 1; m <= 5; m++) for (let k = 0; k < 2; k++) run(pair, c, m);
if (stage === 3)
  for (const pair of focus) {
    const ranked = rows
      .filter(
        (t) =>
          t.stage === 2 &&
          t.pair === pair.join("+") &&
          t.fresh &&
          t.pass &&
          t.logic === "SOLVED",
      )
      .sort(
        (a, b) =>
          b.score + Math.min(10, b.cost) - a.score - Math.min(10, a.cost),
      );
    for (let k = 0; k < (pair[1] === 2 ? 130 : 16) && ranked.length; k++) {
      const t = ranked[k % Math.min(6, ranked.length)];
      run(pair, t.counts, t.mode);
    }
  }
if (stage === 4)
  for (const pair of focus)
    for (let k = 0; k < 10; k++)
      for (let m = 1; m <= 6; m++) run(pair, counts[k % 7], m);
for (const [m, v] of Object.entries(
  Object.groupBy(
    rows.filter((t) => t.stage === stage),
    (t) => t.mode,
  ),
))
  console.log(
    m,
    v.length,
    v.filter((t) => t.fresh).length,
    v.filter((t) => t.fresh && t.pass && t.logic === "SOLVED").length,
  );
console.log(
  Object.entries(
    Object.groupBy(
      rows.filter((t) => t.fresh && t.pass && t.logic === "SOLVED"),
      (t) => t.group,
    ),
  ).map(([g, v]) => [g, v.length]),
);
