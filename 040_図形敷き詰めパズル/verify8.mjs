import assert from "node:assert/strict";
import fs from "node:fs";
import { dayJST, daily, completed } from "./src/progress.ts";
import { badges } from "./src/badges.ts";
import { playable, independent } from "./src/asset.ts";
import { solve } from "./src/solver.ts";
import { journey, challenge, recommend } from "./src/journey.ts";
import { forge } from "./src/forge.ts";
const bank = JSON.parse(fs.readFileSync("public/set.json")).map((a, i) => ({
  ...a,
  number: i + 1,
}));
const known = new Set(bank.map((a) => a.key));
assert.equal(known.size, 130);
assert(bank.every((a) => playable(a) && independent(a) === 1));
const a = bank[0];
assert.equal(solve(a, { ms: 0, nodes: 1000 }).status, "TIMEOUT");
assert.equal(solve(a, { ms: 100, nodes: 0 }).status, "NODE_LIMIT");
for (const exact of ["TIMEOUT", "NODE_LIMIT", "UNSOLVABLE", "MULTIPLE"])
  assert(!playable({ ...a, checks: { ...a.checks, exact } }));
assert(!playable({ ...a, unique: false }));
assert(!playable({ ...a, checks: { ...a.checks, independent: false } }));
assert.deepEqual(
  journey(bank)
    .flat()
    .map((x) => x.key)
    .sort(),
  [...known].sort(),
);
for (let i = 0; i < 7; i++)
  assert(challenge(bank, i, []).every((a) => known.has(a.key)));
for (let i = 0; i < 8; i++)
  assert(recommend(bank, [], i).picks.every(({ a }) => known.has(a.key)));
const logs = bank.map((a) => ({
  id: a.id,
  clear: true,
  answer: false,
  hints: [0, 0, 0],
}));
assert(
  badges(
    bank,
    logs,
    Array.from({ length: 10 }, (_, i) => i),
  ).every((b) => b.value >= b.goal),
);
assert.equal(badges(bank, Array(130).fill(logs[0]), [])[1].value, 1);
assert(!badges(bank, [], []).some((b) => b.value >= b.goal));
const event = {
  at: 1000000,
  ms: 900,
  theme: 0,
  hints: 0,
  answer: false,
  day: "2028-02-29",
};
const b = completed(a, a.parts, event);
assert.equal(completed(b, a.parts, event).clears, 1);
assert.deepEqual(b.art.days, ["2028-02-29"]);
for (const [d, before, after] of [
  ["2027-12-31", "2027-12-31", "2028-01-01"],
  ["2028-02-28", "2028-02-28", "2028-02-29"],
  ["2028-02-29", "2028-02-29", "2028-03-01"],
]) {
  const t = Date.parse(d + "T15:00:00Z");
  assert.equal(dayJST(t - 1), before);
  assert.equal(dayJST(t), after);
}
for (let i = 0; i < 1461; i++) {
  const d = dayJST(Date.UTC(2026, 0, 1 + i));
  let hash = 2166136261n;
  for (const byte of Buffer.from("SB-D1:" + d))
    hash = ((hash ^ BigInt(byte)) * 16777619n) & 0xffffffffn;
  assert.deepEqual(daily(d), {
    seed: Number(hash),
    index: Number(hash % 130n),
  });
  assert(known.has(bank[daily(d).index].key));
}
let count = 0;
for (const id of [1, 2, 3, 4, 5, 6])
  for (const grade of ["BEGINNER", "EASY", "NORMAL"]) {
    const x = forge(
      {
        id,
        size: id <= 2 ? 3 : 4,
        grade,
        count: grade === "BEGINNER" ? 3 : 6,
        r: true,
        f: true,
        attempts: 20,
        budget: 800,
      },
      [],
      id * 541,
    );
    if (x) {
      assert.equal(independent(x), 1);
      assert.equal(x.grade, grade);
      assert(playable(x));
      count++;
    }
  }
assert(count > 0);
console.log(
  "v8 checks OK: 130 unique, 1461 dates, achievements, timeout, additional independent",
  count,
);
