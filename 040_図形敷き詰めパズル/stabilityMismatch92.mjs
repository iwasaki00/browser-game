import { inspect } from "node:util";
import fs from "node:fs";
import assert from "node:assert/strict";
import { variants } from "./src/geometry.ts";
import { generate, defaults, expose } from "./src/generator.ts";
import { analyse } from "./src/quality.ts";
import { logical } from "./src/logic.ts";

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

import { compareTraces } from "./trace92.mjs";
const root = "results/v092/stability/";
const report = { runs: [] };
const failed = JSON.parse(fs.readFileSync(root + "repeat.json")).find(
  (r) => r.i === 9,
);
const [actual, expected] = failed.error
  .split("  actual: ")[1]
  .split("  expected: ");
const normalize = (s) => s.replace(/\s/g, "").replace(/,$/, "");
const matches = (raw, steps) =>
  normalize(raw) ===
  normalize(inspect(steps, { depth: null, maxArrayLength: null }));
const shape = [0, 1, 1024, 2048];
const make = (seed) =>
  generate({ ...defaults, seed, shape, count: 6, unique: false }).problem;
const p = expose(make(18)),
  answers = reference(p),
  ref = logical(p, { ms: 5000 });
report.input = p;
report.solutions = answers.length;
report.full = matches(actual, ref.steps);
report.partial = matches(
  expected.split("  operator:")[0],
  ref.steps.slice(0, 35),
);
report.last = ref.steps.at(-1);
console.log(report.full, report.partial, answers.length);
function check(l) {
  assert.deepEqual(l.steps, ref.steps.slice(0, l.steps.length));
  for (const s of l.steps)
    for (const ans of answers) {
      if (s.placed.length) assert(ans.includes(String(s.placed)));
      for (const id of s.removed) assert(!ans.includes(String(l.rows[id])));
    }
  return { n: l.steps.length, status: l.status, ms: l.ms, nodes: l.nodes };
}
const limit = logical(p, { ms: 5000, maxLog: 35 }).nodes;
let calls = 0;
const delayed = logical(p, {}, () => {
  if (++calls === limit)
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 520);
  return false;
});
report.delayed = check(delayed);
assert.deepEqual(compareTraces(p, 18, delayed, ref).steps, ref.steps);
assert.deepEqual(compareTraces(p, 18, ref, delayed).steps, ref.steps);
const broken = structuredClone(delayed);
broken.steps[0].id = -1;
assert.throws(() => compareTraces(p, 18, broken, ref), assert.AssertionError);
assert.throws(
  () => compareTraces(p, 18, ref, { ...ref, steps: ref.steps.slice(0, -1) }),
  assert.AssertionError,
);
report.guards =
  "both timeout directions recovered; wrong prefix and unequal complete traces rejected";
report.fullResult = check(ref);
assert.equal(delayed.status, "TIMEOUT");
assert.equal(delayed.steps.length, 35);
for (let i = 0; i < 30; i++) {
  const seed = [18, 66, 96][i % 3],
    a = make(seed);
  assert.deepEqual(expose(a), p);
  const l = analyse(a),
    r = logical(expose(a));
  compareTraces(p, seed, l, r);
  report.runs.push({ seed, expected: check(l), actual: check(r) });
  fs.writeFileSync(root + "mismatch.json", JSON.stringify(report, null, 2));
}
console.log(
  report.delayed,
  report.fullResult,
  report.runs.filter((x) => x.expected.n !== x.actual.n),
);
assert(report.full && report.partial);
