import assert from "node:assert/strict";
import {
  advance,
  defaults as base,
  body,
  apex,
  wrap,
  dt,
} from "./src/physics.ts";
import { Stage, Game, audit, platform } from "./src/stage.ts";
const c = { ...base, actions: 0 };
const b = body();
b.vy = c.jump;
for (let i = 0; i < 72; i++) advance(b, [platform(180, 100, 70)], 0, c);
assert.equal(b.y, apex(c));
assert.equal(b.y, 216);
assert.equal(wrap(-1), 359);
assert.equal(wrap(365), 5);
for (const kind of ["normal", "spring", "moving", "crumble"]) {
  const p = platform(355, 0, 60, kind);
  const f = { x: 3, y: 32, vx: 0, vy: -9000 };
  assert.equal(advance(f, [p], 0, c), p);
  assert.equal(f.vy, kind === "spring" ? 1.48 * c.jump : c.jump);
  if (kind === "moving") assert.notEqual(p.x, 355);
  if (kind === "crumble")
    assert.equal(advance({ ...f, y: 1, vy: -500 }, [p], 0, c), undefined);
}
assert.equal(
  advance({ ...body(), y: 15, vy: -6000 }, [platform(0, 0, 50)], 0, c),
  undefined,
);
const route = (seed) => {
  const s = new Stage(seed);
  for (let i = 0; i < 100; i++) s.row(c);
  return s.ps;
};
assert.deepEqual(route(72), route(72));
assert.notDeepEqual(route(71), route(72));
const g = new Game(c, 2);
let cam = 0;
for (let i = 0; i < 5 / dt; i++) {
  g.step(1);
  assert(g.cam >= cam);
  cam = g.cam;
}
assert(g.over);
assert.equal(g.score, 41);
assert.equal(new Game(c, 2).score, 0);
const result = audit(c, 42, 100, 100);
console.log(result);
assert.deepEqual(result, {
  n: 100,
  checked: 10000,
  unreachable: 0,
  failed: 0,
  success: 100,
  cpuFail: 0,
});
console.log("Physics, replay and stage checks OK");
