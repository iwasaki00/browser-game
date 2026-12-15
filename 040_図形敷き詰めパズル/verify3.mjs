import assert from "node:assert/strict";
import { enumerate, variants, flip, rotate, norm, S } from "./src/geometry.ts";
import { generate, defaults, expose, mutations } from "./src/generator.ts";
import {
  canonical,
  evaluate,
  analyse,
  difficulty,
  policy,
} from "./src/quality.ts";
import { logical, replay } from "./src/logic.ts";
import { solve, verify } from "./src/solver.ts";
const lib = enumerate();
function reference(p) {
  const rows = new Map();
  for (const a of variants(p.shape, p.r, p.f))
    for (const i of a)
      for (const j of p.cells) {
        const b = a.map((k) => k - i + j);
        if (b.every((k) => p.cells.includes(k))) rows.set(String(b), b);
      }
  const answers = [];
  function visit(left, path) {
    if (!left.length) {
      answers.push(path);
      return;
    }
    for (const b of rows.values())
      if (b.includes(left[0]) && b.every((k) => left.includes(k)))
        visit(
          left.filter((k) => !b.includes(k)),
          [...path, String(b)],
        );
  }
  visit(p.cells, []);
  return answers;
}

import { grade2, profile } from "./src/difficulty.ts";
import {
  target,
  targetDefaults,
  evolution,
  evoDefaults,
  catalog,
} from "./src/adaptive.ts";
import { relations } from "./src/advanced.ts";
import { session, tick, normal } from "./src/metrics.ts";
import { readFileSync } from "node:fs";
const use = Array(8).fill(0);
let cases = 0,
  deep = 0;
for (let seed = 1; seed <= 30; seed++)
  for (const shape of [...lib[3], ...lib[4]]) {
    const p = generate({
      ...defaults,
      shape,
      seed,
      count: 5,
      unique: false,
    }).problem;
    const pub = expose(p),
      answers = reference(pub);
    const same = (a, b, answer) =>
      answer.some((row) => {
        const r = row.split(",").map(Number);
        return r.includes(a) && r.includes(b);
      });
    assert(answers.length);
    for (const opts of [
      { level: 8 },
      { level: 6, skip: [2, 3, 4, 5] },
      { level: 7, skip: [2, 3, 4, 5, 6] },
      { level: 8, depth: 3, steps: 4, skip: [2, 3, 4, 5, 6, 7] },
    ]) {
      const l = logical(pub, { ...opts, ms: 150, nodes: 5000 });
      assert(!["ERROR", "CONTRADICTION"].includes(l.status));
      assert(l.depth <= 3);
      deep = Math.max(deep, l.depth);
      for (const t of l.steps) {
        use[t.level - 1]++;
        for (const a of answers) {
          if (t.level === 1) assert(a.includes(String(t.placed)));
          for (const i of t.removed) assert(!a.includes(String(l.rows[i])));
        }
      }
      for (const state of [replay(l, 0), l.state]) {
        const r = relations(state, l.rows);
        for (const a of answers) {
          for (const [u, v] of r.same) assert(same(u, v, a));
          for (const [u, v] of r.apart) assert(!same(u, v, a));
        }
      }
    }
    cases++;
  }
console.log({ cases, use, deep });
assert(use.slice(4).every(Boolean));
assert.equal(grade2(1, 40, 0), "EASY");
assert.equal(grade2(1, 4, 0), "BEGINNER");
assert.equal(grade2(0, 40, 3), "UNRATED");
assert.equal(grade2(8, 8, 2), "EXPERT");
const p = generate(defaults).problem;
assert.equal(profile(p).grade, profile(p).grade);
assert.equal(profile(p).min, profile(p).orderMin);
const large = generate({
  ...defaults,
  count: 40,
  mode: "RANDOM",
  width: 160,
  height: 160,
  unique: false,
}).problem;
assert.equal(large.total, 240);
assert(verify(large, large.parts));
const config = { ...defaults, attempts: 3, budget: 5000 };
const req = { ...targetDefaults, config, id: 48, target: "EXPERT" };
assert.notEqual(target(req).status, "TARGET_MATCH");
assert.equal(target({ ...req, id: 532 }).status, "NO_MATCH");
assert.equal(
  target({ ...req, config: { ...config, budget: 0 } }).status,
  "TIMEOUT",
);
assert.equal(target(req, [], {}, new Set(), () => true).status, "CANCELLED");
assert.deepEqual(target(req).log, target(req).log);
const original = JSON.stringify(p);
const r = evolution(
  { ...evoDefaults, config, parents: 2, generations: 2, children: 4 },
  [p],
);
assert.equal(JSON.stringify(p), original);
assert(verify(r.best.p, r.best.p.parts) && r.best.p.unique);
assert.equal(
  canonical(p),
  canonical({ ...p, config: { ...p.config, mode: "HYBRID" } }),
);
const s = session(p, "EASY", false, 0);
tick(s, true, 20);
tick(s, false, 100);
tick(s, false, 120);
assert.equal(s.active, 40);
assert.equal(s.paused, 80);
assert(normal(s));
s.answer = true;
assert(!normal(s));
assert(!normal(session(p, "EASY", true)));
const a = JSON.parse(readFileSync("results/v3/study.json"));
assert(
  a.setup.train + 4 < a.setup.validation &&
    a.setup.adaptiveTrain + 100 < a.setup.adaptiveTest,
);
console.log("v3 verified");
