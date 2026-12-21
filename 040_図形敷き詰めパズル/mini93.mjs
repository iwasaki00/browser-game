import fs from "node:fs";
import assert from "node:assert/strict";
import { catalog } from "./src/adaptive.ts";
import { defaults, generate, modes } from "./src/generator.ts";
import { asset, independent, playable } from "./src/asset.ts";
import { canonical } from "./src/quality.ts";
import { key } from "./src/geometry.ts";
import { logical } from "./src/logic.ts";

const root = "results/v093/",
  old = JSON.parse(fs.readFileSync("public/set.json")),
  save = (name, v) => fs.writeFileSync(name, JSON.stringify(v));
const ids = [532, ...Array.from({ length: 19 }, (_, i) => i + 1)];
const historical = new Set(
  fs
    .readFileSync("results/v4/study.jsonl", "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line).key)
    .filter(Boolean),
);
const counts = [3, 4, 5, 6, 8, 10, 12],
  seen = new Set(old.map(canonical)),
  pool = [],
  rows = [];
function trial(id, mode, count, stage) {
  const shape = catalog[id - 1],
    seed = 9300001 + rows.length;
  const opt = {
    ...defaults,
    shape,
    mode,
    count,
    seed,
    attempts: 1,
    unique: false,
    width: 11,
    height: 13,
    budget: 700,
  };
  const { problem: p, reason, elapsed } = generate(opt);
  const t = {
    stage,
    id,
    size: shape.length,
    mode,
    count,
    seed,
    reason,
    ms: elapsed,
    total: shape.length * count,
    generated: !!p,
    unique: !!p?.unique,
    distinct: false,
  };
  rows.push(t);
  if (!p) return;
  const m = p.quality;
  Object.assign(t, {
    w: m.w,
    h: m.h,
    cell: Math.min(364 / m.w, 432 / m.h),
    density: m.density,
    holes: m.holes,
    tips: m.tips,
  });
  if (!p.unique) return;
  const hash = canonical(p);
  t.distinct = !seen.has(hash);
  t.inStudy = historical.has(hash);
  seen.add(hash);
  const start = performance.now();
  if (independent(p) !== 1) {
    t.reason = "INDEPENDENT_LIMIT";
    return;
  }
  const a = asset(p, mode, seed);
  t.validationMs = performance.now() - start;
  const l = logical(a, { level: a.min || 1, depth: 3 });
  Object.assign(t, {
    grade: a.grade,
    score: a.quality.score,
    forced: l.forcedRate,
    status: l.status,
    logicMs: l.ms,
    level: a.min,
    uses: a.uses,
    hash,
  });
  if (
    !playable(a) ||
    t.inStudy ||
    !t.distinct ||
    !["BEGINNER", "EASY", "NORMAL"].includes(a.grade) ||
    !l.status.startsWith("SOLVED")
  )
    return;
  if (
    Math.max(m.ratio, 1 / m.ratio) > 2.4 ||
    m.holes > 1 ||
    m.tips > 6 ||
    t.cell < 31 ||
    t.total > 40 ||
    (t.size > 2 && t.total < 12) ||
    m.density < 0.4
  )
    return;
  t.appeal =
    t.score +
    12 * m.density -
    5 * m.tips -
    7 * m.holes -
    4 * Math.abs(Math.log(m.w / m.h)) -
    Math.abs(t.total - 23) * 0.4 +
    Math.min(7, l.forcedRate * 14) +
    (a.min > 1 ? 9 : 0);
  pool.push({ a, t });
}
for (const id of ids)
  for (const mode of modes)
    for (const count of counts) trial(id, mode, count, 1);
for (const id of ids) {
  const scores = modes
    .map((mode) => ({
      mode,
      v: rows.filter((r) => r.id === id && r.mode === mode && r.distinct)
        .length,
    }))
    .sort((a, b) => b.v - a.v);
  const options = counts.filter((c) => c * catalog[id - 1].length <= 40);
  for (let i = 0; i < (id === 532 ? 160 : id <= 2 ? 80 : 22); i++)
    trial(
      id,
      scores[i % 2].mode,
      options[Math.floor(i / 2) % options.length],
      2,
    );
}
save(root + "trials.json", rows);
const mean = (x) => (x.length ? x.reduce((s, v) => s + v, 0) / x.length : null);
function summary(x) {
  const n = x.length,
    gen = x.filter((t) => t.generated).length,
    u = x.filter((t) => t.unique).length,
    d = x.filter((t) => t.distinct).length;
  return {
    n,
    gen,
    u,
    d,
    genRate: gen / n,
    uniqueRate: u / n,
    distinctRate: d / n,
    ms: mean(x.map((t) => t.ms)),
    logicMs: mean(x.filter((t) => t.logicMs != null).map((t) => t.logicMs)),
    score: mean(x.filter((t) => t.score != null).map((t) => t.score)),
    timeout: x.filter((t) => [t.reason, t.status].includes("TIMEOUT")).length,
    grades: Object.fromEntries(
      Object.entries(
        Object.groupBy(
          x.filter((t) => t.grade),
          (t) => t.grade,
        ),
      ).map(([k, a]) => [k, a.length]),
    ),
  };
}
const report = {
  version: "0.9.3",
  all: summary(rows),
  byMode: modes.map((mode) => ({
    mode,
    ...summary(rows.filter((t) => t.mode === mode)),
  })),
  shapes: ids.map((id) => ({
    id,
    size: catalog[id - 1].length,
    key: key(catalog[id - 1]),
    ...summary(rows.filter((t) => t.id === id)),
    modes: modes.map((mode) => ({
      mode,
      ...summary(rows.filter((t) => t.id === id && t.mode === mode)),
    })),
  })),
};
save("public/mini-study.json", report);
console.log(report.all);
const chosen = [],
  boards = new Set(old.map((a) => key(a.cells)));
for (const size of [2, 3, 4, 5]) {
  const selected = [];
  for (let i = 0; i < (size === 2 ? 10 : 20); i++) {
    const group = pool.filter(
      ({ a, t }) => t.size === size && !boards.has(key(a.cells)),
    );
    const weight = ({ a, t }) =>
      t.appeal -
      26 * selected.filter((b) => b.t.id === t.id).length -
      5 * selected.filter((b) => b.t.count === t.count).length -
      7 * selected.filter((b) => b.a.grade === a.grade).length -
      (selected.at(-1)?.t.id === t.id ? 28 : 0) -
      (selected.at(-1)?.t.count === t.count ? 20 : 0);
    const choice = group.sort((a, b) => weight(b) - weight(a))[0];
    if (!choice) break;
    boards.add(key(choice.a.cells));
    selected.push(choice);
    chosen.push(choice);
  }
  console.log(
    size,
    selected.length,
    selected.map((c) => c.t.id),
    selected.map((c) => c.t.grade[0]).join(""),
  );
}
const mini = chosen.map(({ a, t }, i) => ({
  ...a,
  number: 131 + i,
  sets: ["MINI " + t.size],
  miniVersion: "0.9.3",
  created: "2026-12-21T00:00:00.000Z",
}));
assert.equal(
  new Set([...old, ...mini].map(canonical)).size,
  old.length + mini.length,
);
save(
  root + "selection.json",
  chosen.map(({ a, t }, i) => ({
    ...t,
    number: i + 131,
    problemId: a.id,
    checks: a.checks,
    r: a.r,
    f: a.f,
  })),
);
assert.equal(mini.length, 70);
save("public/mini.json", mini);
const stats = (all) =>
  all.map((a, i) => {
    const { w, h, density, holes, tips } = a.metrics;
    const l = logical(a, { level: a.min, depth: 3 });
    return {
      number: i + 1,
      id: a.id,
      size: a.shape.length,
      count: a.count,
      total: a.cells.length,
      w,
      h,
      density,
      holes,
      tips,
      forced: l.forcedRate,
      grade: a.grade,
      min: a.min,
      uses: a.uses,
      score: a.quality.score,
      mode: a.mode,
    };
  });
save(root + "bank.json", stats([...old, ...mini]));
