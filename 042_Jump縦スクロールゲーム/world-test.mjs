import assert from "node:assert/strict";
import { Game, platform } from "./src/stage.ts";
import { defaults as c, advance, body, dt } from "./src/physics.ts";
import { take, before } from "./src/action.ts";
import { discover, replay, digest } from "./src/replay.ts";
import {
  worlds,
  zone,
  change,
  startAt,
  updateWorld,
  physics,
  event,
  gateRow,
  beast,
  spawnEnemy,
  islandRow,
  trail,
  paths,
} from "./src/world.ts";
assert.equal(new Set(worlds.map((w) => w.id)).size, 20);
for (let i = 0; i < 1000000; i += 37) assert(worlds[zone(i)]);
for (const [i, w] of worlds.entries()) {
  assert.equal(zone(w.m), i);
  assert(w.kinds.length && w.notes.length && w.palette.length === 5);
  if (!i) continue;
  const g = new Game(c, 42);
  startAt(g, zone(w.m - 5), w.m - 5, false);
  let crossed = false;
  for (let j = 0; j < 440 && !g.over; j++) {
    const gravity = physics(g).gravity;
    g.step(g.cpu(), true);
    assert(Math.abs(gravity - physics(g).gravity) < 3);
    if (g.sky.id === i && g.sky.mix < 1) crossed = true;
  }
  assert(crossed && !g.over && g.sky.id === i && g.sky.mix === 1);
}
function clean() {
  const g = new Game({ ...c }, 42);
  g.stage.ps = [];
  g.stage.top = platform(0, 9999, 70);
  g.a.groups = [];
  g.a.drops = [];
  g.sky.enemies = [];
  return g;
}
for (const [j, input] of [0, 0.36, 0.72, -0.36].entries()) {
  const g = clean(),
    p = g.stage.add(platform(180, 130, 76));
  gateRow(g, p);
  const snapshot = g.snapshot();
  let inputs = [];
  for (let i = 0; i < 120; i++) {
    g.step(input);
    inputs.push(input);
  }
  assert.equal(g.sky.id, [0, 3, 4, 5][j]);
  assert.equal(g.sky.history.length, j ? 1 : 0);
  const clone = Game.restore(snapshot);
  inputs.forEach((u) => clone.step(u));
  assert.equal(digest(g), digest(clone));
}
for (const k of [
  "vine",
  "petal",
  "mist",
  "draft",
  "icicle",
  "foam",
  "shoal",
  "portal",
]) {
  const p = platform(180, 20, 64, k),
    b = { ...body(), y: 55, vy: -9000 };
  assert.equal(advance(b, [p], 0, c), p);
  if (["petal", "foam", "icicle"].includes(k)) assert.equal(p.age, 0);
  if (["vine", "shoal"].includes(k)) assert.notEqual(p.x, 180);
  if (k === "mist") assert(p.y > 20);
  if (k === "draft") assert(b.vy > c.jump);
}
for (let id = 0; id < 7; id++) {
  const g = clean();
  assert(event(g, id));
  assert(!event(g, (id + 1) % 7));
  const base = physics(g);
  g.time = 2.1;
  updateWorld(g);
  g.time = 4;
  updateWorld(g);
  assert.equal(g.sky.event, id);
  if (!id) assert(physics(g).wind > base.wind);
  if (id === 1) assert(physics(g).gravity < base.gravity);
  if (id === 2) assert(g.a.groups.length > 0);
  if (id === 6) assert(g.a.music.length > 0);
  g.time = 11.5;
  updateWorld(g);
  assert.equal(g.sky.event, -1);
  assert.equal(physics(g).gravity, base.gravity);
  assert.equal(physics(g).wind, base.wind);
  assert(!event(g, 2));
  g.time = 24;
  assert(event(g, 2));
}
for (let i = 0; i < 2; i++) {
  const g = clean();
  beast(g, i, i ? 180 : 146, 110);
  let hit = false,
    ride = false;
  for (let j = 0; j < 350; j++) {
    const h = g.step(0);
    if (h?.actor === i) {
      hit = true;
      if (i) assert(g.b.vy > c.jump);
    }
    if (g.sky.ride > 0) ride = true;
  }
  assert(hit);
  if (!i) {
    assert(ride && !g.sky.ride);
    assert(g.stage.ps.some((p) => p.actor === undefined && p.y > 250));
  }
}
for (let i = 0; i < 3; i++) {
  const g = clean();
  for (let j = 0; j < (i === 2 ? 3 : 1); j++)
    islandRow(g, platform(0, 130 * (j + 1), 78), i, j, 180);
  const normal = g.stage.add(platform(180, i === 2 ? 515 : 280, 85));
  let returned = false;
  for (let j = 0; j < 620; j++) {
    const h = g.step(0);
    if (h === normal) returned = true;
  }
  assert(returned && g.sky.lastIsland === i);
  if (i === 2) assert.equal(g.notes.length, 3);
}
for (const k of ["none", "shield", "ghost", "thunder", "fusion", "stop"]) {
  const g = clean();
  spawnEnemy(g, 0, 180, 26);
  updateWorld(g);
  assert.equal(g.sky.hurt, -5);
  const e = g.sky.enemies[0];
  e.age = 2;
  if (k === "fusion") {
    take(g, "bubble");
    take(g, "thunder");
    spawnEnemy(g, 0, 180, 26);
  } else if (k !== "none") take(g, k);
  updateWorld(g);
  if (k === "none") assert.equal(g.b.vy, -320);
  if (k === "shield") assert(!g.a.effects.shield && g.b.vy === 720);
  if (k === "ghost") assert(g.sky.enemies.length && g.b.vy === 720);
  if (k === "thunder" || k === "fusion") assert(!g.sky.enemies.length);
  if (k === "stop") assert.equal(e.age, 2);
}
for (const same of [false, true]) {
  const g = clean();
  take(g, "magnet");
  take(g, "jet", 11);
  g.time = 2;
  before(g);
  take(g, "jet", same ? 11 : 12);
  assert.equal(g.sky.relayDone, same ? 0 : 1);
}
for (let id = 0; id < 6; id++) {
  const g = clean();
  let y = 0;
  paths[id].forEach((kind, n) => {
    y += id === 1 && n ? 235 : 130;
    trail(g, platform(42, y, 80), id, n, id === 0 ? (n ? 310 : 56) : 180);
  });
  if (id === 1) {
    g.b.y = 535;
    g.cam = 240;
    g.b.vy = -750;
    g.stage.ps = g.stage.ps.filter((p) => p.order !== 0);
  }
  if (id === 5) {
    g.cam = 205;
    g.b.y = 310;
    g.b.vy = -760;
    g.stage.ps = g.stage.ps.filter((p) => p.order !== 1);
    g.b.x += 42;
  }
  for (let j = 0; j < 900 && !g.over && !g.a.techniques[id]; j++)
    g.step(id === 0 ? 1 : 0);
  assert(g.a.techniques[id], String(id));
}
for (let i = 8; i < 13; i++) {
  const d = discover(c, 42, i, 20, 5, 3000);
  assert(d.clip);
  assert.equal(digest(replay(d.clip)), d.clip.end);
}
console.log(
  "worlds, gates, boundary, platforms, events, encounters, islands, enemies, relay, 6 controlled techniques, 5 discovery replays OK",
);
