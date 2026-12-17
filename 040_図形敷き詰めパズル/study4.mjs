import fs from "node:fs";
import { defaults, generate, expose } from "./src/generator.ts";
import { catalog } from "./src/adaptive.ts";
import { structural, features, styles } from "./src/structural.ts";
import { assess } from "./src/difficulty.ts";
import { metrics } from "./src/geometry.ts";
import { logical } from "./src/logic.ts";
import { adapt } from "./src/asset.ts";
import { solve } from "./src/solver.ts";
const path = "results/v4/study.jsonl";
if (process.argv.includes("--fresh")) fs.writeFileSync(path, "");
const done = new Map(
  fs.existsSync(path)
    ? fs
        .readFileSync(path, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((l) => {
          let r = JSON.parse(l);
          return [r.tag, r];
        })
    : [],
);
function stats(p, a = assess(p, "NORMAL")) {
  const f = features(p),
    l = a.info.logic;
  return {
    grade: a.grade,
    score: a.score,
    forced: l.forcedRate,
    chain: l.chain,
    conflict: f.conflict,
    candidates: f.counts.reduce((s, n) => s + n, 0) / p.total,
    cuts: f.cuts.length,
    local: f.local,
    forms: f.forms,
    holes: p.quality.holes,
    perimeter: p.quality.perimeter,
    density: p.quality.density,
    stalled:
      !a.info.min || a.info.min > 3
        ? logical(p, { level: 3 }).status
        : "SOLVED",
  };
}
function trial(group, method, c, parent, s) {
  const { seed, count, shape } = c,
    id = catalog.findIndex((b) => String(b) === String(shape)) + 1;
  const tag = [group, method, id, count, seed].join("/");
  if (done.has(tag)) {
    const r = done.get(tag);
    return r.child ? adapt(r.child, solve(r.child, c.limit), c, tag) : null;
  }
  const t = performance.now();
  let p, status, reason, key, board, sym, analysis;
  if (s)
    ({ p, status, reason, key, board, sym, analysis } = structural(
      c,
      s,
      parent && expose(parent),
    ));
  else {
    const r = generate(
      { ...c, mode: method.includes("A6") ? "MUTATION" : method },
      parent,
    );
    p = r.problem;
    status =
      p?.result.status ?? (r.reason === "TIMEOUT" ? "TIMEOUT" : "FAILED");
    reason = r.reason;
    key = p?.hash;
    board = p;
  }
  const child = p?.unique ? expose(p) : undefined;
  const info = child ? stats(p, analysis) : {};
  const row = {
    tag,
    group,
    method,
    id,
    count,
    seed,
    s,
    status,
    reason,
    key,
    sym,
    density: board && metrics(board.cells).density,
    child,
    ...info,
    ms: performance.now() - t,
    parent: parent?.hash,
    base: parent && stats(parent),
    rss: process.memoryUsage.rss(),
  };
  fs.appendFileSync(path, JSON.stringify(row) + "\n");
  return child ? p : null;
}
for (const id of [1, 2, 3, 5, 9, 31, 48, 198])
  for (let i = 0; i < 48; i++) {
    const c = {
      ...defaults,
      shape: catalog[id - 1],
      count: [4, 5, 6, 8][i % 4],
      seed: 41000 + i,
      unique: false,
      attempts: 1,
    };
    const parent = generate({
      ...c,
      unique: true,
      attempts: 10,
      mode: "IRREGULAR",
    }).problem;
    for (const method of ["RANDOM", "RECTANGLE", "A6", "A8", "A9", "A10"]) {
      const s =
        method === "A8"
          ? styles[(i + Math.floor(i / 4)) % 4]
          : method === "A9"
            ? styles[4 + (Math.floor(i / 4) % 4)]
            : method === "A10"
              ? styles[8 + (i % 2)]
              : undefined;
      if ((method === "A6" || method === "A10") && !parent) continue;
      trial(
        "C",
        method,
        c,
        ["A6", "A10"].includes(method) ? parent : undefined,
        s,
      );
    }
  }
let pool = JSON.parse(fs.readFileSync("public/set.json")).map((b) =>
  adapt(
    b,
    solve(b, defaults.limit),
    { ...defaults, shape: b.shape, count: b.count },
    b.id,
  ),
);
const original = pool.slice();
for (const [group, rank] of Object.entries({
  quality: (a) => a.score,
  normal: (a) => Number(a.grade === "NORMAL"),
  low: (a) => -a.forced,
  dense: (a) => a.density,
  large: (a, p) => p.shape.length,
  small: (a, p) => -p.shape.length,
})) {
  const ordered = pool
    .map((p) => ({ p, v: rank(stats(p), p) }))
    .sort((a, b) => b.v - a.v);
  for (const { p } of ordered.slice(0, 4)) {
    const k = original.indexOf(p);
    pool.splice(pool.indexOf(p), 1);
    for (const method of ["A6", "eA6", "A10", "eA10"]) {
      let parent = p;
      for (let i = 0; i < 24; i++) {
        const c = {
          ...p.config,
          attempts: 1,
          unique: false,
          seed: 50000 + k * 30 + i,
        };
        const child = trial(
          group + "-" + p.config.count + "-" + k,
          method,
          c,
          parent,
          method.endsWith("10") ? styles[8 + (i % 2)] : undefined,
        );
        if (
          method.startsWith("e") &&
          child &&
          stats(child).score > stats(parent).score
        )
          parent = child;
      }
    }
  }
}
