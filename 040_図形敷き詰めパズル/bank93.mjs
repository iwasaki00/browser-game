import fs from "node:fs";
import { metrics } from "./src/geometry.ts";
import { logical } from "./src/logic.ts";
import { canonical } from "./src/quality.ts";
import assert from "node:assert/strict";
const dir = "results/v093/";
const study = fs
  .readFileSync("results/v4/study.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
const hist = [
  ...new Map(
    study
      .filter((a) => a.status === "UNIQUE" && a.child?.cells && a.key)
      .map((a) => [a.key, a]),
  ).values(),
];
const records = hist.map((a) => {
  const { child: p } = a,
    m = metrics(p.cells);
  const l = logical(p, { level: 3, ms: 300 });
  return {
    key: a.key,
    id: a.id,
    size: p.shape.length,
    grade: a.grade,
    count: a.count,
    total: p.cells.length,
    w: m.w,
    h: m.h,
    density: m.density,
    holes: m.holes,
    forced: a.forced,
    score: a.score,
    uses: l.uses,
    min: l.status.startsWith("SOLVED") ? l.max : null,
    status: l.status,
  };
});
fs.writeFileSync(dir + "historical.json", JSON.stringify(records));
const current = JSON.parse(fs.readFileSync(dir + "bank.json"));
const summary = (rows) =>
  Object.entries(Object.groupBy(rows, (r) => r.size)).map(([size, list]) => {
    const counts = (k) =>
      Object.fromEntries(
        Object.entries(Object.groupBy(list, (r) => r[k])).map(([v, g]) => [
          v,
          g.length,
        ]),
      );
    return {
      size: Number(size),
      n: list.length,
      grade: counts("grade"),
      level: counts("min"),
      ...Object.fromEntries(
        ["count", "total", "w", "h", "density", "holes", "forced", "score"].map(
          (k) => {
            let vals = list.map((r) => r[k]).filter(Number.isFinite);
            return [
              k,
              {
                n: vals.length,
                min: Math.min(...vals),
                max: Math.max(...vals),
                avg: vals.reduce((a, b) => a + b, 0) / vals.length,
              },
            ];
          },
        ),
      ),
    };
  });
let historyKeys = new Set(study.map((a) => a.key));
for (const a of JSON.parse(fs.readFileSync("public/mini.json")))
  assert(!historyKeys.has(canonical(a)));
const result = {
  old: summary(current.slice(0, 130)),
  mini: summary(current.slice(130)),
  combined: summary(current),
  historical: summary(records),
};
fs.writeFileSync(dir + "distribution.json", JSON.stringify(result, null, 2));
console.log(
  records.length,
  result.historical.map((r) => [r.size, r.n]),
  records.filter((r) => r.status === "TIMEOUT").length,
);
