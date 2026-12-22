import fs from "node:fs";
import assert from "node:assert/strict";
import {
  dualEntry,
  dualMove,
  remaining,
  verifyDual,
  safePosition,
  group,
} from "./src/dualPlay.ts";
import { cleared, blank, regions } from "./src/guide.ts";
import { collection, completed } from "./src/progress.ts";
import { migrate } from "./src/bank.ts";
const read = (f) => JSON.parse(fs.readFileSync(f)),
  original = [...read("public/set.json"), ...read("public/mini.json")];
const rows = [],
  bank = read("public/dual94.json").bank.map((p, i) => {
    const a = dualEntry(p, p.id),
      d = a.dual;
    assert.equal(a.key, p.canonicalKey);
    assert.deepEqual(verifyDual(a).parts, a.parts);
    assert.throws(() => verifyDual({ ...a, count: a.count + 1 }));
    assert.throws(() =>
      safePosition(d, { ...blank(), parts: [a.parts[0], a.parts[0]] }),
    );
    assert.equal(migrate(a).id, a.id);
    const s = blank();
    let n = 0;
    while (!cleared(a, s)) {
      const v = dualMove(d, s, "hint");
      assert.equal(v.status, "MOVE");
      const m = v.move;
      assert.equal(
        a.parts.some((c) => String(c) === String(m.row)),
        m.level === 1,
      );
      if (m.level === 1) s.parts.push(m.row);
      else s.excluded.push(String(m.row));
      assert(++n < 500);
    }
    assert.deepEqual(remaining(d, s.parts), [0, 0]);
    const c = completed(
      a,
      s.parts,
      { at: Date.now(), ms: 1000, theme: 1, hints: 0, answer: false, day: "" },
      true,
    );
    assert.equal(c.clears, 1);
    assert.equal(collection([c], []).size, 2);
    const wall = blank(),
      join = blank();
    for (const x of a.cells)
      for (const step of [1, 1024])
        if (a.cells.includes(x + step)) {
          if (a.parts.some((v) => v.includes(x) && v.includes(x + step)))
            join.edges[[x, x + step]] = "JOIN";
          else wall.edges[[x, x + step]] = "WALL";
        }
    assert(cleared(a, wall));
    assert(cleared(a, join));
    if (i === 0) {
      const edges = { ...join.edges };
      delete edges[Object.keys(edges).at(-1)];
      assert(!cleared(a, { ...join, edges }));
    }
    assert.equal(
      dualMove(
        d,
        {
          ...join,
          edges: {
            ...join.edges,
            ...Object.fromEntries(
              Object.keys(wall.edges).map((k) => [k, "JOIN"]),
            ),
          },
        },
        "hint",
      ).status,
      "CONTRADICTION",
    );
    rows.push({
      id: a.id,
      number: i + 201,
      group: group(d),
      grade: a.grade,
      moves: n,
      cell: p.quality.cell,
    });
    return a;
  });
for (const k of ["id", "key"])
  assert.equal(new Set([...original, ...bank].map((a) => a[k])).size, 250);
for (const a of bank) a.created = "2026-12-22T00:00:00.000Z";
fs.writeFileSync("public/dual95.json", JSON.stringify(bank));
fs.writeFileSync("results/v095/hints.json", JSON.stringify(rows));
console.log(
  "DUAL",
  rows.length,
  "moves",
  rows.reduce((s, t) => s + t.moves, 0),
);
