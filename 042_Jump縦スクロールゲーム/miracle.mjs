import assert from "node:assert/strict";
import {
  defaults as base,
  advance,
  body,
  active,
  dt,
  apex,
} from "./src/physics.ts";
import { Game, platform, Stage } from "./src/stage.ts";
import { scale, kinds, stars, book, metrics } from "./src/catalog.ts";
const c = { ...base, actions: 0 };
const make = (k) => new Game(c, 42, k);
function contact(k, dx = 0, v = 720) {
  const g = make(k),
    p = g.stage.ps[1];
  g.stage.ps = [p];
  Object.assign(g.b, { x: p.x + dx, y: p.y + 1, vy: -v });
  assert.equal(g.step(0), p, k);
  return [g, p];
}
const [van, pv] = contact("vanish");
pv.clock = c.period * 0.8;
assert(!active(pv, c));
pv.clock = c.period;
assert(active(pv, c));
const ice = contact("ice")[0];
ice.b.vx = 200;
ice.step(0);
assert(ice.b.vx > 195);
assert(contact("trampoline")[0].b.vy > contact("trampoline", 40)[0].b.vy);
function forty() {
  return 40;
}
const [warp, wp] = contact("warp");
assert.equal(warp.b.y, wp.exit.y);
assert.equal(wp.age, 0);
const orbit = make("orbit"),
  op = orbit.stage.ps[1];
assert.equal(orbit.stage.ps.filter((p) => p.kind === "orbit").length, 2);
Object.assign(orbit.b, { x: op.x, y: op.y + 12, vy: -9000 });
assert.equal(orbit.step(0), op);
const chain = make("chain"),
  q = chain.stage.ps[1];
chain.land(q);
const width = chain.stage.ps[0].w;
assert(width > 110);
chain.land(q);
assert.equal(width, chain.stage.ps[0].w);
const [rocket, rp] = contact("rocket");
for (let i = 0; i < 56; i++) rocket.step(0);
assert.equal(rocket.b.y, rp.y + 420);
assert.equal(rocket.b.vy, c.jump);
assert(
  rocket.stage.ps.some((p) => p.y > rocket.b.y && p.y - rocket.b.y <= apex(c)),
);
assert(contact("secret")[1].visible);
const [save, sp] = contact("rebound", 0, 9000);
assert.equal(save.b.vy, c.jump * 1.85);
for (let i = 0; i < 135; i++) save.step(0);
assert.equal(save.saves, 1);
assert(save.rise > 735);
save.land(sp);
assert.equal(save.rescue, null);
const [ball, bp] = contact("balloon");
for (let i = 2; i <= 3; i++) {
  Object.assign(ball.b, { x: bp.x, y: bp.y + 1, vy: -700 });
  assert.equal(ball.step(0), bp);
  assert.equal(bp.age >= 0, i === 3);
}
assert(bp.y > bp.base);
assert(contact("seesaw", -30)[0].b.vx < 0 && contact("seesaw", 30)[0].b.vx > 0);
const split = contact("split")[0];
assert.equal(split.stage.ps.filter((p) => p.w === 38).length, 2);
const [grow, gp] = contact("grow");
for (let i = 0; i < 1000; i++) grow.step(0);
assert.equal(gp.w, 136);
const copy = make("copy");
copy.stage.ps = [copy.stage.ps[1]];
for (let i = 0; i < 12; i++) copy.land(copy.stage.ps.at(-1));
assert.equal(copy.stage.ps.length, 4);
assert.equal(contact("roulette")[0].choice, contact("roulette")[0].choice);
for (const seq of [
  ["note", "note", "note"],
  ["spring", "trampoline", "rocket"],
  ["rebound", "warp", "spring"],
  ["orbit", "chain", "copy"],
]) {
  const g = make(seq),
    hits = [];
  for (let i = 0; i < 900 && hits.length < 3; i++) {
    const p = g.step(g.cpu(), true);
    if (p) hits.push(p.kind);
  }
  assert.deepEqual(hits, seq);
  assert.equal(g.bonus, 250);
  if (seq[0] === "note")
    assert.deepEqual(
      g.notes.map((n) => n.hz),
      scale.slice(0, 3),
    );
  const clone = Game.restore(g.snapshot());
  for (let i = 0; i < 420; i++) {
    clone.step(0.4);
    g.step(0.4);
  }
  assert.equal(clone.snapshot(), g.snapshot());
}
for (let id = 0; id < stars.length; id++) {
  const g = make(["note", "note", "note"]),
    ps = g.stage.ps.slice(1, 4);
  ps.forEach((p, i) => (p.star = id * 3 + i));
  g.land(ps[2]);
  assert.equal(g.found.length, 0);
  ps.forEach((p) => g.land(p));
  assert.deepEqual(g.found, [id]);
  for (let i = 0; i < 100; i++) g.land(ps[0]);
  assert.equal(g.notes.length, 64);
}
console.log("mechanics OK", save.rise);
const counts = metrics(),
  aims = {},
  ok = {};
