import assert from "node:assert/strict";
import { Game, platform } from "./src/stage.ts";
import { advance, body, defaults as c, dt } from "./src/physics.ts";
import {
  grade,
  route,
  collect,
  after,
  before,
  earn,
  ignite,
  take,
  keys,
  pairs,
  items,
  award,
} from "./src/action.ts";
import { discover, Recorder, digest, replay } from "./src/replay.ts";
const make = () => new Game({ ...c }, 42, "normal");
for (let id = 0; id < 7; id++) {
  const g = make();
  ignite(g, id);
  const p = platform(180, 0, 80);
  p.star = 0;
  g.land(p);
  if (id === 0 || id === 2) assert(g.b.vy > c.jump);
  if (id === 1) assert.equal(g.bonus, 48);
  if (id === 3) assert.equal(g.a.music.length, 3);
  if (id === 4) {
    g.over = true;
    after(g);
    assert(!g.over);
    g.over = true;
    after(g);
    assert(g.over);
  }
  if (id === 5) {
    g.a.groups = [{ id: 1, coins: [{ x: 290, y: 20 }] }];
    collect(g);
    assert.equal(g.a.coins, 2);
  }
  if (id === 6) assert.equal(g.bonus, 105);
}
pairs.forEach(([one, two], id) => {
  const g = make();
  take(g, two);
  take(g, one);
  g.a.hazards.push({ x: 245, y: 0 });
  before(g);
  if (id === 0) assert.equal(g.b.vy, 1050);
  if (id === 1) assert.equal(g.a.hazards.length, 0);
  if (id === 2) {
    for (let i = 0; i < 30; i++) g.step(1);
    assert(g.b.vx > c.speed * 1.3);
  }
  if (id === 3) {
    g.a.groups = [{ id: 0, coins: [{ x: 15, y: 20 }] }];
    collect(g);
    assert.equal(g.bonus, 20);
  }
  if (id === 4) {
    award(g, 10);
    assert.equal(g.bonus, 30);
  }
});
for (const [x, r] of [
  [0, 0],
  [10, 0],
  [10.1, 1],
  [24, 1],
  [24.1, 2],
  [42.5, 3],
  [50, 3],
  [50.01, 4],
])
  assert.equal(grade(x, 78, c), r);
for (const offset of [49, 51]) {
  const b = { ...body(), y: 30, vy: -9000, x: 180 + offset };
  const hit = advance(b, [platform(180, 0, 78)], 0, c);
  assert.equal(!!hit, offset === 49);
  if (hit) assert.equal(grade(b.contact, 78, c), 3);
}
for (let i = 0; i < 7; i++) {
  const g = make();
  for (let k = 0; k < 14; k++) earn(g, i, 1);
  earn(g, i, 100);
  assert.equal(g.a.fever, i);
  earn(g, 0, 400);
  assert.equal(g.a.charge, 0);
  g.time = 8;
  before(g);
  assert.equal(g.a.fever, -1);
  earn(g, i, 100);
  assert.equal(g.a.fever, -1);
  g.time = 10;
  earn(g, 0, 100);
  assert.equal(g.a.fever, 0);
  const p = make(),
    q = { x: 302, y: 115 },
    r = route(c, p.b, q, i);
  p.a.groups = [{ id: i, type: i, coins: r.coins }];
  assert.equal(r.coins.length, 5);
  for (const u of r.controls) {
    advance(p.b, [], u, c);
    collect(p);
  }
  assert.equal(p.a.complete, 1);
  assert.equal(p.a.maxLink, 5);
}
for (const k of keys) {
  const g = make(),
    a = g.a;
  if (k === "thunder") a.hazards = [{ x: 180, y: 0 }];
  assert(take(g, k));
  assert(!take(g, k));
  if (k === "jet" || k === "bubble") {
    g.step(0);
    assert(g.b.vy > 200);
  }
  if (k === "chute") {
    g.b.vy = -700;
    g.step(0);
    assert(g.b.vy > -200);
  }
  if (k === "magnet") {
    a.groups = [{ id: 0, coins: [{ x: 280, y: 0 }] }];
    collect(g);
    assert.equal(a.coins, 1);
  }
  if (k === "wing") {
    g.step(1);
    assert(g.b.vx > c.accel * dt);
  }
  if (k === "rainbow") assert(g.b.vy > c.jump);
  if (k === "ghost" || k === "shield") {
    a.hazards = [{ x: 180, y: 0 }];
    g.step(0);
    assert(g.b.vy > 0);
    if (k === "shield") assert(!a.effects.shield);
  }
  if (k === "stop") {
    const p = g.stage.ps[1];
    p.kind = "moving";
    g.step(0);
    assert.equal(p.phase, 0);
    assert(g.b.y > 0);
  }
  if (k === "double") {
    award(g, 10);
    assert.equal(g.bonus, 20);
  }
  if (k === "thunder") assert.equal(a.hazards.length, 0);
  if (k === "rewind") {
    a.groups = [{ id: 0, coins: [{ x: 180, y: 20 }] }];
    collect(g);
    g.over = true;
    after(g);
    assert(!g.over);
    g.over = true;
    after(g);
    assert(g.over);
    assert.equal(a.coins, 1);
    assert.equal(a.undo, 1);
  }
  g.time = 30;
  before(g);
  assert(!a.effects[k]);
}
pairs.forEach(([x, y], i) => {
  const g = make();
  take(g, x);
  take(g, y);
  assert.equal(g.a.fusion, i);
  assert.equal(g.a.fusions[i], 1);
  g.time = Math.min(items[x][2], items[y][2]);
  before(g);
  assert.equal(g.a.fusion, -1);
});
const seq = [
  ["ice", "rocket"],
  ["rebound"],
  ["vanish", "secret", "warp"],
  Array(5).fill("note"),
  ["grow", "split", "copy"],
  ["normal"],
];
seq.forEach((ks, i) => {
  const g = make();
  for (const k of ks) {
    g.danger = i === 5;
    g.b.contact = i === 5 ? 48 : 0;
    g.b.vx = 85;
    g.b.impact = 1010;
    g.land(platform(180, 0, 78, k));
  }
  if (i === 1) {
    g.b.y = 360;
    after(g);
  }
  assert.equal(g.a.techniques[i], 1, i + " technique");
});
const music = make();
for (let i = 0; i < 3; i++) {
  const p = platform(180, 0, 80, "note");
  p.star = i;
  p.tone = i;
  music.land(p);
  music.time++;
}
assert.equal(music.a.echoes[0].length, 6);
assert(music.a.echoes[0].every((e) => e.d > 0));
const rec = new Recorder(),
  run = new Game(c, 42);
for (let i = 0; i < 2400 && !run.over; i++) {
  rec.begin(run);
  const u = run.cpu(true);
  run.step(u, true);
  rec.end(run, u);
}
rec.flush(run);
assert(rec.clips.length);
for (const clip of rec.clips) assert.equal(digest(replay(clip)), clip.end);
console.log(
  "boundary, 7 FEVER, 7 AIR LINK, 12 items, 5 fusion, 6 techniques, echo, replay OK",
);
for (let i = 0; i < 8; i++) {
  const d = discover(c, 42, i);
  console.log(i, d.score, d.reason, d.clip?.name, d.clip?.at, d.over);
  assert(d.clip);
  assert.equal(digest(replay(d.clip)), d.clip.end);
}
