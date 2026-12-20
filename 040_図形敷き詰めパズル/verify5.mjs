import fs from "node:fs";
import assert from "node:assert/strict";
import {
  guide,
  blank,
  cleared,
  check,
  stage,
  regions,
  edge,
  explain,
} from "./src/guide.ts";
import { logical } from "./src/logic.ts";
import { solve } from "./src/solver.ts";
import { expose, defaults } from "./src/generator.ts";
import { independent } from "./src/asset.ts";
import { humans } from "./src/analytics.ts";
const set = JSON.parse(fs.readFileSync("public/set.json"));
const times = [];
let fixed = 0,
  banned = 0,
  bad = 0;
for (const a of set) {
  const p = expose(a),
    s = blank();
  assert.equal(independent(p), 1);
  assert.equal(cleared(p, s), false);
  const rows = solve(p, defaults.limit).rows;
  const valid = (b) => a.parts.some((r) => String(r) === String(b));
  const wrong = rows.find((b) => !valid(b));
  if (wrong) {
    const r = guide(p, { ...blank(), parts: [wrong] });
    assert.equal(r.status, "CONTRADICTION");
    assert(r.repair.length);
    bad++;
  }
  s.notes["0"] = "×";
  for (let i = 0; i < 500; i++) {
    const t = performance.now(),
      r = guide(p, s);
    times.push(performance.now() - t);
    if (r.status === "OK") break;
    assert.equal(r.status, "MOVE");
    const m = r.move;
    assert.equal(stage(m, 1).row.length, 0);
    assert.equal(stage(m, 2).apply, false);
    assert.equal(stage(m, 3).apply, true);
    assert.equal(valid(m.row), m.level === 1);
    assert(m.choices.every((b) => b.includes(m.cell)));
    if (m.level === 1) {
      assert.equal(m.choices.length, 1);
      s.parts.push(m.row);
      fixed++;
    } else {
      if (m.level === 2)
        assert(m.choices.every((b) => b.some((q) => m.row.includes(q))));
      assert(!s.excluded.includes(String(m.row)));
      s.excluded.push(String(m.row));
      banned++;
    }
  }
  assert(cleared(p, s));
  const b = blank(),
    c = blank();
  for (const q of p.cells)
    for (const d of [1, 1024])
      if (p.cells.includes(q + d)) {
        const same = a.parts.some((r) => r.includes(q) && r.includes(q + d));
        if (same) b.edges[edge(q, q + d)] = "JOIN";
        else c.edges[edge(q, q + d)] = "WALL";
      }
  for (const pos of [b, c]) {
    assert(cleared(p, pos));
    assert.equal(guide(p, pos).status, "OK");
  }
}
const a = set[0],
  s = blank();
assert.equal(guide(a, s, true, { nodes: 1e5, ms: 0 }).status, "TIMEOUT");
assert.equal(guide(a, s, true, { nodes: 0, ms: 500 }).status, "NODE_LIMIT");
s.edges["0,1"] = "JOIN";
s.edges["0,1024"] = "JOIN";
assert.equal(regions(a, s).length, 1);
assert.equal(guide(a, s).status, "MOVE");
const square = {
  cells: [0, 1, 1024, 1025],
  shape: [0, 1, 1024, 1025],
  r: true,
  f: true,
};
s.edges["1,1025"] = "JOIN";
s.edges["1024,1025"] = "WALL";
assert.equal(check(square, s, defaults.limit), "UNSOLVABLE");
const lessons = JSON.parse(fs.readFileSync("public/lessons.json"));
assert.equal(lessons.length, 10);
for (const items of lessons) {
  assert.equal(items.length, 2);
  for (const { p, level, number, steps } of items) {
    assert.deepEqual(expose(set[number - 1]), p);
    const l = logical(p, {
      level,
      skip: [2, 3, 4, 5, 6].filter((k) => k !== level),
    });
    for (const [i, m] of steps.entries()) {
      assert.deepEqual(JSON.parse(JSON.stringify(explain(l, i))), m);
      assert.equal(
        set[number - 1].parts.some((b) => String(b) === String(m.row)),
        m.level === 1,
      );
    }
    assert(steps.some((m) => m.level === level));
  }
}
assert.equal(
  humans([{ end: 1, auto: true }, { end: 1, debug: true }, { end: 1 }]).length,
  1,
);
times.sort((a, b) => a - b);
const n = times.length,
  result = {
    n,
    fixed,
    banned,
    bad,
    mean: times.reduce((a, b) => a + b) / n,
    median: times[Math.floor(n / 2)],
    p95: times[Math.ceil(n * 0.95) - 1],
    max: times.at(-1),
    rss: process.memoryUsage.rss(),
  };
fs.writeFileSync("results/v092/regression/guide.json", JSON.stringify(result, null, 2));
console.log(result);
