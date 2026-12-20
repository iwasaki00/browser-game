import { compareTraces } from "./trace92.mjs";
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
const L = [0, S, 2 * S, 2 * S + 1],
  p = {
    cells: [...L, 3 * S, 4 * S, 5 * S, 5 * S + 1],
    shape: L,
    r: true,
    f: false,
  };
for (const transform of [rotate, flip, (a) => a.map((q) => q - 7)])
  assert.equal(
    canonical(p),
    canonical({ ...p, cells: transform(p.cells), shape: transform(L) }),
  );
assert.notEqual(canonical(p), canonical({ ...p, shape: flip(L) }));
assert.notEqual(canonical(p), canonical({ ...p, r: false }));
assert.equal(logical(p, { ms: 0 }).status, "TIMEOUT");
assert.equal(logical(p, { nodes: 0 }).status, "NODE_LIMIT");
assert.equal(logical(p, {}, () => true).status, "CANCELLED");
assert.equal(logical({ ...p, cells: [0] }).status, "CONTRADICTION");
const q = {
  ...p,
  cells: [0, 1, 2, S, S + 1, S + 2, 2 * S, 2 * S + 1, 2 * S + 2],
  shape: [0, 1, 2],
};
assert.equal(logical(q).status, "STALLED");
assert.equal(difficulty(logical(q)), "UNRATED");
let cases = 0,
  uses = [0, 0, 0, 0],
  multi = 0;
for (let seed = 1; seed <= 100; seed++)
  for (const shape of [...lib[3], ...lib[4]]) {
    const a = generate({
      ...defaults,
      seed,
      shape,
      count: 6,
      unique: false,
    }).problem;
    const pub = expose(a),
      answers = reference(pub),
      expected = analyse(a);
    assert.equal(answers.length === 1, a.unique);
    if (answers.length > 1) multi++;
    const l = compareTraces(pub, seed, expected, logical(pub));
    for (const s of l.steps.slice().reverse()) {
      assert.deepEqual(replay(l, s.step), s.after);
      assert.deepEqual(replay(l, s.step - 1), s.before);
      assert(s.reason);
      uses[s.level - 1]++;
      for (const answer of answers) {
        if (s.level === 1) assert(answer.includes(String(s.placed)));
        for (const id of s.removed)
          assert(!answer.includes(String(l.rows[id])));
      }
      if (s.level === 2)
        assert(
          !s.before.active.some(
            (i) =>
              l.rows[i].includes(s.cell) &&
              l.rows[i].every((k) => !l.rows[s.id].includes(k)),
          ),
        );
      if (s.level === 3) assert(s.conflict.length % shape.length);
      if (s.level === 4)
        assert(s.proof.at(-1).level === 0 && s.proof.length <= 12);
    }
    cases++;
  }
console.log({ cases, uses, multi });
assert(uses.every(Boolean));
for (let seed = 1; seed <= 1000; seed++) {
  const a = generate({
    ...defaults,
    seed,
    mode: "IRREGULAR",
    attempts: 1,
    unique: false,
  }).problem;
  assert.equal(reference(expose(a)).length, 1);
  assert.equal(a.result.status, "UNIQUE");
}
console.log("IRREGULAR 1000 verified");
for (const mode of ["HYBRID", "MUTATION"])
  for (const mutation of mutations) {
    const c = { ...defaults, mode, mutation, unique: false };
    const a = generate(c).problem;
    assert(
      a &&
        verify(expose(a), a.parts) &&
        a.parts.length === 8 &&
        a.hash !== a.parentHash,
    );
    assert.deepEqual(a.parts, generate(c).problem.parts);
    const l = analyse(a);
    assert.deepEqual(evaluate(a, l), evaluate(a, l));
    assert(!evaluate(a, l, policy, true).accepted);
    assert(!evaluate({ ...a, parts: a.parts.slice(1) }, l).accepted);
    assert(
      !evaluate(a, l, { ...policy, similarity: 0.8 }, false, 0.9).accepted,
    );
  }
for (const [count, times, grade] of [
  [4, 0, "BEGINNER"],
  [5, 0, "EASY"],
  [8, 1, "HARD"],
  [8, 2, "EXPERT"],
])
  assert.equal(
    difficulty({
      status: "SOLVED_LOGICALLY",
      count,
      uses: [count, 0, 0, times],
      max: 1,
    }),
    grade,
  );
console.log("quality & mutation OK");
