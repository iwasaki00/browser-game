import assert from "node:assert/strict";
import fs from "node:fs";
import { logical } from "./src/logic.ts";
import { logical as legacy } from "./legacy/logic.ts";
import { verify, solve } from "./src/solver.ts";
import { expose, defaults } from "./src/generator.ts";
import { catalog } from "./src/adaptive.ts";
import { asset, independent } from "./src/asset.ts";
import { migrate } from "./src/bank.ts";
import { structural, styles, symmetry } from "./src/structural.ts";
import { valid, rotate } from "./src/geometry.ts";
const set = JSON.parse(fs.readFileSync("public/set.json"));
assert.deepEqual(
  ["BEGINNER", "EASY", "NORMAL"].map(
    (g) => set.filter((a) => a.grade === g).length,
  ),
  [30, 50, 50],
);
assert.equal(new Set(set.map((a) => a.key)).size, 130);
for (const a of set) {
  const pub = expose(a);
  assert(verify(pub, a.parts));
  assert.equal(independent(pub), 1);
  assert.equal(asset(pub, a.mode, a.seed).grade, a.grade);
  for (const level of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const opts = { level, ms: 5000, depth: 3 };
    const l = logical(pub, opts),
      old = legacy(pub, opts);
    assert.deepEqual({ ...l, ms: 0 }, { ...old, ms: 0 });
    const truth = l.rows.map((row) =>
      a.parts.some((b) => String(row) === String(b)),
    );
    for (const s of l.steps) {
      if (s.level === 1) assert(truth[s.id]);
      assert(!s.removed.some((i) => truth[i]));
    }
  }
}
const a = set[0];
assert.equal(migrate({ ...expose(a), format: 1 }).key, a.key);
assert.equal(migrate({ ...expose(a), cells: rotate(a.cells) }).key, a.key);
assert.throws(() => migrate({ ...a, format: 55 }));
const outcomes = new Set();
for (const s of styles) {
  let generated = 0;
  for (let seed = 0; seed < 40; seed++) {
    const p = structuredClone(a),
      edge = s.startsWith("境界");
    const c = {
      ...defaults,
      shape: edge ? a.shape : catalog[1],
      count: edge ? a.count : 4,
      seed,
    };
    const r = structural(c, s, edge ? expose(p) : undefined);
    assert.deepEqual(p, a);
    if (!r.board) continue;
    generated++;
    assert(valid(r.board.cells, c.shape.length * c.count));
    assert(!r.board.generatedParts);
    if (styles.indexOf(s) < 4) assert(symmetry(r.board.cells, [], s).board);
    if (styles.indexOf(s) >= 4 && !edge) outcomes.add(r.status);
    assert.equal(solve(r.board, c.limit).status, r.status);
    if (r.p) assert(verify(r.board, r.p.parts));
  }
  assert(generated, s);
}
assert.deepEqual(outcomes, new Set(["UNSOLVABLE", "UNIQUE", "MULTIPLE"]));
console.log("v4 PASS: 130 independent, 1040 parity, A8–10, migration");
