import fs from "node:fs";
import { generate, defaults, expose } from "./src/generator.ts";
import { logical } from "./src/logic.ts";
import { catalog } from "./src/adaptive.ts";
import { solve } from "./src/solver.ts";
import { features } from "./src/structural.ts";
import { dirs, norm } from "./src/geometry.ts";
fs.mkdirSync("results/v5", { recursive: true });
const data = [],
  slow = [],
  materials = {};
const set = JSON.parse(fs.readFileSync("public/set.json"));
for (const [i, p] of set.entries()) {
  for (const level of [1, 2, 3, 5, 7]) {
    if (materials[level]) continue;
    const skip = [2, 3, 4, 5, 6].filter((l) => l !== level);
    const l = logical(p, { level, skip });
    const step = l.steps.find(
      (s) => s.level === level && (level !== 7 || !s.reason.includes("[]")),
    );
    if (step)
      materials[level] = {
        number: i + 1,
        step: step.step,
        reason: step.reason,
      };
  }
}
console.log(materials);
const big = [9, 10].map((n) =>
  norm(
    [...catalog[100], ...Array(n - 8)].reduce(
      (a, q) =>
        q !== undefined
          ? [...a, q]
          : [
              ...a,
              a
                .flatMap((z) => dirs.map((d) => z + d))
                .find((z) => !a.includes(z)),
            ],
      [],
    ),
  ),
);
for (const [i, shape] of [
  ...[1, 2, 3, 5, 9, 31, 48, 198].map((id) => catalog[id - 1]),
  ...big,
].entries()) {
  for (let seed = 50; seed < 62; seed++)
    for (const r of [false, true])
      for (const f of [false, true]) {
        const c = {
          ...defaults,
          shape,
          seed,
          mode: "RECTANGLE",
          count: 6,
          attempts: 1,
          unique: false,
          r,
          f,
        };
        const { problem: p, reason } = generate(c, undefined, true);
        const row = { i, shape, seed, r, f, reason };
        if (p?.unique) {
          const f = features(p);
          const runs = [1, 2, 3].map((level) => logical(p, { level }).status);
          Object.assign(row, {
            runs,
            conflict: f.conflict,
            peak: Math.max(...f.counts),
          });
        }
        data.push(row);
      }
}
function summary(b) {
  const u = b.filter((a) => a.runs);
  return {
    n: b.length,
    unique: u.length,
    stalled: [0, 1, 2].map(
      (k) => u.filter((a) => a.runs[k] === "STALLED").length,
    ),
    peak: Math.max(...u.map((a) => a.peak)),
  };
}
for (let i = 0; i < 4; i++)
  console.log(
    i,
    summary(data.filter((a) => a.i < 8 && Number(a.r) * 2 + Number(a.f) === i)),
  );
for (let i = 8; i < 10; i++)
  console.log(i, summary(data.filter((a) => a.i === i)));
fs.writeFileSync(
  "results/v5/research.json",
  JSON.stringify({ materials, data }),
);
for (const p of fs
  .readFileSync("results/v4/review.jsonl", "utf8")
  .trim()
  .split("\n")
  .map(JSON.parse)
  .filter((a) => a.extended && !a.extended.min)) {
  const exact = solve(p, { ms: 3000, nodes: 1e6 });
  const l = logical(p, { level: 2, ms: 6000, nodes: 1e6 });
  slow.push({
    id: p.id,
    seed: p.seed,
    count: p.count,
    cells: p.cells.length,
    candidates: l.rows.length,
    peak: Math.max(...exact.counts),
    exact: exact.status,
    steps: l.steps.length,
    nodes: l.nodes,
    uses: l.uses,
    ms: l.ms,
    status: l.status,
    rss: process.memoryUsage.rss(),
  });
  fs.writeFileSync("results/v5/slow.json", JSON.stringify(slow, null, 2));
}
console.log(
  slow.map((a) => [a.id, a.candidates, a.nodes, a.steps, a.status, a.ms]),
);
