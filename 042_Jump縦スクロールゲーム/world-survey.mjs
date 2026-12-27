import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { digest } from "./src/replay.ts";
const discoveries = {};
import { Game, Stage } from "./src/stage.ts";
import { defaults as c, apex, diff, flight, reach } from "./src/physics.ts";
import { worlds, startAt, physics, paths } from "./src/world.ts";
import { kinds } from "./src/catalog.ts";
import { techs } from "./src/action.ts";
for (const [id, w] of worlds.entries()) {
  let passed = 0,
    fail = 0,
    checked = 0,
    hit = 0,
    enemies = 0;
  for (let seed = 42; seed < 52; seed++) {
    const g = new Game(c, seed);
    startAt(g, id, w.m);
    const s = new Stage(seed);
    for (let i = 0; i < 100; i++) {
      const p = s.top,
        q = s.row(c),
        env = physics(g),
        h = q.y - p.y,
        t = flight(env, h);
      checked++;
      if (
        h > apex(env) ||
        Math.abs(diff(q.x - p.x - env.wind * t)) > reach(env, t) + 11 + q.w / 2
      )
        fail++;
    }
    for (let j = 0; j < 15000 && !g.over && g.score < w.m + 1000; j++) {
      const n = g.sky.serial;
      g.step(g.cpu(), true);
      if (g.sky.hurt === g.time) hit++;
      if (g.sky.serial > n)
        enemies += g.sky.log.filter(
          (e) => e.n > n && e.key.startsWith("enemy/"),
        ).length;
    }
    if (g.score >= w.m + 1000) passed++;
    else console.log("failed", seed, g.score, g.over);
  }
  console.log(w.name, { checked, fail, passed, hit, enemies });
}
const counts = {},
  sequences = paths.map(() => 0),
  byTime = [20, 60, 120].map(() => paths.map(() => 0)),
  example = {},
  routeAttempts = paths.map(() => 0);
let failed = 0,
  branches = 0,
  total = 0;
for (let seed = 42; seed < 62; seed++) {
  const g = new Game(c, seed);
  let previous = [];
  for (let i = 0; i < 170; i++) {
    const p = g.stage.row(c);
    const { decorate } = await import("./src/world.ts");
    decorate(g);
    const q = g.stage.ps.find((x) => !x.route && x.base === p.base);
    const k = q?.kind || "normal";
    counts[k] = (counts[k] || 0) + 1;
    previous.push(k);
    total++;
    paths.forEach((path, j) => {
      if (previous.slice(-path.length).join() == path.join()) sequences[j]++;
    });
  }
  for (const mode of [1, 11]) {
    const r = new Game(c, seed),
      inputs = [];
    r.policy = mode;
    for (let j = 0; j < 14400 && !r.over; j++) {
      const n = r.a.serial,
        input = r.cpu(),
        p = r.step(input, true);
      if (inputs.at(-1)?.[0] === input) inputs.at(-1)[1]++;
      else inputs.push([input, 1]);
      if (p?.path !== undefined && p.order === 0) routeAttempts[p.path]++;
      if (r.a.serial > n)
        for (const e of r.a.events.filter((e) => e.id > n)) {
          const i = techs.indexOf(e.name);
          if (i >= 0)
            [20, 60, 120].forEach((t, k) => {
              if (e.time <= t) byTime[k][i]++;
            });
          if (i >= 0 || e.name === "彗星リレー") {
            example[e.name] ??= [seed, mode, e.time.toFixed(2), r.score];
            if (!discoveries[e.name]) {
              const replay = new Game(c, seed);
              replay.policy = mode;
              for (const [axis, n] of inputs)
                for (let k = 0; k < n; k++) replay.step(axis, true);
              assert.equal(digest(replay), digest(r));
              assert(replay.a.events.some((x) => x.name === e.name));
              discoveries[e.name] = {
                seed,
                mode,
                time: e.time,
                height: r.score,
                world: worlds[r.sky.id].id,
                inputs: structuredClone(inputs),
              };
            }
          }
        }
    }
    branches += r.sky.history.length;
    if (r.over) failed++;
  }
}
console.log({
  counts,
  total,
  sequences,
  routeAttempts,
  byTime,
  example,
  failed,
  branches,
});

writeFileSync(
  "sky-discoveries.json",
  JSON.stringify({ version: "0.4.0", hz: 120, discoveries }) + "\n",
);
