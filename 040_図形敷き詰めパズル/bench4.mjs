import { readFileSync, writeFileSync } from "node:fs";
import { catalog, tuned } from "./src/adaptive.ts";
import { generate, defaults, expose } from "./src/generator.ts";
import { logical } from "./src/logic.ts";
import { difficulty } from "./src/quality.ts";
import { variants } from "./src/geometry.ts";
const root = "results/v3/";
const groups = readFileSync(root + "checkpoints.ndjson", "utf8")
  .trim()
  .split("\n")
  .slice(1)
  .map(JSON.parse)
  .filter((a) => a.name.startsWith("B-"));

import { logical as old } from "./legacy/logic.ts";
import { solve } from "./src/solver.ts";
import { grade2 } from "./src/difficulty.ts";
import { mkdirSync, appendFileSync } from "node:fs";
mkdirSync("results/v4", { recursive: true });
const path = "results/v4/review.jsonl";
writeFileSync(path, "");
let index = 0;
for (const a of groups
  .flatMap((g) => g.value)
  .filter((a) => a.unique && a.grade === "UNRATED")) {
  const { id, count, mode, seed } = a;
  const p = generate({
    ...defaults,
    shape: catalog[id - 1],
    count,
    mode,
    seed,
    hybrid: tuned,
    width: 160,
    height: 160,
    unique: false,
    attempts: 1,
    budget: 5000,
    limit: { ms: 3000, nodes: 1e6 },
  }).problem;
  if (!p?.unique) throw Error(JSON.stringify(a));
  const pub = expose(p);
  function run(fn, ms = 350, nodes = 100000) {
    const exact = solve(pub, defaults.limit);
    let runs = [];
    for (let level = 1; level <= 8; level++) {
      const l = fn(pub, { level, depth: 3, ms, nodes });
      runs.push({
        level,
        status: l.status,
        uses: l.uses,
        steps: l.steps.length,
        nodes: l.nodes,
        ms: l.ms,
        heap: process.memoryUsage().heapUsed,
        rss: process.memoryUsage.rss(),
        depth: Math.max(0, ...l.steps.map((s) => s.depth)),
      });
      if (l.status.startsWith("SOLVED")) break;
      if (["TIMEOUT", "NODE_LIMIT"].includes(l.status)) break;
    }
    const last = runs.at(-1),
      min = last.status.startsWith("SOLVED") ? last.level : 0;
    return {
      exact: exact.status,
      exactMs: exact.ms,
      runs,
      min,
      status: last.status,
      grade: grade2(min, count, last.depth),
    };
  }
  let before, after;
  if (index++ % 2) {
    before = run(old);
    after = run(logical);
  } else {
    after = run(logical);
    before = run(old);
  }
  appendFileSync(
    path,
    JSON.stringify({
      id,
      count,
      mode,
      seed,
      problem: p.id,
      ...pub,
      before,
      after,
      extended: after.min ? undefined : run(logical, 3000, 1e6),
    }) + "\n",
  );
}
console.log(index);
