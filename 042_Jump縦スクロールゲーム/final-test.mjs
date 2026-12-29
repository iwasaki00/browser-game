import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { Game } from "./src/stage.ts";
import { defaults, dt } from "./src/physics.ts";
import { worlds, zone, physics, startAt } from "./src/world.ts";
import { rules, scoreOf, dayJST, dailySeed } from "./src/modes.ts";
import { bringHome } from "./src/adventure.ts";
import { populate } from "./src/action.ts";
import { fresh } from "./src/fox.ts";
import { loadTown } from "./src/village-save.ts";
import { digest } from "./src/replay.ts";
import { kinds } from "./src/catalog.ts";
assert.equal(dt, 1 / 120);
assert.equal(kinds.length, 35);
assert.equal(worlds.length, 20);
assert.equal(dayJST(Date.parse("2026-12-31T14:59:59Z")), "2026-12-31");
assert.equal(dayJST(Date.parse("2026-12-31T15:00:00Z")), "2027-01-01");
const main = new Game({ ...defaults }, 42),
  log = [],
  modes = [],
  missions = [],
  bounds = [];
let peak = 0;
for (let i = 0; i < 1100000 && !main.over && main.score < 101000; i++) {
  main.step(main.cpu(), true);
  peak = Math.max(peak, main.stage.ps.length);
  if (main.sky.id !== log.at(-1)?.id)
    log.push({ id: main.sky.id, step: main.a.tick, height: main.score });
}
console.log("Endless", main.score, main.over, log.length, peak);
assert(!main.over && main.score >= 101000);
assert.equal(new Set(log.map((x) => x.id)).size, 20);
for (const [id, w] of worlds.entries()) {
  assert.equal(zone(w.m), id);
  const g = new Game({ ...defaults }, 42);
  const m = Math.max(0, w.m - 50);
  startAt(g, zone(m), m, false);
  let entered = false;
  for (let i = 0; i < 1800 && !g.over; i++) {
    g.step(g.cpu(), true);
    if (g.sky.id === id) entered = true;
  }
  bounds.push({ id, entered, height: g.score });
  assert(entered);
}
const village = fresh();
for (let id = 12; id < 20; id++)
  for (const seed of [42, 1, 77]) {
    const g = new Game({ ...defaults }, seed);
    startAt(g, id, worlds[id].m);
    populate(g);
    const clone = Game.restore(g.snapshot());
    let minWind = Infinity,
      maxWind = -Infinity;
    for (let i = 0; i < 9000 && !g.over && !g.sky.quest.won; i++) {
      const cfg = physics(g);
      minWind = Math.min(minWind, cfg.wind);
      maxWind = Math.max(maxWind, cfg.wind);
      const u = g.cpu();
      g.step(u, true);
      clone.step(u, true);
    }
    assert.equal(digest(clone), digest(g));
    assert.deepEqual(g.sky.quest, clone.sky.quest);
    assert(g.sky.quest.won, "mission " + id + "/" + seed);
    bringHome(village, g);
    missions.push({
      id,
      seed,
      steps: g.a.tick,
      height: g.score,
      gravity: physics(g).gravity,
      minWind,
      maxWind,
    });
  }
assert.equal(village.relics, 16320);
const old = {
  ...fresh(),
  relics: 63,
  surveyed: 63,
  best: 8032,
  seen: { "world/5": "2026-12-29T00:00:00Z" },
};
const read = (v) => loadTown(JSON.stringify(v), {}, 0, 0, {});
assert.equal(read(old).relics, 63);
assert.equal(read(old).best, 8032);
assert.equal(read(village).relics, 16320);
for (let mode = 1; mode <= 6; mode++) {
  const seed = mode === 6 ? dailySeed("2026-12-29") : 42;
  const g = new Game(rules(defaults, mode), seed);
  const twin = new Game(rules(defaults, mode), seed);
  let enemies = 0,
    notes = 0,
    at = -1,
    longest = 0,
    normal = 0;
  for (let i = 0; i < 9000 && !g.over; i++) {
    const u = g.cpu();
    g.step(u, true);
    twin.step(u, true);
    if (g.a.fever >= 0) {
      if (at < 0) at = i;
      longest = Math.max(longest, i - at + 1);
    } else {
      normal++;
      at = -1;
    }
    enemies = Math.max(enemies, g.sky.enemies.length);
    notes = Math.max(notes, g.melody);
    if (i % 120 === 0) assert.equal(digest(g), digest(twin));
  }
  if (mode === 1) assert(g.over && g.a.tick === 7200);
  if (mode === 2)
    assert(
      g.a.activations > 0 && longest <= g.c.duration * 120 + 2 && normal > 0,
    );
  if (mode === 4) assert(notes >= 3);
  if (mode === 5) assert.equal(enemies, 0);
  modes.push({
    mode,
    seed,
    steps: g.a.tick,
    score: scoreOf(g, mode),
    height: g.score,
    coins: g.a.coins,
    notes,
    fevers: g.a.activations,
    longest,
    enemies,
  });
}
console.log(
  "missions",
  missions.length,
  "scores",
  modes.map((x) => x.score),
);
writeFileSync(
  "final-media/simulation.json",
  JSON.stringify(
    {
      log,
      bounds,
      peak,
      height: main.score,
      ticks: main.a.tick,
      missions,
      modes,
    },
    null,
    2,
  ),
);
