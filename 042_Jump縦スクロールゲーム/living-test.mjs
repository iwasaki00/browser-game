import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { fresh, inherit, rank, equipment } from "./src/fox.ts";
import {
  record,
  diary,
  publish,
  past,
  festival,
  changes,
  state,
  snapshot,
} from "./src/chronicle.ts";
import { simulate, residents, longStudy, period } from "./src/life.ts";
import {
  loadTown,
  journey,
  readVillage,
  saveTown,
} from "./src/village-save.ts";
import { expedition, reward, Mini } from "./src/mini.ts";
import { Game } from "./src/stage.ts";
import { defaults } from "./src/physics.ts";
import { kinds } from "./src/catalog.ts";
import { policies } from "./src/replay.ts";
import { worlds } from "./src/world.ts";
import { items } from "./src/action.ts";
import { poses, frames } from "./src/sprites.ts";
import { dna, breed } from "./src/ecology.ts";
assert.deepEqual(
  [
    worlds.length,
    kinds.length,
    Object.keys(items).length,
    policies.length,
    equipment.reduce((n, e) => n + e.length - 1, 0),
    poses.length,
  ],
  [12, 35, 12, 13, 30, 19],
);
assert(frames.every((n) => n >= 3));
function fixture() {
  const v = fresh();
  snapshot(v, "開始");
  const before = state(v);
  const keys = [
    "world/0",
    "world/1",
    "world/2",
    "world/3",
    "world/4",
    "world/5",
    "actor/0",
    "actor/1",
    "island/2",
    "star/0",
    "tech/0",
  ];
  inherit(
    v,
    Object.fromEntries(keys.map((k) => [k, "2026-12-27"])),
    [1, 2, 3, 4, 5],
  );
  v.best = 3250;
  v.tank.fill("2026-12-27");
  v.plants.fill(3, 0, 8);
  changes(v, before, 0);
  return v;
}
const v = fixture(),
  l = v.life;
assert.equal(rank(v), 4);
const raw = JSON.stringify(v);
assert.equal(rank(past(l.history[0])), 1);
assert.equal(JSON.stringify(v), raw);
const e = record(
  v,
  "交流",
  [0, 1],
  0,
  "test",
  "旅人キツネと森キツネが食事を分けた",
);
assert.ok(e);
assert.equal(record(v, e.kind, e.who, 0, e.cause, e.result), undefined);
assert(diary(e, 0).includes("食事を分けた"));
l.pinned.push(e.id);
for (let i = 0; i < 6; i++) {
  l.queue = [i];
  l.festival = -1;
  l.until = 0;
  festival(v);
  assert.equal(l.festival, i);
  l.time += 17;
  festival(v);
  assert.equal(l.festival, -1);
}
publish(v);
assert(
  l.issues
    .flat()
    .every((e) => l.events.some((r) => r.id === e.id && r.result === e.result)),
);
const ids = l.issues.flat().map((e) => e.id);
assert.equal(ids.length, new Set(ids).size);
const trip = expedition(0, 5, 42, 9);
assert(trip.advance(20));
assert(reward(v, trip.report));
assert(!reward(v, trip.report));
const repeat = expedition(0, 5, 42, 9);
for (let i = 0; i < 200; i++) repeat.advance(0.1);
assert.deepEqual({ ...repeat.report, prize: trip.report.prize }, trip.report);
const mini = new Mini(),
  people = residents(v);
const unchanged = JSON.stringify([
  v.best,
  v.coins,
  v.seen,
  v.runs,
  v.stats,
  v.rescued,
]);
for (let n = 0; n < 60; n++) {
  mini.start(v, people);
  mini.tick(v, people, 20);
}
assert.equal(
  JSON.stringify([v.best, v.coins, v.seen, v.runs, v.stats, v.rescued]),
  unchanged,
);
assert.equal(l.reports.length, 12);
assert.equal(l.prizes.length, 48);
const g = new Game({ ...defaults }, 3),
  path = journey(g);
path.log("world/0", 0);
path.log("actor/0", 20);
path.log("event/0", 30);
path.log("island/0", 40);
path.finish(v, {});
assert.equal(v.routes[0].steps[0].finds.length, 3);
assert.equal(dna(20, 4), dna(20, 4));
const other = structuredClone(v);
assert(breed(other, 0, 42));
assert(breed(v, 0, 42));
assert.equal(other.life.genes[8], l.genes[8]);
for (let i = 0; i < 5000; i++) simulate(v, people, period(0, l.time), 0.25);
assert(l.diary[0].some((d) => d.id === e.id));
assert(
  l.events.length <= 160 && l.issues.length <= 12 && l.history.length <= 64,
);
assert(l.diary.every((d) => d.length <= 24));
assert(l.posts.length <= 32);
assert(v.friend.some((row) => row.some((n) => n > 0)));
const old = JSON.parse(raw);
delete old.life;
const first = loadTown(JSON.stringify(old), {}, 0, 0, {});
assert.deepEqual(loadTown(JSON.stringify(first), {}, 0, 0, {}), first);
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, x) => store.set(k, x),
};
assert(saveTown(first));
first.runs++;
assert(saveTown(first));
store.set("ji5.village", "{");
assert.equal(JSON.parse(readVillage()).runs, 0);
console.log(
  "separation, mini replay, festival, events, history, genes, recovery OK",
  trip.report,
);
const studies = [];
for (const days of [30, 100])
  for (const n of [1, 5, 8, 10, 20, 50]) {
    const sample = fixture();
    const start = performance.now();
    const row = longStudy(sample, n, days);
    row.ms = Math.round(performance.now() - start);
    row.maxed = sample.friend.flat().filter((n) => n === 999).length / 2;
    studies.push(row);
    console.log(JSON.stringify(row));
    assert.equal(
      row.stuck + row.extra + row.invalid + row.repeats + row.duplicates,
      0,
    );
    assert.ok(row.maxBytes < 900000 && row.minCycles > 0);
  }
writeFileSync(
  "living-study.json",
  JSON.stringify(
    {
      studies,
      report: trip.report,
      news: l.issues[0],
      sample: l.events.slice(0, 8),
    },
    null,
    2,
  ),
);
