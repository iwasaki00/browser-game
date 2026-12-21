import fs from "node:fs";
import assert from "node:assert/strict";
import {
  piece,
  exact,
  reason,
  solutionKey,
  canonicalDual,
  complete,
  rowKey,
  candidates,
} from "./src/dual.ts";
import { reference } from "./src/dualReference.ts";
import { grow, quality } from "./src/dualGenerate.ts";
const root = "results/v094/",
  rows = [1, 2, 3, 4].flatMap((n) =>
    fs
      .readFileSync(root + "stage" + n + ".jsonl", "utf8")
      .trim()
      .split("\n")
      .map((x) => JSON.parse(x)),
  );
const write = (f, v) => fs.writeFileSync(f, JSON.stringify(v));
const report = {
  tested: 0,
  unfinished: 0,
  verified: 0,
  uses: {},
  checks: 0,
  partial: 0,
  counts: {},
  limits: 0,
};
const pool = [];
for (const t of rows) {
  if (t.status === "FAILED") continue;
  const p = grow(
    t.pair.split("+").map((i, j) => piece(+i, +t.counts.split("+")[j])),
    t.seed,
    t.actual,
  );
  const independent = reference(p);
  report.tested++;
  if (independent.status === "TIMEOUT" || t.status === "TIMEOUT") {
    report.unfinished++;
    continue;
  }
  assert.equal(independent.status, t.status);
  report.counts[t.status] = (report.counts[t.status] || 0) + 1;
  if (!t.key) continue;
  assert.equal(canonicalDual(p), t.key);
  const answer = independent.solutions[0],
    keys = new Set(answer.map(rowKey));
  assert(complete(p, answer));
  assert.equal(solutionKey(exact(p).solutions[0]), solutionKey(answer));
  const l = reason(p);
  for (const step of l.steps) {
    assert.equal(keys.has(rowKey(step.row)), step.action === "PLACE");
    report.uses[step.rule] = (report.uses[step.rule] || 0) + 1;
  }
  if (l.status === "SOLVED") assert(complete(p, l.placed));
  report.verified++;
  if (t.fresh && t.pass && l.status === "SOLVED") pool.push({ t, p, answer });
}
const bank = [],
  pairs = new Map(),
  boards = new Set();
for (const [group, quota] of Object.entries({
  "3+3": 10,
  "3+4": 20,
  "4+4": 10,
  other: 10,
})) {
  const list = pool.filter(({ t }) =>
    group === "other"
      ? !["3+3", "3+4", "4+4"].includes(t.group)
      : group === t.group,
  );
  const rank = ({ t }) =>
    t.score +
    Math.min(14, t.cost) +
    new Set(t.uses).size * 2 -
    (pairs.get(t.pair) || 0) * 25;
  for (let i = 0; i < quota; i++) {
    const target = ["D-A","D-B","D-C"][i%3];
    const value = v => rank(v) + (v.t.grade === target ? 33 : 0);
    const best = list
      .filter(({ t }) => !boards.has(t.key.split("|")[0]))
      .sort((a, b) => value(b) - value(a))[0];
    if (!best) break;
    const { t, p, answer } = best;
    boards.add(t.key.split("|")[0]);
    pairs.set(t.pair, (pairs.get(t.pair) || 0) + 1);
    const l = reason(p);
    for (const step of l.steps) {
      const contra = reference(
        p,
        step.action === "PLACE"
          ? { excluded: [step.row] }
          : { fixed: [step.row] },
      );
      assert.equal(contra.status, "NO SOLUTION");
      report.checks++;
    }
    bank.push({
      ...p,
      id: "DS94-" + t.seed,
      canonicalKey: t.key,
      solution: answer,
      quality: quality(p),
      difficulty: t.grade,
      verification: {
        exact: t.status,
        reference: "UNIQUE",
        logic: l.status,
        steps: l.steps.length,
      },
      stage: t.stage,
      requested: t.mode,
    });
  }
}
for (let i = 0; i < 100; i++) {
  const a = i % 2 ? 1 : 3,
    b = i % 3 ? 4 : 2;
  const p = grow(
    [piece(a, 2, !!(i & 2), !!(i & 4)), piece(b, 2, !!(i & 8), !!(i & 16))],
    i,
    1 + (i % 5),
  );
  const r = exact(p),
    s = r.solutions[0];
  assert(s);
  assert(complete(p, [...s].reverse()));
  const e = p.cells
    .flatMap((x) => [1, 1024].map((d) => [x, x + d]))
    .find(([, y]) => p.cells.includes(y));
  for (const h of [
    {},
    { fixed: [s[0]] },
    { fixed: [s[0], s[0]] },
    { wall: [e] },
    { join: [e] },
    { wall: [e], join: [e] },
    { excluded: [s[0]] },
    { fixed: [s[0]], excluded: [s[0]] },
  ]) {
    const a = exact(p, h),
      b = reference(p, h);
    assert.notEqual(b.status, "TIMEOUT");
    assert.equal(a.status, b.status);
    const l = reason(p, h);
    if (l.status === "CONTRADICTION") assert.equal(b.status, "NO SOLUTION");
    if (l.status === "SOLVED") assert.equal(b.status, "UNIQUE");
    for (const step of l.steps) {
      const f = step.action === "PLACE" ? "excluded" : "fixed";
      assert.equal(
        reference(p, { ...h, [f]: [...(h[f] || []), step.row] }).status,
        "NO SOLUTION",
      );
    }
    report.partial++;
  }
  assert.equal(
    canonicalDual(p),
    canonicalDual({ ...p, pieces: [...p.pieces].reverse() }),
  );
  assert.equal(exact(p, {}, { limit: 0 }).status, "TIMEOUT");
  assert.equal(reason(p, {}, { limit: 0 }).status, "TIMEOUT");
  assert.equal(exact(p, {}, { cancel: () => true }).status, "CANCELLED");
  assert.equal(reason(p, {}, { cancel: () => true }).status, "CANCELLED");
  const changed = {
    ...p,
    pieces: p.pieces.map((v, j) => ({ ...v, count: v.count + (j ? 1 : -1) })),
  };
  assert.equal(exact(changed).status, reference(changed).status);
  assert(!complete(changed, s));
  assert.throws(() => candidates({ ...p, pieces: [p.pieces[0], p.pieces[0]] }));
  if (r.status === "MULTIPLE") {
    const one = exact(p, {}, { limit: r.nodes - 1 });
    assert.equal(one.solutions.length, 1);
    assert.equal(one.status, "TIMEOUT");
    report.limits++;
  }
}
assert(report.limits > 0);
// Two separated L triomino islands each require A, but only one A remains.
const split = {
 format:5,kind:"DUAL",pieces:[piece(1,1),piece(2,2)],seed:0,method:"fixture",
 cells:[0,1,1024,2,3,4,5,6,1030]
}
const fixed=[{shapeId:2,cells:[2,3,4]}]
assert.equal(reason(split,{fixed}).why,"領域間の個数配分が不可能")
assert.equal(exact(split,{fixed}).status,"NO SOLUTION")
assert.equal(reference(split,{fixed}).status,"NO SOLUTION")
const possible={...split,pieces:[piece(1,2),piece(2,1)]}
assert.equal(reference(possible,{fixed}).status,"UNIQUE")
assert.equal(exact(possible,{fixed}).status,"UNIQUE")
assert.equal(complete(possible,[...fixed,{shapeId:1,cells:[0,1,1024]},{shapeId:1,cells:[5,6,1030]}]),true)
assert.notEqual(canonicalDual(possible),canonicalDual(split))
assert.equal(canonicalDual(possible),canonicalDual({...possible,cells:possible.cells.map(c=>1024*(c%1024)-Math.floor(c/1024))}))
assert.notEqual(canonicalDual(possible),canonicalDual({...possible,pieces:[piece(1,2,false),piece(2,1)]}))
assert.equal(bank.length,50)

