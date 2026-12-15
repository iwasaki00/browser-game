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
const file = dir + "checkpoints.ndjson";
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
const A = ["BEGINNER", "EASY", "NORMAL"].map((name) => {
  const { problem: p, logic } = JSON.parse(
    readFileSync("results/" + name + ".json"),
  );
  const { logic: sol, ...info } = profile(p);
  return { name, v1: difficulty(logic), ...info };
});
const B = [];
for (const id of ids)
  for (const count of counts)
    for (const mode of [...modes, "HYBRID"]) {
      const rows = group("B-" + [id, count, mode].join("-"), () =>
        Array.from({ length: count >= 20 ? 1 : 3 }, (_, i) => {
          const seed = setup.b + i;
          const {
            problem: p,
            reason,
            elapsed,
            searchMs,
          } = generate({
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
          });
          const t = performance.now(),
            a = p?.unique ? profile(p, 4, true, t + 750) : null;
          const grade = a?.grade ?? "UNRATED";
          if (a && grade !== "UNRATED" && !existsSync(dir + grade + ".json"))
            writeFileSync(
              dir + grade + ".json",
              JSON.stringify({ public: expose(p), problem: p, analysis: a }),
            );
          return {
            id,
            count,
            mode,
            seed,
            status: reason,
            unique: !!p?.unique,
            forced: p?.result.forced / count,
            grade,
            v1: a?.v1,
            min: a?.min,
            reverse: a?.orderMin,
            orderChange: a?.tests.some((t) => t.steps !== t.reverseSteps),
            gen: elapsed - searchMs,
            exact: searchMs,
            logic: performance.now() - t,
            rss: process.memoryUsage.rss() / 1048576,
          };
        }),
      );
      B.push(...rows);
    }
csv("B", B);
const byCount = counts.map((count) => ({
  count,
  ...stats(B.filter((a) => a.count === count)),
}));
const C = [0, 0.05, 0.1, 0.2, 0.4, 1].map((cap) => {
  const filtered = B.filter((a) => a.forced <= cap);
  return {
    cap,
    ...stats(filtered),
    levels: [1, 2, 3, 4].map((l) => filtered.filter((a) => a.min === l).length),
  };
});
const rng = random(777);
const settings = [
  hybrid,
  tuned,
  ...[4, 12].flatMap((noise) =>
    [2, 7].map((density) => ({ ...tuned, noise, density })),
  ),
  ...Array.from({ length: 3 }, () => ({
    ...hybrid,
    noise: 5 + 10 * rng(),
    perimeter: rng(),
    contact: rng(),
    forced: rng(),
    conflict: rng() * 0.25,
    diversity: rng(),
    aspect: rng() * 2,
    tips: rng(),
    holes: rng(),
    density: rng() * 6,
  })),
];
function tune(weights, goal, validation) {
  const t = performance.now(),
    seen = new Set();
  let quality = 0,
    matches = 0,
    unique = 0,
    distinct = 0,
    density = 0;
  const start = validation ? setup.validation : setup.train;
  const list = validation ? [48, 31, 378] : [48, 9, 68];
  const n = list.length * 4;
  for (const id of list)
    for (let i = 0; i < 4; i++) {
      const p = generate({
        ...defaults,
        shape: catalog[id - 1],
        mode: "HYBRID",
        hybrid: weights,
        count: goal === "BEGINNER" ? 4 : 8,
        seed: start + i,
        attempts: 1,
        unique: false,
      }).problem;
      if (!p?.unique) continue;
      unique++;
      if (seen.has(p.hash)) continue;
      seen.add(p.hash);
      distinct++;
      const a = assess(p, goal === "VISUAL" ? "EASY" : goal, 4);
      quality += a.score / 100;
      density += p.quality.density;
      if (a.grade === goal) matches++;
    }
  const ms = performance.now() - t;
  return {
    goal,
    weights,
    validation,
    start,
    list,
    n,
    unique,
    distinct,
    matches,
    quality,
    density,
    ms,
    objective:
      (unique +
        2 * distinct +
        quality +
        (goal === "VISUAL" ? 3 * density : 3 * matches) -
        ms / 1000) /
      n,
  };
}
const H = ["BEGINNER", "NORMAL", "HARD", "VISUAL"].map((goal) =>
  group("H-" + goal, () => {
    const train = settings.map((w) => tune(w, goal, false));
    const best = () =>
      train.slice().sort((a, b) => b.objective - a.objective)[0].weights;
    const w = best();
    for (const scale of [0.8, 1.2])
      train.push(
        tune(
          { ...w, noise: w.noise * scale, density: w.density / scale },
          goal,
          false,
        ),
      );
    return {
      goal,
      train,
      validation: [tune(hybrid, goal, true), tune(best(), goal, true)],
    };
  }),
);
csv(
  "hybrid",
  H.flatMap((a) => [...a.train, ...a.validation]),
);
const D = [];
for (const goal of levels.slice(0, 5))
  for (const adaptive of [false, true]) {
    const rec = group("D-" + goal + adaptive, () => {
      const go = (seed, training, seen) =>
        target(
          {
            ...targetDefaults,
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
        const seed = setup.adaptiveTest + i * 20;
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
  "D",
  D.flatMap((a) => a.rows),
);
const E = group("E", () => {
  const cfg = {
    ...evoDefaults,
    config: { ...defaults, seed: setup.e, budget: 60000 },
    parents: 4,
    children: 8,
    generations: 6,
  };
  const a = evolution({ ...cfg, evolve: false }),
    b = evolution(cfg, a.roots);
  assert.deepEqual(
    a.roots.map((p) => p.id),
    b.roots.map((p) => p.id),
  );
  return [a, b].map((r, i) => ({
    evolve: !!i,
    ms: r.ms,
    history: r.history,
    events: r.events,
    grade: r.best.grade,
    best: r.best.score,
    n: r.events.length,
    unique: r.history.reduce((s, g) => s + g.unique, 0),
    hits: r.events.filter((e) => e.to === cfg.target).length,
    diversity: r.history.at(-1).diversity,
    mean: mean(r.events.filter((e) => e.score != null).map((e) => e.score)),
  }));
});
csv(
  "E",
  E.flatMap((a) => a.events.map((e) => ({ ...e, evolve: a.evolve }))),
);
const order = B.filter((a) => a.unique);
const comparison = {
  n: order.length,
  changed: order.filter((a) => a.v1 !== a.grade).length,
  minimumChange: order.filter((a) => a.min !== a.reverse).length,
  pathChange: order.filter((a) => a.orderChange).length,
};
const data = { setup, A, byCount, comparison, C, H, D, E };
writeFileSync(dir + "study.json", JSON.stringify(data, null, 2));
csv("C", C);
console.log(
  JSON.stringify({
    A: A.map((a) => [a.name, a.grade, a.min]),
    byCount,
    comparison,
    C,
    H: H.map((a) =>
      a.validation.map(({ goal, unique, matches, distinct }) => [
        goal,
        unique,
        matches,
        distinct,
      ]),
    ),
    D: D.map(({ training, rows, ...r }) => r),
    E: E.map(({ history, events, ...r }) => r),
  }),
);
