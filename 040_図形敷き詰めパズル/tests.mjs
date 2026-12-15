import assert from "node:assert/strict";
import {
  enumerate,
  valid,
  rotate,
  flip,
  norm,
  key,
  variants,
  S,
  initial,
  sort,
  metrics,
} from "./src/geometry.ts";
import { solve, verify } from "./src/solver.ts";
import {
  defaults,
  generate,
  modes,
  expose,
  fingerprint,
} from "./src/generator.ts";
const lib = enumerate(),
  counts = lib.slice(3).map((l) => l.length);
assert.deepEqual(counts, [2, 5, 12, 35, 108, 369]);
const shapes = lib.slice(3).flat();
assert.equal(new Set(shapes.map(key)).size, 531);
for (const [n, list] of lib.entries())
  for (const b of list) {
    assert(valid(b, n));
    assert.deepEqual(norm(b.map((p) => p - 19 * S + 3)), b);
    assert.deepEqual(rotate(rotate(rotate(rotate(b)))), b);
    for (const v of [true, false]) assert.deepEqual(flip(flip(b, v), v), b);
    for (const a of variants(b)) assert.equal(key(a), key(b));
  }
assert(!valid([1, 1, 2], 3));
assert(!valid([0, 1, 3], 3));
console.log("shapes", counts);
const bar = [0, 1, 2],
  square = [0, 1, 2, S, S + 1, S + 2, 2 * S, 2 * S + 1, 2 * S + 2];
const q = { shape: bar, cells: square, r: true, f: true },
  limit = defaults.limit;
const status = (p, l = limit) => solve(p, l).status;
assert.equal(status(q), "MULTIPLE");
assert.equal(status({ ...q, r: false }), "UNIQUE");
assert.equal(status({ ...q, cells: [0, 1, S] }), "UNSOLVABLE");
const L = [0, S, 2 * S, 2 * S + 1];
assert.equal(
  status({ ...q, shape: L, cells: flip(L), f: false }),
  "UNSOLVABLE",
);
assert.equal(status({ ...q, shape: L, cells: flip(L) }), "UNIQUE");
assert.equal(status(q, { ...limit, ms: 0 }), "TIMEOUT");
const partial = solve(q, { ...limit, nodes: 4 });
assert.equal(partial.answers.length, 1);
assert.equal(partial.status, "NODE_LIMIT");
assert.equal(solve(q, limit, () => true).status, "CANCELLED");
assert.equal(status({ ...q, shape: [] }), "ERROR");
assert.equal(
  status({ ...q, cells: Array.from({ length: 90 }, (_, i) => i) }),
  "UNIQUE",
);
assert.equal(metrics(square.filter((p) => p !== S + 1)).holes, 1);
assert.equal(
  fingerprint(q),
  fingerprint({ ...q, cells: rotate(square).map((p) => p + 5) }),
);
assert.notEqual(fingerprint(q), fingerprint({ ...q, f: false }));
// Reference: enumerate every translated set via every anchor, branch on first cell.
function reference(p) {
  const rows = new Map();
  for (const a of variants(p.shape, p.r, p.f))
    for (const i of a)
      for (const j of p.cells) {
        const b = sort(a.map((k) => k - i + j));
        if (b.every((k) => p.cells.includes(k))) rows.set(String(b), b);
      }
  function count(left) {
    if (!left.length) return 1;
    let n = 0;
    for (const b of rows.values())
      if (b.includes(left[0]) && b.every((k) => left.includes(k)))
        n += count(left.filter((k) => !b.includes(k)));
    return n;
  }
  return count(p.cells);
}
let checks = 0;
for (let mask = 1; mask < 512; mask++) {
  const cells = square.filter((_, i) => mask & (1 << i));
  if (cells.length % 3) continue;
  for (const shape of lib[3])
    for (const r of [true, false]) {
      const p = { ...q, cells, shape, r },
        n = reference(p),
        result = solve(p, limit);
      assert.equal(result.answers.length, Math.min(n, 2));
      assert.equal(
        result.status,
        n > 1 ? "MULTIPLE" : n ? "UNIQUE" : "UNSOLVABLE",
      );
      checks++;
    }
}
console.log("reference", checks);
for (const mode of modes)
  for (let seed = 1; seed <= 10; seed++) {
    const c = {
      ...defaults,
      mode,
      seed,
      unique: false,
      count: seed === 10 ? 20 : 8,
    };
    const p = generate(c).problem;
    assert(
      p &&
        p.parts.length === c.count &&
        p.total === 6 * c.count &&
        p.quality.connected,
    );
    assert(verify(p, p.parts));
    assert(p.result.answers.length);
    for (const b of p.result.answers) assert(verify(expose(p), b));
    assert.deepEqual(generate(c).problem.parts, p.parts);
  }
assert(!generate({ ...defaults, width: 2, height: 2 }).problem);
assert(!generate({ ...defaults, budget: 0 }).problem);
assert(!generate({ ...defaults, limit: { ...limit, nodes: 1 } }).problem);
console.log("generation 40 + replay OK");
