import assert from "node:assert/strict";
import fs from "node:fs";
import { catalog } from "./src/adaptive.ts";
import { key, enumerate, variants, rotate, norm } from "./src/geometry.ts";
import { journey, shapeId } from "./src/journey.ts";
import { solve, verify } from "./src/solver.ts";
import { canonical } from "./src/quality.ts";
import { guide, blank, cleared } from "./src/guide.ts";
import { defaults, generate } from "./src/generator.ts";
import { validate, playable } from "./src/asset.ts";
const read = (f) => JSON.parse(fs.readFileSync(f));
const old = read("public/set.json").map((a, i) => ({ ...a, number: i + 1 })),
  mini = read("public/mini.json"),
  all = old.concat(mini);
const prev = enumerate().slice(3).flat();
assert.deepEqual(catalog.slice(0, 531), prev);
assert.equal(catalog.length, 532);
for (const [i, shape] of catalog.entries())
  assert.equal(shapeId({ shape }), i + 1);
const domino = catalog[531];
assert.equal(key(domino), key([0, 1]));
assert.equal(variants(domino, true, true).length, 2);
assert.equal(variants(domino, false, false).length, 1);
assert.equal(key(rotate(domino)), key(domino));
const square = { shape: domino, cells: [0, 1, 1024, 1025], r: true, f: true };
assert.equal(solve(square, defaults.limit).status, "MULTIPLE");
assert.equal(
  solve({ ...square, r: false, f: false }, defaults.limit).status,
  "UNIQUE",
);
assert.equal(all.length, 200);
assert.deepEqual(
  [2, 3, 4, 5].map((n) => mini.filter((a) => a.shape.length === n).length),
  [10, 20, 20, 20],
);
assert.equal(new Set(all.map(canonical)).size, 200);
assert.equal(new Set(all.map((a) => a.id)).size, 200);
assert.deepEqual(journey(all), journey(old));
// Transform xy pairs independently and count partitions without labelling copies.
function count(a) {
  const board = new Set(a.cells),
    forms = new Map();
  for (const mirror of a.f ? [1, -1] : [1])
    for (let r = 0; r < (a.r ? 4 : 1); r++) {
      const xy = a.shape.map((q) => {
        let x = (q % 1024) * mirror,
          y = Math.floor(q / 1024);
        for (let i = 0; i < r; i++) [x, y] = [-y, x];
        return x + y * 1024;
      });
      const row = xy.map((x) => x - Math.min(...xy)).sort((x, y) => x - y);
      forms.set(String(row), row);
    }
  let nodes = 0;
  function visit() {
    assert(++nodes < 1000000);
    if (!board.size) return 1;
    const anchor = Math.min(...board);
    let n = 0;
    for (const form of forms.values()) {
      const row = form.map((x) => anchor + x);
      if (row.every((x) => board.has(x))) {
        row.forEach((x) => board.delete(x));
        n += visit();
        row.forEach((x) => board.add(x));
        if (n > 1) break;
      }
    }
    return n;
  }
  return { solutions: visit(), nodes };
}
const checks = [];
for (const a of all) {
  validate(a);
  assert(playable(a));
  assert.equal(canonical(a), a.key);
  assert(verify(a, a.parts));
  const exact = solve(a, defaults.limit),
    ind = count(a);
  assert.equal(exact.status, "UNIQUE");
  assert.equal(ind.solutions, 1);
  if (a.number > 130) {
    const p = generate({
      ...defaults,
      shape: a.shape,
      seed: a.seed,
      count: a.count,
      mode: a.mode,
      attempts: 1,
      width: 11,
      height: 13,
      budget: 700,
      unique: false,
    }).problem;
    assert.equal(canonical(p), a.key);
  }
  const s = blank();
  let moves = 0;
  while (!cleared(a, s)) {
    const r = guide(a, s);
    assert.equal(r.status, "MOVE", a.id + " " + r.status);
    const m = r.move;
    assert.equal(
      a.parts.some((b) => String(b) === String(m.row)),
      m.level === 1,
    );
    if (m.level === 1) s.parts.push(m.row);
    else s.excluded.push(String(m.row));
    assert(++moves < 500);
  }
  checks.push({
    number: a.number,
    id: a.id,
    shape: shapeId(a),
    exact: exact.status,
    ...ind,
    moves,
    cleared: true,
  });
}
fs.writeFileSync("results/v100/independent.json", JSON.stringify(checks));
console.log(
  "v093",
  checks.length,
  "exact + independent + hint clears",
  checks.reduce((s, r) => s + r.moves, 0),
  "moves",
);
