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
const out = [],
  sets = new Map();
for (const { value } of groups)
  for (const { id, count, mode, seed, unique, grade, v1 } of value) {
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
    }).problem;
    if (!p) continue;
    const k = id + "-" + count,
      prior = sets.get(k) ?? [];
    const exact = prior.some((t) => t.hash === p.hash);
    let similar = false;
    if (!exact) {
      const forms = variants(p.cells);
      similar = prior.some((t) =>
        forms.some((a) => {
          let n = 0;
          for (const cell of a) if (t.cells.has(cell)) n++;
          return n / (2 * a.length - n) >= 0.8;
        }),
      );
      prior.push({ hash: p.hash, cells: new Set(p.cells) });
      sets.set(k, prior);
    }
    let fresh = "-",
      status = "-",
      L8 = "-";
    if (p.unique && (grade !== v1 || grade === "UNRATED")) {
      const l = logical(expose(p), { level: 4, ms: 500 });
      fresh = difficulty(l);
      status = l.status;
      if (grade === "UNRATED")
        L8 = logical(expose(p), { level: 8, depth: 3, ms: 500 }).status;
    }
    out.push({
      id,
      count,
      mode,
      seed,
      exact,
      similar,
      grade,
      v1,
      fresh,
      status,
      L8,
    });
  }
writeFileSync(
  root + "review.csv",
  [
    Object.keys(out[0]).join(","),
    ...out.map((a) => Object.values(a).join(",")),
  ].join("\n") + "\n",
);
console.log(
  out.length,
  out.filter((a) => a.exact).length,
  out.filter((a) => a.similar).length,
);
console.log(
  Object.entries(
    Object.groupBy(out, (a) => [a.grade, a.fresh, a.status, a.L8].join(" ")),
  ).map(([k, v]) => [k, v.length]),
);
