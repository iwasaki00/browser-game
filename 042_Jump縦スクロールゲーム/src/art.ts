import { mark, probe } from "./probe.ts";
import { hero, paintFox } from "./sprites.ts";
import { creature, dna } from "./ecology.ts";
import { view } from "./modes.ts";
import { skyEffects } from "./sky-art.ts";
import { scenery, feature, overlaySky, rendering } from "./scenery.ts";
import { colors, fevers, grades, keys, items, techs } from "./action.ts";
export const standard = {
  landing: 10,
  squash: 1,
  sink: 6,
  trail: 7,
  sparks: 30,
  shake: 0,
  pitch: 1,
  fever: 1,
  combo: 1,
  labels: true,
};
export const fx = { ...standard };
export function preset(i: number) {
  const amount = [0.45, 1, 1.55][i];
  Object.assign(fx, standard, {
    landing: Math.round(10 * amount),
    squash: amount,
    sink: 6 * amount,
    trail: Math.round(7 * amount),
    sparks: Math.round(30 * amount),
    fever: amount,
    combo: amount,
  });
}
import { book, kinds } from "./catalog.ts";
import { active } from "./physics.ts";
import { patterns } from "./catalog.ts";
function badge(x: number, y: number, str: string, bg: string, size = 16) {
  ctx.save();
  ctx.font = "900 " + size + "px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const w = Math.ceil(ctx.measureText(str).width) + 10;
  box(x - w / 2, y - size / 2 - 3, w, size + 6, ink);
  box(x - w / 2 + 2, y - size / 2 - 1, w - 4, size + 2, bg);
  ctx.fillStyle = ink;
  ctx.fillText(str, x, y);
  ctx.restore();
}
function line(x: number, y: number, X: number, Y: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(X, Y);
  ctx.stroke();
  ctx.restore();
}
import { W, H, diff, dt, reach, advance } from "./physics.ts";
import type { Platform } from "./physics.ts";
import type { Game } from "./stage.ts";
const ctx = document.querySelector("canvas")!.getContext("2d")!;
const ink = "#22214c";
function box(x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}
function sprite(
  lines: string[],
  x: number,
  y: number,
  size: number,
  palette: Record<string, string>,
) {
  lines.forEach((line, i) =>
    [...line].forEach((v, j) => {
      if (palette[v]) box(x + j * size, y + i * size, size, size, palette[v]);
    }),
  );
}
function island(p: Platform, x: number, y: number, large = false) {
  const w = Math.round(p.w),
    l = x - w / 2;
  const base = book[p.kind][2],
    top = p.kind === "normal" ? "#c1fa45" : "#fff5c9";
  ctx.save();
  if (p.age >= 0) {
    ctx.globalAlpha = 1 - p.age / 0.36;
    y += p.age ** 2 * 530;
  }
  box(l + 4, y, w - 8, 22, ink);
  box(l, y + 4, w, 12, ink);
  for (let j = 0; j < (large ? 8 : 2); j++) {
    const cut = 7 + j * (large ? 6 : 7);
    box(l + cut, y + 14 + j * 5, w - 2 * cut, 9, ink);
    box(
      l + cut + 3,
      y + 13 + j * 5,
      w - 2 * cut - 6,
      7,
      j % 2 ? "#654069" : "#914660",
    );
    for (let k = cut + 6; k < w - cut - 6; k += 13)
      box(l + k, y + 14 + j * 5, 6, 4, (k + j) % 3 ? "#b86055" : "#e58a55");
  }
  box(l + 3, y + 4, w - 6, 9, base);
  box(l + 4, y + 3, w - 8, 4, top);
  for (let k = 6; k < w - 10; k += 14) box(l + k, y + 11, 6, 5, base);
  if (p.kind === "moving")
    for (const d of [-1, 1])
      for (let j = -2; j <= 2; j++)
        box(x + d * (15 - 3 * Math.abs(j)) - 2, y + 7 + 2 * j, 5, 2, ink);
  if (p.kind === "spring")
    sprite(
      ["..##..", ".####.", "##..##", "..##..", ".####."],
      x - 12,
      y + 3,
      4,
      { "#": ink },
    );
  if (p.kind === "crumble")
    for (let j = 0; j < 6; j++) box(x + (j % 3) * 4, y + j * 4, 5, 5, ink);
  ctx.restore();
}
function sky(t: number, cam: number) {
  const g = ctx.createLinearGradient(0, 0, 0, 620);
  ["#3975df", "#47bcfa", "#8ce5ff", "#ffe4a2", "#ff9873"].forEach((v, i) =>
    g.addColorStop(i / 4, v),
  );
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 36; i++) {
    const x = (i * 97) % 360,
      y = (i * 41 + cam * 0.09) % 435;
    box(x, y, 2, 2, "#ffffffaa");
    if (i % 5 === 0) {
      box(x - 3, y, 8, 2, "white");
      box(x, y - 3, 2, 8, "white");
    }
  }
  for (let j = -10; j <= 10; j++) {
    const w = Math.round(Math.sqrt(110 - j * j)) * 4;
    box(285 - w, 350 + j * 4, w * 2, 4, "#fff9c4");
  }
  for (let i = 0; i < fx.landing; i++) {
    const x = ((i * 239 + t * (4 + (i % 3))) % 560) - 110,
      y = ((i * 113 + cam * 0.16) % 470) - 42;
    for (const [dx, dy, w, h] of [
      [0, 0, 120, 10],
      [12, -10, 95, 14],
      [25, -20, 60, 18],
      [36, -28, 30, 12],
      [92, -16, 10, 10],
      [-18, 6, 10, 4],
    ]) {
      box(x + dx, y + dy + 6, w, h, "#bde7ff");
      box(x + dx, y + dy, w, h, "#fff9e6");
    }
  }
  for (let i = 0; i < 3; i++)
    for (let x = 0; x < W; x += 4) {
      const u = x + 50 * i + cam * 0.015;
      const y =
        4 *
        Math.round(
          (395 +
            i * 58 +
            46 * Math.sin(u * 0.027) +
            24 * Math.sin(u * 0.052) +
            4 * Math.sin(x)) /
            4,
        );
      box(x, y, 4, H - y, ["#948ed9", "#6266b5", "#354782"][i]);
      if (i === 0 && y < 382)
        box(x, y, 4, Math.max(4, 376 - y + 8 * Math.sin(x * 0.2)), "#ffdfca");
      if (i > 0 && x % 16 === 0)
        for (let j = 0; j < 6; j++)
          box(
            x - j * 2,
            y - 34 + Math.sin(x) * 14 + j * 7,
            4 + j * 4,
            10,
            i === 1 ? "#6266b5" : "#354782",
          );
    }
  for (let x = -20; x < 390; x += 20) {
    const y = 540 + 60 * Math.sin(x * 0.01) + 25 * Math.cos(x);
    for (let j = 0; j < 10; j++)
      box(x - j * 3, y + j * 9, 6 + j * 6, 14, "#202957");
    box(x - 10, y + 86, 30, 160, "#202957");
  }
}
const letters: Record<string, string> = {
  J: "11111/00011/00011/00011/11011/11011/01110",
  U: "11011/11011/11011/11011/11011/11011/01110",
  M: "10001/11011/11111/11111/10101/10001/10001",
  P: "11110/11001/11001/11110/11000/11000/11000",
  I: "111/010/010/010/010/010/111",
  N: "10001/11001/11001/10101/10011/10011/10001",
  F: "11111/11000/11000/11110/11000/11000/11000",
  T: "11111/11111/00100/00100/00100/00100/00100",
  Y: "10001/10001/01010/00100/00100/00100/00100",
};
function logo(word: string, y: number, s: number) {
  const rows = [...word].map((k) => letters[k].split("/"));
  for (const pass of [2, 1, 0]) {
    let x = (W - s * (rows.reduce((a, r) => a + r[0].length + 1, 0) - 1)) / 2;
    for (const r of rows) {
      r.forEach((line, i) =>
        [...line].forEach((v, j) => {
          const m = pass ? 4 : 0;
          if (v === "1")
            box(
              x + j * s - m,
              y + i * s - m + (pass === 2 ? 6 : 0),
              s + m * 2,
              s + m * 2,
              pass
                ? ink
                : word === "JUMP"
                  ? i < 5
                    ? "#fffdf2"
                    : "#b2ecff"
                  : i < 5
                    ? "#ffea50"
                    : "#ffab27",
            );
        }),
      );
      x += (r[0].length + 1) * s;
    }
  }
}
let facing = 1;
export function draw(g: Game, t: number, home: boolean, flags: string[]) {
  mark("background");
  if (probe.mode === "no-bg") ctx.clearRect(0, 0, W, H);
  else if (home || !g.live) sky(t, home ? 0 : g.cam);
  else {
    scenery(ctx, g, t);
    const variant = dna(g.a.seed, g.sky.id);
    box(
      0,
      0,
      360,
      680,
      variant % 12 === 0
        ? "#e15dff30"
        : ["#00dcc610", "#fcc65612", "#413fc415"][variant % 3],
    );
    for (let i = 0; i < 6; i++)
      box(
        dna(variant, i) % 356,
        ((dna(variant, i + 6) % 680) + t * 8) % 680,
        variant % 12 === 0 ? 4 : 2,
        2,
        "#fffacf99",
      );
  }
  mark("effects");
  const objStart = performance.now();
  if (home) {
    logo("JUMP", 92, 12);
    logo("INFINITY", 196, 7);
    island({ ...g.stage.ps[0], w: 130 }, 180, 372, true);
    for (const [x, y, w] of [
      [23, 327, 72],
      [337, 281, 66],
      [317, 452, 62],
      [47, 481, 64],
    ])
      island({ ...g.stage.ps[0], w }, x, y);
    for (const x of [136, 213, 225]) {
      box(x, 360, 3, 12, "#208653");
      box(x - 3, 357, 9, 6, "white");
      box(x, 358, 3, 4, "#ffad00");
    }
    ctx.save();
    ctx.translate(180, 372 - Math.abs(Math.sin(t * 2)) * 63);
    ctx.scale(1.55, 1.55);
    paintFox(
      ctx,
      g.fox.id,
      Math.sin(t * 4) < 0 ? 7 : 5,
      t,
      0,
      0,
      3,
      1,
      g.fox.gear,
    );
    ctx.restore();
    return;
  }
  const b = g.b,
    Y = (y: number) => H - 100 + g.cam - y,
    c = g.c;
  const ac = g.a,
    F = ac.fever;
  ctx.save();
  if (t - g.last < 0.14 && fx.shake)
    ctx.translate(0, fx.shake * Math.sin(t * 90));
  if (F >= 0 && probe.mode !== "no-fx") {
    if (probe.enabled)
      probe.particles +=
        probe.mode === "stress" ? 400 : Math.ceil(fx.sparks * fx.fever);
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, F === 6 ? "#120743ed" : "#30155cc9");
    bg.addColorStop(1, colors[F] + "42");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    for (
      let i = 0;
      i < (probe.mode === "stress" ? 400 : fx.sparks * fx.fever);
      i++
    )
      box((i * 57) % W, (i * 103 + t * 86) % H, 3, 3, colors[(F + i) % 7]);
  }
  if (probe.mode !== "no-fx" && (g.rocketLeft || b.vy > 850))
    for (let i = 0; i < 16; i++)
      box(i * 23, (i * 76 + t * 630) % H, 2, 48, "#ffffff94");
  for (const v of ac.groups)
    for (const coin of v.coins) {
      const x = coin.x,
        y = Y(coin.y);
      box(x - 6, y - 8, 12, 16, "#863b31");
      box(x - 8, y - 5, 16, 10, "#863b31");
      box(x - 5, y - 6, 10, 12, "#ffcb11");
      box(x - 3, y - 5, 3, 8, "#fff9ad");
    }
  for (const p of ac.drops)
    badge(p.x, Y(p.y), items[p.id][1], colors[keys.indexOf(p.id) % 7], 19);
  for (const p of ac.hazards) badge(p.x, Y(p.y), "✹", "#ff6971", 22);
  if (
    probe.mode !== "no-fx" &&
    fx.trail &&
    (g.combo > 1 || F >= 0 || ac.effects.rainbow)
  ) {
    const tail = ac.trail.slice(
      -Math.max(1, Math.min(fx.trail, F >= 0 ? 12 : g.combo + 1)),
    );
    tail.forEach((p, i) =>
      box(p.x - 5 - i, Y(p.y) - 24, 10 + 2 * i, 17, colors[i % 7] + "ae"),
    );
  }
  if (g.previous) {
    box(0, Y(g.previous), 360, 2, "#fff7aa");
    badge(44, Y(g.previous) - 12, "⚑ 前回", "#ffce55", 12);
  }
  for (const p of g.stage.ps) {
    if (p.exit) {
      line(p.x, Y(p.y), p.exit.x, Y(p.exit.y), "#9246ff");
      badge(p.exit.x, Y(p.exit.y) - 12, "OUT", "#cfbaff", 11);
    }
    if (p.kind === "rocket" && flags.includes("route"))
      line(p.x, Y(p.y), p.x, Y(p.y + c.rocket), "#ff7953");
  }
  g.points.forEach((p, i) => {
    const prev = g.points[i - 1];
    if (prev) line(p.x, Y(p.y) - 24, prev.x, Y(prev.y) - 24, "#ffdf3d");
  });
  if (g.rocketLeft) {
    box(b.x - 35, Y(b.y), 70, 14, "#ff5748");
    box(b.x - 15, Y(b.y) + 14, 30, 25 + Math.sin(t * 60) * 8, "#ffe34c");
    line(g.rocketX, Y(g.rocketY), b.x, Y(b.y), "#fffcba");
  }
  if (flags.includes("route")) {
    ctx.strokeStyle = "#ff3570";
    ctx.lineWidth = 3;
    ctx.beginPath();
    let prev: Platform | undefined;
    for (const p of g.stage.ps.filter((p) => p.route)) {
      if (prev)
        for (const offset of [-W, 0, W]) {
          ctx.moveTo(prev.x + offset, Y(prev.y));
          ctx.lineTo(prev.x + offset + diff(p.x - prev.x), Y(p.y));
        }
      prev = p;
    }
    ctx.stroke();
  }
  if (g.live && g.sky.id >= 6 && g.c.mode !== 5) skyEffects(ctx, g);
  mark("platforms");
  for (const p of g.stage.ps)
    for (const x of [p.x - W, p.x, p.x + W]) {
      if (x < -90 || x > 450) continue;
      const y = Y(p.y),
        k = p.kind;
      if (y < -120 || y > 710) continue;
      if (!active(p, c) && p.age < 0) {
        badge(x, y, k === "secret" ? "?" : "···", "#d4d3fb", 12);
        continue;
      }
      ctx.save();
      if (
        ((k === "vanish" && p.clock % c.period > c.period * 0.55) ||
          (k === "balloon" && p.uses === 2)) &&
        Math.sin(t * 34) > 0
      )
        ctx.globalAlpha = 0.38;
      if (p.wave && t - p.wave < 0.48)
        box(x - p.w / 2 - 4, y - 5, p.w + 8, 33, "#fff990");
      if (feature(ctx, p, x, y, t, badge)) {
        ctx.restore();
        continue;
      }
      island(p, x, y + fx.sink * Math.max(0, 1 - (t - (p.bounce ?? -1)) * 6));
      if (kinds.indexOf(k) > 3 && p.age < 0) {
        if (k === "balloon") {
          ctx.fillStyle = "#ff559b";
          ctx.beginPath();
          ctx.ellipse(x, y + 23, 21, 24, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        badge(
          x,
          y + 10,
          book[k][1] + (k === "note" ? p.tone + 1 : ""),
          book[k][2],
          15,
        );
      }
      if (p.star !== undefined)
        badge(
          x,
          y - 22,
          "★" + ((p.star % 3) + 1),
          g.group === Math.floor(p.star / 3) && g.points.length > p.star % 3
            ? "#ffe132"
            : "#fff9d7",
          12,
        );
      ctx.restore();
      if (flags.includes("hit")) box(x - p.w / 2, Y(p.y), p.w, 2, "red");
    }
  if (flags.includes("path") || flags.includes("area")) {
    const sim = { ...b };
    for (let i = 0; i < 360 && Y(sim.y) < H; i++) {
      advance(sim, [], 0, c);
      if (flags.includes("area")) {
        const r = reach(c, i * dt);
        for (const x of [b.x - W, b.x, b.x + W])
          box(x - r, Y(sim.y), r * 2, 2, "#65ff9330");
      }
      if (i % 6 === 0 && flags.includes("path"))
        box(sim.x, Y(sim.y), 4, 4, ink);
    }
  }
  if (g.sky.id === 5 && g.fox.fish >= 0 && t - g.fox.fishAt < 5) {
    const age = t - g.fox.fishAt;
    creature(
      ctx,
      g.fox.fish,
      400 - age * 88,
      210 + 18 * Math.sin(age * 3),
      t,
      2,
      -1,
    );
  }
  if (g.fox.lost) {
    const l = g.fox.lost,
      y = Y(l.y);
    for (const x of [l.x - 360, l.x, l.x + 360]) {
      paintFox(ctx, l.id, 15, t, x, y, 1.65);
      badge(x, y - 38, "救出", "#ffdf73", 11);
    }
  }
  mark("character");
  if (Math.abs(b.vx) > 10) facing = Math.sign(b.vx);
  const a = g.time - g.last;
  for (const x of [b.x - W, b.x, b.x + W]) {
    if (x < -75 || x > 435) continue;
    if (b.ice > 0)
      for (let n = 1; n <= 7; n++) {
        ctx.globalAlpha = Math.min(1, b.ice * 3) * (1 - n / 8);
        box(
          x - n * b.vx * 0.048,
          Y(b.y) - 18 + Math.sin(t * 18 + n) * 4,
          6,
          3,
          "#9cffff",
        );
      }
    ctx.globalAlpha = 1;
    hero(ctx, g, t, x, Y(b.y), facing);
    if (flags.includes("hit")) box(x - 11, Y(b.y) - 2, 22, 3, "red");
  }
  mark("effects");
  if (g.live) overlaySky(ctx, g, Y, badge);
  rendering.objects = performance.now() - objStart;
  if (
    !view.clean &&
    view.level > 0 &&
    g.points.length &&
    (g.points.length < 3 || t - g.starAt < 2.4)
  ) {
    const path = patterns[g.group % patterns.length];
    box(12, 68, 56, 57, "#202659dd");
    path.forEach((dx, i) => {
      const x = 40 + dx * 0.29,
        y = 114 - 18 * i;
      if (i && i < g.points.length)
        line(x, y, 40 + path[i - 1] * 0.29, y + 18, "#ffda38");
      box(x - 3, y - 3, 6, 6, i < g.points.length ? "#ffda38" : "#a4b5dd");
    });
  }
  ctx.restore();
  if (probe.mode === "no-fx") return;
  const rank = ["C", "B", "A", "S", "SS", "SSS", "MIRACLE"][
    [3, 5, 8, 12, 18, 25].filter((n) => g.combo >= n).length
  ];
  if (view.level === 2 && !view.clean)
    badge(
      180,
      526,
      "+" + g.bonus + " pt　着地 " + g.landings + "　FEVER " + ac.activations,
      "#e0edff",
      11,
    );
  if (!view.clean && view.level > 0 && g.combo > 1) {
    badge(180, 43, rank + "  " + g.combo + " CHAIN", "#ffdb47", 12);
    for (let i = 0; i < 6 * fx.combo; i++)
      box(
        b.x + 31 * Math.cos(t * 5 + i),
        Y(b.y) - 22 + 30 * Math.sin(t * 5 + i),
        5,
        5,
        "#ffff72",
      );
  }
  if (g.melody && a < 0.8) badge(b.x, Y(b.y) - 60 - a * 35, "♫", "#ffde48");
  if (g.danger) box(0, H - 9, W, 9, "#ff4560");
  if (t - g.starAt < 1.3 || t - g.saveAt < 1.3 || t - g.flagAt < 1.3)
    for (let i = 0; i < 32; i++)
      box(
        (i * 79) % 360,
        (t * 180 + i * 103) % 680,
        5,
        9,
        i % 2 ? "#ffdd45" : "#fff",
      );
  if (!view.clean) {
    box(84, 67, 192, 10, ink);
    box(
      86,
      69,
      Math.round(
        188 *
          clamp01(
            F >= 0 ? (ac.finish - t) / c.duration : ac.charge / c.threshold,
          ),
      ),
      6,
      F >= 0 ? colors[F] : "#ffb532",
    );
    badge(
      180,
      86,
      F >= 0
        ? fevers[F] + " FEVER"
        : "FEVER  " + Math.floor((ac.charge / c.threshold) * 100) + "%",
      "#fff8d6",
      11,
    );
    if (view.level > 0) badge(310, 82, "● " + ac.coins, "#ffdd49", 12);
  }
  if (!view.clean && t - ac.glowAt < 1.3) {
    const technique = techs.indexOf(ac.glow);
    badge(
      180,
      116,
      ac.glow,
      technique >= 0 ? colors[technique] : "#fff5b0",
      15,
    );
    if (technique >= 0 || ac.fusion >= 0) {
      const radius = 30 + Math.min(60, 80 * (t - ac.glowAt));
      for (let i = 0; i < Math.min(24, fx.sparks); i++) {
        const angle = i * 2.4 + t * (technique + 2);
        box(
          b.x + radius * Math.cos(angle),
          Y(b.y) - 18 + radius * Math.sin(angle),
          4,
          4,
          colors[(i + technique + 7) % 7],
        );
      }
    }
  } else if (!view.clean && t < g.until)
    badge(180, 116, g.message, "#fff0a6", 13);
  if (!view.clean && view.level > 0 && ac.grade >= 0 && fx.labels && a < 0.55)
    badge(
      Math.max(62, Math.min(298, g.fx)),
      Math.min(630, Y(g.fy) - 42 - 42 * a),
      grades[ac.grade] + (ac.streak > 1 ? " ×" + ac.streak : ""),
      colors[ac.grade + 1],
      13,
    );
  if (!view.clean && view.level > 0 && t - ac.coinAt < 0.48)
    badge(180, 602, "AIR LINK ×" + ac.link, "#ffe675", 12);
  const buffs = keys
    .filter((k) => ac.effects[k])
    .map((k) => items[k][1] + Math.ceil(ac.effects[k]! - t));
  if (buffs.length) badge(180, 144, buffs.join("  "), "#bafaff", 12);
  if (ac.effects.jet) {
    box(b.x - 10, Y(b.y) + 2, 20, 12 + 6 * Math.sin(t * 40), "#ff7238");
    box(b.x - 6, Y(b.y), 12, 10, "#fff389");
  }
  if (ac.effects.chute) {
    ctx.beginPath();
    ctx.arc(b.x, Y(b.y) - 55, 26, Math.PI, 2 * Math.PI);
    ctx.fillStyle = "#ffdf83";
    ctx.fill();
    for (const d of [-1, 1])
      line(b.x + d * 26, Y(b.y) - 55, b.x, Y(b.y) - 22, ink);
  }
  if (ac.effects.bubble) {
    ctx.beginPath();
    ctx.arc(b.x, Y(b.y) - 20, 32, 0, Math.PI * 2);
    ctx.strokeStyle = "#c6faff";
    ctx.stroke();
  }
  if (ac.grade === 0 || ac.grade === 3)
    for (let i = 0; i < fx.landing && a < 0.34; i++)
      box(
        g.fx + Math.sin(i * 5) * 140 * a,
        Y(g.fy) - i * 9 * a,
        4,
        5,
        ac.grade === 0 ? "#ffe438" : "#ff6091",
      );
  if (a < 0.32)
    for (let i = 0; i < 10; i++) {
      const boost = g.kind === "spring";
      box(
        g.fx + (i - 4.5) * (4 + a * 55),
        Y(g.fy) - Math.sin(a * 10) * ((i % 3) + 1) * (boost ? 22 : 7),
        5,
        5,
        boost ? "#fff247" : "white",
      );
    }
}

function clamp01(x: number) {
  return Math.max(0, Math.min(1, x));
}
