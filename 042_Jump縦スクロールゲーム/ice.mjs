import { Game } from "./src/stage.ts";
import { defaults, dt, flight, advance, diff } from "./src/physics.ts";
for (const oldCPU of [true, false])
  for (const seed of [90, 96, 100, 42, 43]) {
    const g = new Game({ ...defaults, actions: 0 }, seed);
    g.legacyIce = oldCPU;
    let ice,
      trace = [],
      chain = [];
    for (let i = 0; i < 15000 && !g.over && g.score < 1230; i++) {
      const u = g.cpu(true),
        old = g.b.x;
      if (g.kind === "ice" && ice) {
        if (Math.abs(old - ice.x) > 180) ice.wrap = true;
        if (Math.sign(u) !== ice.sign && ice.switch === null) {
          ice.switch = +(g.time - g.last).toFixed(3);
        }
        ice.x = old;
      }
      const p = g.step(u, true);
      if (!p) continue;
      if (ice && !ice.next) ice.next = p.kind;
      if (p.kind === "ice") {
        const b = { ...g.b },
          x = b.x,
          q = g.target(true);
        for (let j = 0; j < 200 && Math.abs(b.vx) > 0; j++)
          advance(b, [], 0, g.c);
        ice = {
          at: +g.time.toFixed(3),
          vx: +g.b.vx.toFixed(2),
          brake: +diff(b.x - x).toFixed(2),
          target: q?.kind,
          dx: +diff(q?.x - x).toFixed(2),
          flight: +flight(g.c, q.y - g.b.y, g.b.vy).toFixed(3),
          wrap: false,
          x,
          sign: Math.sign(u),
          switch: null,
        };
        trace.push(ice);
      }
      if (
        (seed === 42 && g.landings >= 13 && g.landings <= 16) ||
        (seed === 43 && g.landings >= 50 && g.landings <= 53)
      )
        chain.push(p.kind);
    }
    console.log(oldCPU, seed, g.over, chain.length ? chain : trace.at(-1));
  }
