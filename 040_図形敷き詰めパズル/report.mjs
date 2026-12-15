import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { enumerate, x, y, S } from "./src/geometry.ts";
import { levels } from "./src/quality.ts";
import assert from "node:assert/strict";
const { data, settings } = JSON.parse(
  readFileSync("results/screen.json", "utf8"),
);
const corpus = enumerate().slice(3).flat();
function preview(id) {
  const a = corpus[id - 1];
  return Array.from({ length: Math.max(...a.map(y)) + 1 }, (_, j) =>
    Array.from({ length: Math.max(...a.map(x)) + 1 }, (_, i) =>
      a.includes(i + j * S) ? "X" : ".",
    ).join(""),
  ).join("/");
}
const stage = (k) => data.filter((a) => a.stage === k);
const sum = (s, k) => s.reduce((n, a) => n + a[k], 0);
const pct = (a, n) => +((100 * a) / n).toFixed(2);
assert.equal(stage(1).length, 2124);
assert.equal(stage(2).length, 68);
assert.equal(stage(3).length, 6);
assert.equal(new Set(data.map((a) => a.key)).size, data.length);
for (const a of data) {
  assert.equal(
    sum(
      levels.map((k) => ({ v: a[k] })),
      "v",
    ),
    a.success,
  );
  assert(
    a.accepted <= a.distinct &&
      a.distinct <= a.unique &&
      a.unique <= a.success &&
      a.success <= a.n,
  );
  assert(a.solved <= a.unique);
}
const rows = stage(1).map((a) => ({
  ...a,
  preview: preview(a.id),
  uniquePct: pct(a.unique, a.n),
  distinctPct: pct(a.distinct, a.n),
  logicPct: pct(a.solved, a.n),
  duplicatePct: pct(a.duplicates, a.success),
  successPct: pct(a.success, a.n),
}));
const sorted = rows.sort((a, b) => b.rank - a.rank || a.id - b.id);
const best = sorted.filter(
  (a, i) => sorted.findIndex((b) => a.id === b.id) === i,
);
const follow = stage(2).sort((a, b) => b.rank - a.rank);
const detail = follow.filter(
  (a, i) => follow.findIndex((b) => a.id === b.id) === i,
);
function csv(name, arr) {
  writeFileSync(
    "results/" + name + ".csv",
    [
      Object.keys(arr[0]).join(","),
      ...arr.map((a) => Object.values(a).join(",")),
    ].join("\n") + "\n",
  );
}
const ranking = best.map((a, i) => ({
  position: i + 1,
  sizeRank: best.slice(0, i).filter((b) => b.size === a.size).length + 1,
  ...a,
}));
csv("ranking", ranking);
writeFileSync("results/ranking.json", JSON.stringify(ranking));
const totals = [1, 2, 3].map((k) =>
  Object.fromEntries(
    [
      "n",
      "success",
      "unique",
      "distinct",
      "accepted",
      "duplicates",
      "solved",
      "L1",
      "L2",
      "L3",
      "L4",
      "timeout",
      "logicTimeout",
      "limited",
      ...levels,
    ].map((m) => [m, sum(stage(k), m)]),
  ),
);
console.log(
  JSON.stringify({
    totals,
    top: best.slice(0, 20).map((a) => [a.id, a.mode, a.rank]),
    second: detail.map((a) => [a.id, a.size, a.mode, a.rank, a.distinct]),
    modes: stage(3),
  }),
);
const examples = [];
for (const grade of levels) {
  const path = "results/" + grade + ".json";
  if (!existsSync(path)) continue;
  const { problem: p, logic: l } = JSON.parse(readFileSync(path));
  examples.push({
    grade,
    seed: p.config.seed,
    mode: p.config.mode,
    count: p.parts.length,
    shape: p.shape,
    board: p.cells,
    answer: p.parts,
    steps: l.steps.map((a) => a.reason),
  });
}
writeFileSync("results/examples.json", JSON.stringify(examples));
console.log(examples.map((a) => [a.grade, a.mode, a.count, a.seed]));
