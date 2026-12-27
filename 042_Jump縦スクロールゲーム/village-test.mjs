import assert from "node:assert/strict";
import { Game } from "./src/stage.ts";
import { defaults } from "./src/physics.ts";
import {
  equip,
  fresh,
  openLots,
  rank,
  encounter,
  available,
} from "./src/fox.ts";
import { breed, grow, school, swim } from "./src/ecology.ts";
import { loadTown, journey } from "./src/village-save.ts";
import { diagnose, period } from "./src/life.ts";
import { digest } from "./src/replay.ts";
import { pairs, techs } from "./src/action.ts";

const at = "2026-10-01T00:00:00Z";
const entries = Object.fromEntries(
  [
    "world/0",
    "world/1",
    "world/2",
    "world/3",
    "world/4",
    "world/5",
    "actor/0",
    "actor/1",
    "island/2",
    "title/relay",
  ].map((k) => [k, at]),
);
const v = loadTown(
  null,
  entries,
  777,
  55,
  { 2: at },
  { [techs[0]]: { at }, [pairs[1][2]]: { at } },
);
assert.equal(v.joined[6], at);
assert.equal(v.joined[7], at);
assert.equal(v.seen["tech/0"], at);
assert.equal(v.seen["fusion/1"], at);
assert.equal(v.best, 777);
assert.equal(v.coins, 55);
assert.equal(rank(v), 4);
assert.ok(openLots(v).every(Boolean));
assert.equal(v.tank[6], at);
assert.ok(!available(fresh(), 0, 2) && available(v, 0, 2));
const recover = loadTown(
  '{"version":5,"id":99,"rescued":[-1,null,1,1],"gear":[9,3],"plants":[-1,8],"routes":[null]}',
  {},
  0,
  0,
  {},
);
assert.equal(recover.id, 0);
assert.deepEqual(recover.rescued, [1]);
assert.deepEqual(recover.gear, fresh().gear);
assert.equal(loadTown("{", {}, 100, 2, {}).best, 100);

// Identical inputs and collision outcomes with every cosmetic variant.
const game = () => new Game({ ...defaults }, 42);
const reference = game();
const games = Array.from({ length: 8 }, (_, id) => {
  const g = game();
  g.fox.id = id;
  g.fox.gear.fill(1);
  return g;
});
for (let i = 0; i < 3600; i++) {
  const u = reference.cpu();
  reference.step(u, true);
  for (const g of games) {
    g.step(u, true);
    assert.deepEqual(g.b, reference.b);
  }
}
for (const g of games) assert.equal(digest(g), digest(reference));
const old = JSON.parse(reference.snapshot());
delete old.fox;
const restored = Game.restore(JSON.stringify(old));
assert.equal(restored.fox.id, 0);
restored.step(0);
const g = game();
g.b.x = 358;
g.fox.lost = { id: 1, x: 2, y: 0 };
encounter(g);
assert.deepEqual(g.fox.saved, [1]);
g.a.coins = 5;
g.peak = 1280;
g.fox.observed = [0, 7];
const trip = journey(g);
trip.log("world/0", 0);
g.sky.history.push({ at: 1200, id: 4 });
trip.log("world/4", 120);
trip.finish(v, entries);
assert.equal(v.coins, 60);
assert.ok(v.joined[1]);
assert.ok(v.tank[7]);
assert.deepEqual(
  v.routes[0].steps.map((s) => s.gate),
  [false, true],
);
assert.equal(v.stats[0].best[0], 128);
v.id = 1;
v.gear[0] = 1;
v.personal = true;
const next = game();
equip(next, v);
assert.deepEqual(next.fox.known, [1]);
next.peak = 600;
encounter(next);
assert.equal(next.fox.lost, null);
assert.equal(next.fox.id, 1);
const copy = Game.restore(next.snapshot());
for (let i = 0; i < 120; i++) {
  const u = next.cpu();
  next.step(u);
  copy.step(u);
}
assert.equal(digest(next), digest(copy));
for (let i = 0; i < 13; i++) journey(next).finish(v, entries);
assert.equal(v.routes.length, 10);
assert.equal(v.mail.length, 4);
assert.equal(v.stats[1].best[1], next.score);
assert.equal(v.stats[1].best[0], 0);
for (let i = 0; i < 3; i++) {
  assert.ok(breed(v, i, 42));
  assert.ok(!breed(v, i, 42));
}
grow(v, [], true);
assert.ok(v.plants.every((n) => n >= 2 && n <= 5));
assert.deepEqual(loadTown(JSON.stringify(v), entries, 777, 55, { 2: at }), v);
assert.deepEqual(
  [0, 50, 100, 150].map((t) => period(0, t)),
  [1, 2, 3, 0],
);
for (const count of [1, 8, 32]) {
  const result = diagnose(count, 600, v);
  assert.equal(
    result.stalled + result.unreachable + result.repeats + result.extra,
    0,
  );
  assert.ok(result.minCycles > 0);
}
const fish = school([0, 1, 2, 3, 4, 5, 6, 7]);
for (let j = 0; j < 3600; j++) swim(fish, 1 / 60, j / 60);
assert.ok(fish.every((f) => f.x > 0 && f.x < 300 && f.y > 0 && f.y < 300));
console.log(
  "Village migration, physics, rescue, records, growth, breeding, residents and fish OK",
);
