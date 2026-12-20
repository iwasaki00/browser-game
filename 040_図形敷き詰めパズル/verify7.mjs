import assert from "node:assert/strict";
import fs from "node:fs";
import {
  challenge,
  journey,
  shapeId,
  steps,
  effort,
  recommend,
  advance,
  status,
  validLogs,
} from "./src/journey.ts";
import { forge } from "./src/forge.ts";
import { session } from "./src/metrics.ts";
import { independent } from "./src/asset.ts";
import { key } from "./src/geometry.ts";
const bank = JSON.parse(fs.readFileSync("public/set.json")).map((a, i) => ({
  ...a,
  number: i + 1,
}));
const groups = journey(bank);
assert.deepEqual(
  groups.map((g) => g.length),
  [30, 25, 25, 25, 25],
);
assert.equal(new Set(groups.flat().map((a) => a.id)).size, 130);
const rows = groups.flatMap((g, c) =>
  g.map((a, i) => ({
    chapter: c + 1,
    stage: i + 1,
    number: a.number,
    grade: a.grade,
    shape: shapeId(a),
    size: a.shape.length,
    count: a.count,
    forced: a.quality.raw.start,
    technique: a.min,
    steps: steps(a),
    board: a.mode,
    width: a.metrics.w,
    height: a.metrics.h,
    density: a.metrics.density,
    effort: effort(a),
  })),
);
fs.writeFileSync(
  "results/v092/regression/journey.json",
  JSON.stringify(rows, null, 2),
);
for (let m = 0; m < 7; m++) {
  const a = challenge(bank, m, []);
  assert.equal(new Set(a.map((x) => x.id)).size, m === 1 ? 10 : 5);
  if (m === 1) assert(a.every((x, i) => !i || effort(x) >= effort(a[i - 1])));
  if (m === 2) {
    assert.equal(new Set(a.map(shapeId)).size, 1);
    assert.equal(new Set(a.map((x) => key(x.cells))).size, 5);
  }
  if (m === 3) assert.equal(new Set(a.map(shapeId)).size, 5);
  if (m === 4) assert(a.every((x) => x.uses[1] > 0));
  assert(challenge(bank.slice(0, 2), m, []).length <= 2);
}
const a = bank[0],
  s = {
    ...session(a, a.grade, false),
    end: Date.now(),
    clear: true,
    hints: [0, 0, 0],
    active: 2000,
  };
assert.equal(status(a, [s], []), 3);
assert.equal(status(a, [], [a.id]), 1);
const invalid = ["auto", "debug", "answer"].map((k) => ({ ...s, [k]: true }));
assert.equal(validLogs(bank, invalid).length, 0);
const h = Array.from({ length: 10 }, (_, i) => ({ ...s, start: i, fun: 5 }));
for (let type = 0; type < 8; type++) {
  const neutral = h.map(
    ({ fun, difficulty, reward, usability, again, comment, ...r }) => r,
  );
  const rec = recommend(bank, neutral, type);
  assert(
    rec.personal &&
      rec.picks.length &&
      rec.picks.every((x) => Number.isFinite(x.score)),
  );
  assert.equal(recommend(bank, h.slice(0, 9), type).personal, false);
  assert.equal(recommend(bank, h, type).personal, true);
  assert.equal(recommend(bank, h, type, 11).personal, false);
}
assert.equal(shapeId(recommend(bank, h, 4).picks[0].a), shapeId(a));
assert.equal(
  shapeId(
    recommend(
      bank,
      h.map((s) => ({ ...s, hints: [2, 1, 2] })),
      3,
    ).picks[0].a,
  ),
  shapeId(a),
);
assert(!recommend(bank, h, 6).picks.some((x) => shapeId(x.a) === shapeId(a)));
assert(!recommend(bank, h, 7).picks.some((x) => x.a.id === a.id));
let t = advance({ ids: ["a", "b"], results: [] }, { id: "a" });
assert.equal(advance(t, { id: "a" }), t);
const ranks = JSON.parse(fs.readFileSync("public/ranks.json"));
assert.equal(ranks.length, 531);
assert.equal(
  ranks.reduce((n, x) => n + x.n, 0),
  51880,
);
const order = {
  id: 2,
  size: 3,
  count: 3,
  r: true,
  f: true,
  attempts: 50,
  budget: 3000,
  grade: "BEGINNER",
};
for (const [r, f] of [
  [true, true],
  [true, false],
  [false, true],
  [false, false],
]) {
  const x = forge({ ...order, r, f }, [], 45);
  assert(
    x &&
      x.r === r &&
      x.f === f &&
      shapeId(x) === 2 &&
      x.grade === order.grade &&
      x.count === order.count,
  );
  assert.equal(independent(x), 1);
}
assert.equal(forge({ ...order, size: 8 }, []), null);
assert.equal(forge({ ...order, grade: "HARD" }, []), null);
console.log(
  "v7 OK: journey 130, recommendation 8, challenges 7, forge 4 flags, prior 51880",
);