const summary = (v) => {
  const n = v.length,
    avg = (k, w = v) =>
      w.reduce((a, t) => a + (t[k] || 0), 0) / Math.max(1, w.length);
  const u = v.filter((t) => t.key),
    ok = v.filter((t) => t.status !== "FAILED");
  return {
    n,
    generated: ok.length,
    unique: u.length,
    multiple: v.filter((t) => t.status === "MULTIPLE").length,
    timeout: v.filter((t) => t.status === "TIMEOUT").length,
    fresh: u.filter((t) => t.fresh).length,
    qualityPass: ok.filter((t) => t.pass).length,
    solved: u.filter((t) => t.logic === "SOLVED").length,
    eligible: u.filter((t) => t.fresh && t.pass && t.logic === "SOLVED").length,
    ms: avg("ms"),
    p95: v.map((t) => t.ms).sort((a, b) => a - b)[Math.ceil(n * 0.95) - 1],
    nodes: avg("nodes", ok),
    exact: avg("exactMs", ok),
    logic: avg("logicMs", u),
    quality: avg("score", ok),
    area: avg("area"),
    w: avg("w", ok),
    h: avg("h", ok),
  };
};
const group = (v, k) =>
  Object.entries(Object.groupBy(v, k)).map(([label, a]) => ({
    label,
    ...summary(a),
  }));
const focus = rows.filter((t) => t.stage === 2),
  compare = rows.filter((t) => t.stage === 4);
const rank = group(focus, (t) => t.pair).sort(
  (a, b) => b.eligible - a.eligible || b.quality - a.quality,
);
const data = {
  all: summary(rows),
  stages: group(rows, (t) => t.stage),
  basic: group(
    rows.filter((t) => t.stage === 1),
    (t) => t.pair,
  ).sort((a, b) => b.eligible - a.eligible),
  rank,
  focus: group(focus, (t) => t.pair + " D" + t.mode),
  counts: group(focus, (t) => t.counts),
  modes: group(focus, (t) => "D" + t.mode),
  comparison: group(compare, (t) => "D" + t.mode),
  rss: Math.max(...rows.map((t) => t.rss)),
  report,
  grades: group(
    rows.filter((t) => t.key),
    (t) => t.grade,
  ),
};
write(root + "summary.json", data);
write(root + "bank.json", bank);
write("public/dual94.json", {
  bank,
  rank,
  basic: data.basic,
  modes: data.comparison,
  weights: JSON.parse(fs.readFileSync(root + "weights.json")),
});
console.log(report, bank.length, pairs.size, data.all);
