import {
  readFileSync,
  writeFileSync,
  appendFileSync,
  mkdirSync,
  existsSync,
} from "node:fs";
import assert from "node:assert/strict";
import {
  catalog,
  target,
  targetDefaults,
  tuned,
  evolution,
  evoDefaults,
} from "./src/adaptive.ts";
import { profile, assess } from "./src/difficulty.ts";
import { difficulty, levels } from "./src/quality.ts";
import {
  generate,
  defaults,
  hybrid,
  random,
  modes,
  expose,
} from "./src/generator.ts";
import { key } from "./src/geometry.ts";
import { logical } from "./src/logic.ts";
const dir = "results/v3/";
mkdirSync(dir, { recursive: true });
const prior = JSON.parse(readFileSync("results/screen.json")).data.filter(
  (a) => a.stage === 1,
);
const keys = {
  48: "0,1,2,3,1025,1026",
  9: "0,1,1024,2048,2049",
  31: "0,1,1025,1026,1027,2049",
  68: "0,1,1024,1025,2048,3072,3073",
  198: "0,1,1024,1025,2048,2049,2050,3073",
  378: "0,1,2,1024,1025,1026,2048,2050",
  377: "0,1,2,1024,1025,1026,1027,2048",
  1: "0,1,1024",
};
const ids = Object.keys(keys).map(Number),
  counts = [2, 4, 6, 8, 10, 15, 20, 30, 40];
for (const id of ids) assert.equal(key(catalog[id - 1]), keys[id]);
const setup = {
  protocol: 1,
  version: "0.3.0",
  keys,
  counts,
  base: defaults,
  tuned,
  train: 10000,
  validation: 30000,
  adaptiveTrain: 50000,
  adaptiveTest: 90000,
  b: 3000,
  e: 160000,
};
const file = dir + "extended.ndjson";
if (!existsSync(file)) writeFileSync(file, JSON.stringify(setup) + "\n");
const [header, ...lines] = readFileSync(file, "utf8").trim().split("\n");
assert.equal(header, JSON.stringify(setup));
const cache = new Map(
  lines.map((line) => {
    const { name, value } = JSON.parse(line);
    return [name, value];
  }),
);
function group(name, fn) {
  if (!cache.has(name)) {
    const value = fn();
    appendFileSync(file, JSON.stringify({ name, value }) + "\n");
    cache.set(name, value);
  }
  return cache.get(name);
}
const mean = (a) =>
  a.length ? +(a.reduce((s, v) => s + v, 0) / a.length).toFixed(4) : null;
function csv(name, rows) {
  const fields = [...new Set(rows.flatMap(Object.keys))];
  const escape = (v) =>
    '"' +
    String(typeof v === "object" ? JSON.stringify(v) : (v ?? "")).replaceAll(
      '"',
      '""',
    ) +
    '"';
  writeFileSync(
    dir + name + ".csv",
    [
      fields.join(","),
      ...rows.map((a) => fields.map((k) => escape(a[k])).join(",")),
    ].join("\n") + "\n",
  );
}
function stats(rows) {
  const u = rows.filter((a) => a.unique),
    d = Object.fromEntries(
      levels.map((k) => [k, u.filter((a) => a.grade === k).length]),
    );
  return {
    n: rows.length,
    unique: u.length,
    ...d,
    gen: mean(rows.map((a) => a.gen)),
    exact: mean(rows.map((a) => a.exact)),
    logic: mean(u.map((a) => a.logic)),
    maxRSS: Math.max(...rows.map((a) => a.rss)),
  };
}
const D = [];
for (const goal of levels.slice(0, 5))
  for (const adaptive of [false, true]) {
    const rec = group("D8-" + goal + adaptive, () => {
      const go = (seed, training, seen) =>
        target(
          {
            ...targetDefaults,
            max: 8,
            target: goal,
            adaptive,
            few: goal === "BEGINNER" ? 2 : 6,
            many: goal === "BEGINNER" ? 4 : 8,
            config: {
              ...defaults,
              seed,
              attempts: 10,
              budget: 2000,
              hybrid: tuned,
            },
          },
          prior,
          training,
          seen,
        );
      const training = {},
        seen = new Set();
      if (adaptive)
        for (let i = 0; i < 4; i++)
          go(setup.adaptiveTrain + 20 * i, training, new Set());
      const rows = Array.from({ length: 8 }, (_, i) => {
        const seed = 120000 + i * 20;
        const a = go(seed, structuredClone(training), seen);
        if (a.status === "ERROR") throw Error(a.error);
        return {
          goal,
          adaptive,
          seed,
          status: a.status,
          actual: a.actual,
          n: a.attempts,
          ms: a.ms,
        };
      });
      const times = rows.map((a) => a.ms).sort((a, b) => a - b);
      const hits = rows.filter((a) => a.status === "TARGET_MATCH").length;
      return {
        goal,
        adaptive,
        hits,
        miss: 1 - hits / rows.length,
        perHit: hits ? rows.reduce((s, r) => s + r.n, 0) / hits : null,
        ms: mean(times),
        p95: times[Math.ceil(0.95 * times.length) - 1],
        max: times.at(-1),
        rows,
        training,
      };
    });
    D.push(rec);
  }
csv(
  "D8",
  D.flatMap((a) => a.rows),
);

writeFileSync(
  dir + "extended.json",
  JSON.stringify({ setup, max: 8, start: 120000, D }, null, 2),
);
console.log(JSON.stringify(D.map(({ training, rows, ...rest }) => rest)));
