import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
} from "node:fs";
import { defaults, modes, allModes } from "./src/generator.ts";
import { enumerate, variants, x, y } from "./src/geometry.ts";
import { trial } from "./src/stats.ts";
import { levels, policy } from "./src/quality.ts";
import { logicDefaults } from "./src/logic.ts";
const lib = enumerate(),
  shapes = lib.slice(3).flat(),
  base = shapes.indexOf(defaults.shape);
const dir = "results";
mkdirSync(dir, { recursive: true });
const settings = {
  version: "0.2.0",
  defaults,
  policy,
  logicDefaults,
  stages: [
    [1, 20],
    [101, 50],
    [1, 1000],
  ],
  modes: allModes,
  unique: false,
  attempts: 1,
};
const path = dir + "/progress.ndjson";
const completed = new Map();
if (existsSync(path)) {
  const [head, ...data] = readFileSync(path, "utf8").trim().split("\n");
  if (head !== JSON.stringify(settings)) throw Error("設定不一致");
  for (const line of data) {
    const a = JSON.parse(line);
    completed.set(a.key, a);
  }
} else appendFileSync(path, JSON.stringify(settings) + "\n");
const saved = new Set();
function run(stage, i, mode) {
  const key = [stage, i, mode].join("-");
  if (completed.has(key)) return completed.get(key);
  const [from, n] = settings.stages[stage - 1],
    shape = shapes[i],
    rows = [];
  for (let seed = from; seed < from + n; seed++) {
    const c = { ...defaults, shape, mode, seed, unique: false, attempts: 1 };
    let example;
    const a = trial(c, (problem, logic) => {
      example = { problem, logic };
    });
    if (a.status === "UNIQUE" && !saved.has(a.grade)) {
      const file = dir + "/" + a.grade + ".json";
      if (!existsSync(file)) writeFileSync(file, JSON.stringify(example));
      saved.add(a.grade);
    }
    rows.push(a);
  }
  const ok = rows.filter((a) => a.ok),
    u = ok.filter((a) => a.status === "UNIQUE"),
    unique = new Set(u.map((a) => a.hash)).size;
  const solved = ok.filter((a) => a.logical.startsWith("SOLVED")).length;
  const mean = (k, list = ok) =>
    +(list.reduce((s, a) => s + a[k], 0) / (list.length || 1)).toFixed(5);
  const scores = ok.map((a) => a.score).sort((a, b) => a - b);
  const grades = Object.fromEntries(
    levels.map((k) => [k, ok.filter((a) => a.grade === k).length]),
  );
  const density = mean("density"),
    quality = mean("score");
  const rank = +(
    (40 * unique) / n +
    (20 * solved) / n +
    15 * density +
    quality * 0.15 +
    (10 * (grades.NORMAL + grades.HARD + grades.EXPERT)) / n
  ).toFixed(3);
  const a = {
    key,
    stage,
    id: i + 1,
    size: shape.length,
    mode,
    from,
    n,
    success: ok.length,
    unique: u.length,
    distinct: unique,
    duplicates: ok.length - new Set(ok.map((a) => a.hash)).size,
    accepted: new Set(u.filter((a) => a.eligible).map((a) => a.hash)).size,
    solved,
    density,
    quality,
    p10: scores[Math.floor(0.1 * scores.length)] ?? 0,
    p90: scores[Math.floor(0.9 * scores.length)] ?? 0,
    ...grades,
    ...Object.fromEntries(
      ["L1", "L2", "L3", "L4"].map((k) => [k, ok.filter((a) => a[k]).length]),
    ),
    timeout: rows.filter((a) => a.status === "TIMEOUT").length,
    logicTimeout: ok.filter((a) => a.logical === "TIMEOUT").length,
    limited: ok.filter((a) => a.logical === "NODE_LIMIT").length,
    gen: mean("gen", rows),
    solve: mean("solve", rows),
    logic: mean("logicMs"),
    parent: mean("parentMs"),
    delta: mean("delta"),
    improved: ok.filter((a) => a.delta > 0).length,
    rank,
    patterns: variants(shape).length,
    mirror: variants(shape).length === variants(shape, true, false).length,
  };
  appendFileSync(path, JSON.stringify(a) + "\n");
  completed.set(key, a);
  if (completed.size % 100 === 0)
    console.log(completed.size, new Date().toISOString());
  return a;
}
const best = shapes
  .map(
    (s, i) => modes.map((m) => run(1, i, m)).sort((a, b) => b.rank - a.rank)[0],
  )
  .sort((a, b) => b.rank - a.rank);
for (let size = 3; size <= 8; size++)
  for (const a of best.filter((a) => a.size === size).slice(0, 3))
    for (const m of modes) run(2, a.id - 1, m);
for (const m of allModes) run(3, base, m);
const data = [...completed.values()];
writeFileSync(dir + "/screen.json", JSON.stringify({ settings, data }));
writeFileSync(
  dir + "/screen.csv",
  [
    Object.keys(data[0]).join(","),
    ...data.map((a) => Object.values(a).join(",")),
  ].join("\n") + "\n",
);
console.log("complete", data.length);
