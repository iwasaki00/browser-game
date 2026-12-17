import fs from "node:fs";
import assert from "node:assert/strict";
import {
  dayJST,
  streak,
  daily,
  merge,
  collection,
  completed,
  themes,
} from "./src/progress.ts";
import { key } from "./src/geometry.ts";
import { migrate } from "./src/bank.ts";
const set = JSON.parse(fs.readFileSync("public/set.json")),
  a = set[0];
assert.equal(dayJST(Date.parse("2026-12-17T14:59:59Z")), "2026-12-17");
assert.equal(dayJST(Date.parse("2026-12-17T15:00:00Z")), "2026-12-18");
const days = Array.from({ length: 366 }, (_, i) =>
  dayJST(Date.UTC(2026, 0, 1 + i)),
);
for (const day of days) {
  const d = daily(day);
  assert.deepEqual(d, daily(day));
  assert(["BEGINNER", "EASY", "NORMAL"].includes(set[d.index].grade));
}
assert.equal(streak(days, days.at(-1)), 366);
assert.equal(streak([days[0], days[2]], days[3]), 1);
assert.equal(collection(set, []).size, 85);
assert.equal(
  collection(set, [{ id: a.id, clear: true, answer: false }]).get(key(a.shape)),
  2,
);
assert.equal(
  collection(set, [
    { id: a.id, clear: true, answer: false, hints: [0, 0, 0] },
  ]).get(key(a.shape)),
  3,
);
for (const item of set) {
  let b = item;
  for (const [theme] of themes.entries()) {
    const r = {
      ms: 100,
      at: Date.now() + theme * 10,
      theme,
      hints: theme,
      day: days[theme],
      answer: false,
    };
    b = completed(b, item.parts, r);
    assert.equal(completed(b, item.parts, r), b);
    assert.equal(b.clears, theme + 1);
  }
  const next = { ...b.art.last, at: b.art.last.at + 1 };
  const quiet = completed(b, item.parts, next, false);
  assert.deepEqual(quiet.art.runs, b.art.runs);
  assert.equal(completed(quiet, item.parts, next, false), quiet);
  assert(b.art.clean);
  const fresh = migrate(JSON.parse(JSON.stringify(b)));
  assert.deepEqual(fresh.art, b.art);
  assert.equal(merge(fresh, b).art.runs.length, 4);
}
assert.throws(() => completed(a, [], { at: 123 }));
console.log(
  "v6 OK: 366 daily, 85 shapes, 520 themed records, restore and dedup",
);
