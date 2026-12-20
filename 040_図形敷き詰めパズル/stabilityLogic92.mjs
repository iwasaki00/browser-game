import fs from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { generate, defaults, expose } from "./src/generator.ts";
import { enumerate, variants } from "./src/geometry.ts";
import { analyse } from "./src/quality.ts";
import { logical, logicDefaults } from "./src/logic.ts";
const root = "results/v092/stability/";
const hash = (x) =>
  createHash("sha256").update(JSON.stringify(x)).digest("hex");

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

const target = [
  0, 1, 2, 3, 4, 5, 6, 1024, 1025, 1026, 1027, 1028, 1029, 1030, 2048, 2049,
  2050, 2051, 2052, 2053, 2054, 3076, 3077, 3078,
];
const lib = enumerate(),
  matches = [];
for (let seed = 1; seed <= 100; seed++)
  for (const shape of [...lib[3], ...lib[4]]) {
    const a = generate({
      ...defaults,
      seed,
      shape,
      count: 6,
      unique: false,
    }).problem;
    if (String(a.cells) === String(target)) {
      const l = analyse(a);
      if (
        l.rows.length === 79 &&
        l.steps[27]?.id === 63 &&
        l.steps[52]?.id === 72
      )
        matches.push({ ...a, seed });
    }
  }
assert.deepEqual(
  matches.map((a) => a.seed),
  [4, 56, 79],
);
const p = expose(matches[0]),
  answers = reference(p),
  ref = logical(p, { ms: 5000 });
const details = {
  node: process.version,
  defaults: logicDefaults,
  cache: process.env.NODE_COMPILE_CACHE ?? null,
  p,
  answers,
  reference: ref.steps,
  seeds: matches.map((a) => a.seed),
  runs: [],
  limits: [],
};
function check(l) {
  for (const step of l.steps)
    for (const ans of answers) {
      if (step.placed.length) assert(ans.includes(String(step.placed)));
      for (const id of step.removed) assert(!ans.includes(String(l.rows[id])));
    }
  const prefix = hash(l.steps) === hash(ref.steps.slice(0, l.steps.length));
  return {
    status: l.status,
    n: l.steps.length,
    ms: l.ms,
    nodes: l.nodes,
    prefix,
    digest: hash(l.steps),
  };
}
assert(answers.length > 0);
for (let round = 1; round <= 30; round++)
  for (const a of round % 2 ? matches : [...matches].reverse()) {
    const pub = expose(a),
      old = hash(a),
      expected = analyse(a),
      actual = logical(pub);
    assert.equal(hash(a), old);
    details.runs.push({
      round,
      seed: a.seed,
      expected: check(expected),
      actual: check(actual),
      same: hash(expected.steps) === hash(actual.steps),
    });
  }
for (const ms of [0, 1, 5, 10, 20, 50, 100, 250, 500, 5000])
  details.limits.push({ ms, ...check(logical(p, { ms })) });
// Introduce one real scheduling pause while leaving the solver limits untouched.
let count = 0;
const delayed = logical(p, {}, () => {
  if (++count === 3)
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 520);
  return false;
});
details.delayed = check(delayed);
details.afterDelay = check(logical(p));
fs.writeFileSync(root + "logic.json", JSON.stringify(details));
console.log(
  p,
  answers.length,
  details.runs.length,
  details.runs.filter((x) => !x.same).length,
  details.delayed,
  details.afterDelay,
);
assert(
  details.runs.every(
    (r) =>
      r.same &&
      [r.actual, r.expected].every(
        (x) => x.prefix && x.n === 53 && x.status === ref.status,
      ),
  ),
);
assert.equal(delayed.status, "TIMEOUT");