let success = 0,
  dead = 0,
  example = "",
  maxPlatforms = 0;
for (const k of kinds) aims[k] = ok[k] = 0;
for (let seed = 42; seed < 142; seed++) {
  const s = new Stage(seed);
  for (let i = 0; i < 100; i++) s.row(c);
  for (const p of s.ps.slice(1)) counts[p.kind].seen++;
  const g = new Game(c, seed);
  let target = g.target(true),
    recent = [];
  for (let i = 0; i < 26000 && !g.over && g.b.y < s.top.y; i++) {
    const p = g.step(g.cpu(true), true);
    if (p) {
      if (target) {
        aims[target.kind]++;
        if (target === p) ok[target.kind]++;
      }
      recent.push(p.kind);
      recent = recent.slice(-4);
      if (!example && g.combo >= 4 && recent.includes("rocket"))
        example = [seed, g.landings, ...recent].join(" ");
      target = g.target(true);
    }
  }
  if (g.over) {
    dead++;
    if (target) aims[target.kind]++;
  }
  if (g.b.y >= s.top.y) success++;
  for (const k of kinds) counts[k].cpu += g.stage.stats[k].cpu;
}
console.log({ success, dead, example });
// actions: 0 uses the original 20-type generator. World fixtures run in world-test.mjs.
const legacyKinds = kinds.slice(0, 20);
assert.equal(kinds[20], "vine");
for (const k of legacyKinds)
  console.log(
    "|" +
      [
        book[k][0],
        counts[k].seen,
        counts[k].cpu,
        ok[k] + "/" + aims[k],
        ((100 * ok[k]) / aims[k]).toFixed(1) + "%",
      ].join("|") +
      "|",
  );
const g = make();
for (let i = 0; i < 10000; i++) g.step(g.cpu(), true);
global.gc();
const heap = process.memoryUsage().heapUsed,
  t = performance.now();
for (let i = 0; i < 500000; i++) {
  g.step(g.cpu(), true);
  maxPlatforms = Math.max(maxPlatforms, g.stage.ps.length);
}
const cost = performance.now() - t;
global.gc();
console.log({
  maxPlatforms,
  heap,
  after: process.memoryUsage().heapUsed,
  cost,
  score: g.score,
  over: g.over,
});
assert(!g.over && maxPlatforms < 80 && g.score > 50000);
for (const k of legacyKinds) assert(ok[k] > 0, k);
const bottom = make("rebound");
bottom.cam = 200;
bottom.b.y = 300;
bottom.b.vy = -780;
bottom.stage.ps = bottom.stage.ps.slice(1, 2);
for (let i = 0; i < 80; i++) bottom.step(0);
assert.equal(bottom.saves, 1);
const r = contact("warp")[0];
for (let i = 0; i < 200; i++) r.step(0);
assert.equal(r.stage.stats.warp.hits, 1);
const shots = make(["note", "note", "note"]);
shots.land(shots.stage.ps[1]);
shots.land(shots.stage.ps[2]);
assert.equal(shots.bonus, 100);
shots.land(shots.stage.ps[1]);
assert.equal(shots.combo, 0);
assert.equal(shots.bonus, 100);
const snap = make("moving");
for (let i = 0; i < 400; i++) snap.step(snap.cpu());
const restored = Game.restore(snap.snapshot());
for (let i = 0; i < 480; i++) {
  snap.step(snap.cpu());
  restored.step(restored.cpu());
}
assert.equal(snap.snapshot(), restored.snapshot());
