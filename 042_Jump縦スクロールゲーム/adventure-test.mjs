import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { defaults, dt } from "./src/physics.ts";
import { Game, platform } from "./src/stage.ts";
import { worlds, zone, startAt } from "./src/world.ts";
import { populate } from "./src/action.ts";
import { bringHome, goals, skyLand, skyTick } from "./src/adventure.ts";
import { digest, Recorder } from "./src/replay.ts";
import { fresh, inherit } from "./src/fox.ts";
import { loadTown, journey } from "./src/village-save.ts";
import { Mini } from "./src/mini.ts";
import { residents } from "./src/life.ts";
assert.equal(dt, 1 / 120);
assert.equal(zone(3000), 5);
assert.equal(worlds[5].id, "sea");
const make = (id, seed = 42) => {
  const g = new Game({ ...defaults }, seed);
  startAt(g, id, worlds[id].m);
  populate(g);
  return g;
};
const missions = [];
const v = fresh();
for (let id = 6; id < 12; id++)
  for (const seed of [42, 1, 77]) {
    const g = make(id, seed),
      inputs = [];
    const old = g.snapshot();
    const prior = JSON.parse(old);
    delete prior.sky.quest;
    delete prior.stage.stats.coil;
    assert(Game.restore(JSON.stringify(prior)).stage.stats.coil);
    for (let n = 0; n < 7200 && !g.over && !g.sky.quest.won; n++) {
      const u = g.cpu();
      inputs.push(u);
      g.step(u, true);
    }
    const r = Game.restore(old);
    for (const u of inputs) r.step(u, true);
    assert.equal(digest(g), digest(r));
    assert.deepEqual(g.sky.quest, r.sky.quest);
    assert.equal(g.sky.quest.progress, goals[id - 6]);
    assert.equal(g.sky.quest.won, 1 << (id - 6));
    assert.equal(bringHome(v, g).length, seed === 42 ? 1 : 0);
    missions.push({
      id,
      seed,
      height: g.score,
      steps: g.a.tick,
      won: g.sky.quest.won,
    });
  }
assert.equal(v.relics, 63);
assert.equal(v.best, 0);
const g = make(7),
  rune = platform(100, 50, 60, "rune");
g.b.contact = 10;
skyLand(g, rune);
assert.equal(g.sky.quest.progress, 0);
g.b.contact = -10;
skyLand(g, rune);
assert.equal(g.sky.quest.progress, 1);
skyLand(g, rune);
assert.equal(g.sky.quest.progress, 1);
const boss = make(10);
boss.sky.quest.progress = 2;
boss.time = boss.sky.quest.next;
boss.b.x = 2;
boss.sky.quest.x = 356;
skyTick(boss);
assert.equal(boss.sky.quest.progress, 1);
boss.time = boss.sky.quest.next;
boss.b.x = 96;
skyTick(boss);
assert.equal(boss.sky.quest.progress, 1);
const storm = make(9);
storm.sky.quest.progress = 1;
storm.time = storm.sky.quest.next;
storm.sky.quest.x = storm.b.x;
skyTick(storm);
assert.equal(storm.sky.quest.progress, 0);
skyLand(storm, platform(100, 20, 60, "rod"));
storm.time = storm.sky.quest.next;
skyTick(storm);
assert.equal(storm.sky.quest.progress, 1);
assert.equal(storm.sky.quest.shield, false);
const at = new Date().toISOString();
const seen = Object.fromEntries(worlds.map((_, i) => ["world/" + i, at]));
inherit(v, seen, [1]);
const people = residents(v),
  mini = new Mini();
for (let id = 6; id < 12; id++) {
  mini.start(v, people, undefined, id, 1);
  assert.equal(people.filter((a) => a.away).length, 2);
  assert.equal(mini.active.report.partner, 0);
  assert(mini.tick(v, people, 20));
  assert(!people.some((a) => a.away));
  const before = JSON.stringify(v);
  mini.start(v, people, v.life.reports[0]);
  mini.tick(v, people, 20);
  assert.equal(JSON.stringify(v), before);
}
assert.equal(v.surveyed, 63);
assert.equal(v.life.prizes.length, 12);
const history = journey(g);
worlds.forEach((w, i) => history.log("world/" + i, w.m));
history.finish(v, seen);
const load = (data) => loadTown(JSON.stringify(data), {}, 0, 0, {});
const restored = load(v);
assert.equal(restored.surveyed & restored.relics, 63);
assert.equal(restored.routes[0].steps.length, 20);
assert.equal(restored.life.reports.length, 6);
assert.equal(restored.life.reports[0].partner, 0);
const legacy = fresh();
delete legacy.relics;
delete legacy.surveyed;
legacy.best = 1386;
legacy.seen["world/5"] = at;
assert.equal(load(legacy).best, 1386);
assert.equal(load(legacy).seen["world/5"], at);
assert.equal(load(legacy).relics, 0);
assert.equal(load({ ...legacy, relics: -1, surveyed: 16384 }).surveyed, 0);
const full = new Game({ ...defaults }, 42),
  rec = new Recorder(),
  visits = [],
  peak = {
    platforms: 0,
    items: 0,
    coins: 0,
    enemies: 0,
    events: 0,
    clips: 0,
    frames: 0,
    snapshotBytes: 0,
  };
for (let i = 0; i < 72000 && !full.over; i++) {
  rec.begin(full);
  const u = full.cpu();
  full.step(u, true);
  rec.end(full, u);
  if (visits.at(-1)?.id !== full.sky.id)
    visits.push({ id: full.sky.id, h: full.score });
  const counts = {
    platforms: full.stage.ps.length,
    items: full.a.drops.length,
    coins: full.a.groups.reduce((s, q) => s + q.coins.length, 0),
    enemies: full.sky.enemies.length,
    events: full.sky.log.length,
    clips: rec.clips.length,
    frames: rec.frames.length,
  };
  for (const [k, x] of Object.entries(counts)) peak[k] = Math.max(peak[k], x);
  if (i % 120 === 0)
    peak.snapshotBytes = Math.max(
      peak.snapshotBytes,
      Buffer.byteLength(full.snapshot()),
    );
}
const run = {
  height: full.score,
  over: full.over,
  visits,
  peak,
  won: full.sky.quest.won,
};
console.log(missions.length, run);
assert(!full.over);
assert.equal(new Set(visits.map((a) => a.id)).size, 12);
assert(peak.events <= 48 && peak.clips <= 4 && peak.frames <= 5);
writeFileSync(
  "final-media/old-missions.json",
  JSON.stringify({ missions, run }, null, 2),
);
