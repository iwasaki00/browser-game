import type { Game } from "./stage.ts";
import { worlds, climates, times, festivals, islands } from "./world.ts";
import type { Platform } from "./physics.ts";
import { view } from "./modes.ts";
import { cosmos, motion } from "./cosmos.ts";
import { skyTile, specialArt, skyEffects } from "./sky-art.ts";
import { objective } from "./adventure.ts";
type C = CanvasRenderingContext2D;
export const rendering = {
  quality: 3,
  level: 1,
  layers: [0, 0, 0],
  objects: 0,
  last: 0,
  slow: 0,
  fast: 0,
};
export const tileCount = () => cache.size;
const cache = new Map<number, HTMLCanvasElement>();
export function adapt(ms: number, t: number) {
  const r = rendering;
  if (r.quality !== 3) {
    r.level = r.quality;
    return;
  }
  r.slow = ms > 22 ? r.slow + 1 : Math.max(0, r.slow - 1);
  r.fast = ms < 18 ? r.fast + 1 : 0;
  if (t - r.last > 7000 && (r.slow > 60 || r.fast > 300)) {
    r.level = Math.max(0, Math.min(2, r.level + (r.slow > 60 ? -1 : 1)));
    r.last = t;
    r.slow = r.fast = 0;
  }
}
function rect(c: C, x: number, y: number, w: number, h: number, color: string) {
  c.fillStyle = color;
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
function oval(c: C, x: number, y: number, w: number, h: number, color: string) {
  for (let j = -h; j <= h; j += 3) {
    const half = w * Math.sqrt(Math.max(0, 1 - (j / h) ** 2));
    rect(c, x - half, y + j, 2 * half, 3, color);
  }
}
function cloud(c: C, x: number, y: number, size: number, color: string) {
  for (const [dx, dy, r] of [
    [0, 0, 30],
    [27, -9, 35],
    [57, 0, 32],
    [79, 4, 16],
  ])
    oval(
      c,
      x + dx * size,
      y + dy * size,
      r * size,
      Math.ceil(r * size * 0.61),
      color,
    );
}
function fish(c: C, x: number, y: number, k: number, col: string) {
  oval(c, x, y, 9 * k, 5 * k, col);
  for (let i = 0; i < 4; i++)
    rect(c, x - (9 + i) * k, y - i * k, 2 * k, (2 * i + 1) * k, col);
  rect(c, x + 4 * k, y - k, 2 * k, 2 * k, "#164171");
}
function tile(id: number, l: number) {
  const key = id * 3 + l;
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  if (cache.size >= 6) cache.delete(cache.keys().next().value!);
  const canvas = document.createElement("canvas");
  canvas.width = 360;
  canvas.height = 680;
  const c = canvas.getContext("2d")!,
    p = worlds[id].palette;
  const b = (x: number, y: number, w: number, h: number, color: string) =>
    rect(c, x, y, w, h, color);
  if (!l) {
    const g = c.createLinearGradient(0, 0, 0, 680);
    p.slice(0, 3).forEach((v, i) => g.addColorStop(i / 2, v));
    c.fillStyle = g;
    c.fillRect(0, 0, 360, 680);
    if (id === 6) {
      for (let j = 70; j >= 0; j -= 10)
        oval(c, 252, 214, j + 6, j + 6, "#ffdd5830");
      oval(c, 252, 214, 54, 54, "#fff9ab");
      for (let j = 0; j < 6; j++)
        b(174, 225 + j * 8, 150, 2 + j / 2, "#ff946e");
    } else if (id < 12) oval(c, 275, 180, 47, 47, "#fffcd475");
    for (let i = 0; i < 18; i++)
      b((i * 73) % 360, 20 + ((i * 119) % 640), 3, 3, "#ffffff88");
  } else if (id >= 12) {
    cosmos(c, id, l);
  } else if (id >= 8) {
    skyTile(c, id, l, p);
  } else if (id === 6) {
    for (let i = 0; i < 4; i++) {
      const x = i % 2 ? 313 : 34,
        y = 70 + 165 * i;
      if (l === 1) {
        cloud(c, x - 42, y, 1.9, "#fc9b70");
        cloud(c, x - 31, y + 12, 1.8, "#b94e67");
        for (let j = 0; j < 9; j++)
          b(x - 16 + j * 11, y + 38 + (j % 3) * 4, 39, 3, "#ffe490");
      } else {
        for (let j = 0; j < 16; j++)
          b(x - 64 + j * 4, y + j * 4, 128 - j * 8, 4, p[4]);
        b(x - 62, y - 4, 124, 5, "#ffb358");
        b(x - 6, y - 49, 12, 47, "#593058");
        for (let k = 0; k < 4; k++)
          for (let j = 0; j < 10; j++)
            b(
              x + j * 3 * Math.cos(0.5 + k * 1.57),
              y - 46 + j * 3 * Math.sin(0.5 + k * 1.57),
              6,
              6,
              "#562651",
            );
        b(x - 2, y - 47, 6, 6, "#fff5a3");
      }
    }
  } else if (id === 7) {
    for (let i = 0; i < 3; i++) {
      const x = l === 1 ? 78 + (i % 2) * 130 : i % 2 ? 292 : -14,
        y = i * 222 + 22;
      if (l === 1) cloud(c, x - 42, y + 154, 1.85, "#acdadd");
      for (const dx of [0, 63]) {
        for (let j = 0; j < 8; j++) {
          b(x + dx, y + 22 + j * 16, 21, 15, p[4]);
          b(x + dx + 2, y + 22 + j * 16, 11, 15, p[3]);
          b(x + dx + 2, y + 22 + j * 16, 3, 15, "#f8df9b");
        }
        b(x + dx - 5, y + 12, 31, 12, p[4]);
        b(x + dx - 4, y + 12, 30, 4, "#fcd488");
      }
      for (let j = 0; j < 7; j++)
        b(
          x - 15 + j * 7,
          y + 12 - j * 5,
          113 - j * 14,
          6,
          j === 0 ? "#ffe28c" : p[4],
        );
      b(x - 11, y + 150, 106, 13, p[4]);
      b(x - 11, y + 149, 106, 5, p[3]);
      for (let j = 0; j < 10; j++)
        b(
          x + 43 - Math.min(j, 9 - j) * 2,
          y + 55 + j * 4,
          4 + 4 * Math.min(j, 9 - j),
          4,
          "#72fff0",
        );
      for (let j = 0; j < 5; j++)
        b(x + 6 * j, y + 160, 4, 9 + ((j * 17) % 35), "#217479");
    }
  } else if (id === 1) {
    for (const x of l === 1 ? [64, 230] : [-32, 305]) {
      b(x, 0, 88, 680, l === 1 ? "#437b69" : "#633c42");
      for (let i = 0; i < 10; i++)
        b(
          x + 8 * i,
          0,
          4 + (i % 2) * 3,
          680,
          l === 1 ? "#528566" : i % 2 ? "#975335" : "#754136",
        );
      for (let i = 0; i < 5; i++) {
        const y = 60 + i * 133;
        for (let j = 0; j < 14; j++)
          b(
            x + 42 + (x > 180 ? -1 : 1) * j * 6,
            y - j * 3,
            16,
            25 - j,
            "#704638",
          );
        for (let j = 0; j < 8; j++)
          oval(
            c,
            x + 18 * j - 22,
            y - 22 + (j % 3) * 9,
            25,
            17,
            ["#226a54", "#53ac4c", "#b0dc48"][j % 3],
          );
        for (let j = 0; j < 18; j++)
          b(x + 42 + Math.sin(j * 0.3) * 8, y + j * 5, 4, 6, "#94ce39");
        oval(c, x + 36, y + 91, 8, 9, "#ff9042");
      }
    }
  } else if (id === 2) {
    for (let i = 0; i < 6; i++) {
      const x = (i % 2 ? 314 : 36) + 15 * Math.cos(i),
        y = 64 + i * 110,
        r = l === 1 ? 40 : 22;
      b(x - 4, y, 7, 112, "#528e72");
      oval(c, x - 12, y + 66, 22, 8, "#81ba60");
      for (let j = 0; j < 8; j++)
        oval(
          c,
          x + r * Math.cos(j * 0.785),
          y + r * Math.sin(j * 0.785),
          r * 0.65,
          Math.floor(r * 0.64),
          j % 2 ? "#ff8ea4" : "#ffe0cd",
        );
      oval(c, x, y, r * 0.68, Math.ceil(r * 0.68), "#ffd052");
      oval(c, x + 4, y + 101, 51, 10, "#64a45a");
      oval(c, x + 4, y + 114, 35, 14, "#985685");
    }
  } else if (id === 4) {
    for (let i = 0; i < 16; i++) {
      const x = i % 2 ? 315 + ((i * 3) % 40) : (i * 7) % 58,
        y = 55 + ((i * 117) % 555);
      for (let j = -18; j <= 18; j++) {
        const w = (19 - Math.abs(j)) * (l === 1 ? 2 : 1);
        b(x - w, y + j * 3, w, 4, "#b6fcff");
        b(x, y + j * 3, w, 4, "#6897e6");
      }
      if (i % 3 === 0) b(x - 42, y - 5, 84, 8, "#eefeff");
    }
  } else if (id === 5) {
    for (let i = 0; i < 18; i++) {
      const x = (i * 107) % 360,
        y = 31 + ((i * 93) % 610);
      if (l === 1) {
        for (let j = 0; j < 37; j++)
          b(x + j * 3, y + Math.sin(j * 0.2) * 6, 4, 3, "#8aeaff70");
      } else fish(c, x, y, i % 3 === 0 ? 2 : 1, i % 2 ? "#76f5dd" : "#ffd891");
    }
  } else {
    for (let i = 0; i < 7; i++)
      cloud(
        c,
        ((i * 149 + l * 109) % 410) - 80,
        55 + i * 94,
        id === 3 ? 1.7 : 0.84,
        l === 1 ? "#c0dcff" : "#fff9e8",
      );
    if (id === 0 && l === 1)
      for (let x = 0; x < 360; x += 4) {
        const y = 420 + 45 * Math.sin(x * 0.039) + 45 * Math.cos(x * 0.02);
        b(x, y, 4, 680 - y, p[3]);
        b(x, 580 + 35 * Math.sin(0.021 * x), 4, 140, p[4]);
        if (x % 24 === 0)
          for (let j = 0; j < 7; j++)
            b(
              x - j * 2,
              539 + 35 * Math.sin(0.021 * x) + j * 6,
              4 + 4 * j,
              8,
              p[4],
            );
      }
    if (id === 0 && l === 2)
      for (let i = 0; i < 4; i++) {
        const x = i % 2 ? 310 : 36,
          y = 100 + 148 * i;
        oval(c, x, y, 36, 14, "#85596c");
        oval(c, x, y - 8, 40, 9, "#77bf48");
        b(x, y - 38, 5, 30, "#824434");
        oval(c, x, y - 38, 15, 18, "#5aa651");
      }
  }
  cache.set(key, canvas);
  return canvas;
}
export function scenery(c: C, g: Game, t: number) {
  const s = g.sky,
    r = rendering;
  r.layers.fill(0);
  const draw = (id: number, alpha: number) => {
    const w = worlds[id];
    for (let l = 0; l < 3; l++) {
      const start = performance.now();
      c.globalAlpha = alpha * [1, 0.68, 0.74][l];
      const cycle = Math.floor(g.score / 180);
      const image = tile(
        id === 19 && l
          ? ((Math.imul(g.a.seed + cycle, 2654435761) >>> 0) + l * 7) % 19
          : id,
        l,
      );
      const y =
        Math.floor(
          g.cam * [0, 0.08, 0.19][l] + (s.event === 4 && l ? t * 25 : 0),
        ) % 680;
      c.drawImage(image, 0, y);
      if (y) c.drawImage(image, 0, y - 680);
      r.layers[l] += performance.now() - start;
    }
    c.globalAlpha = alpha;
    if (id === 6)
      for (const p of g.stage.ps)
        if (p.route && p.y >= g.cam && p.y < g.cam + 680)
          for (let j = 0; j < 9; j++)
            rect(
              c,
              p.x - p.w / 2 - j * 5,
              580 + g.cam - p.y + j * 4,
              p.w,
              4,
              "#4b214856",
            );
    if (id >= 12) motion(c, g, id, t);
    if (id === 5 || id === 3)
      for (let i = 0; i < 6; i++)
        for (let j = 0; j < 65; j++)
          rect(c, i * 91 - j * 2, 7 * j, 22, 8, "#ffffff0c");
    for (let i = 0; i < w.density * (0.65 + r.level * 0.35); i++) {
      const x = ((i * 157 + t * (id === 5 ? 22 : 8)) % 400) - 18,
        y =
          ((((i * 83 + t * (id === 5 ? -26 : 20) + g.cam * 0.27) % 700) + 700) %
            700) -
          10;
      if (id === 5 && i % 5 === 0) fish(c, x, y, 1, "#ffe77a");
      else if (id === 3 && i % 4 === 0) {
        rect(c, x, y, 7, 2, "#3d5999");
        rect(c, x + 7, y - 2, 6, 2, "#3d5999");
      } else
        rect(c, x, y, id === 2 ? 7 : 3, 3, id === 2 ? "#ffdfa9" : "#ffffffaa");
    }
  };
  if (s.mix < 1) draw(s.from, 1);
  draw(s.id, s.mix);
  c.globalAlpha = 1;
  const v = Math.min(1, (g.time - s.climateAt) / 2);
  function weather(day: number, k: number, alpha: number) {
    c.globalAlpha = alpha;
    rect(
      c,
      0,
      0,
      360,
      680,
      ["#ffab762a", "#ffffff00", "#ff73513a", "#0c104c52"][day],
    );
    if (k === 1 || k === 4)
      rect(c, 0, 0, 360, 680, k === 4 ? "#21195055" : "#cadaed32");
    if (k === 5)
      for (let x = 0; x < 360; x += 4)
        rect(
          c,
          x,
          70 + 50 * Math.sin(x * 0.02 + t * 0.5),
          4,
          90 + 52 * Math.cos(x * 0.03),
          "#53ffc64d",
        );
    if ((k >= 2 && k <= 4) || s.event === 3 || s.event === 0)
      for (let i = 0; i < 20 + r.level * 12; i++)
        rect(
          c,
          (i * 129 + t * 82) % 360,
          (i * 67 + t * (k === 4 ? 280 : 38)) % 680,
          k === 2 || s.event === 0 ? 22 : 5,
          k === 4 ? 13 : 3,
          s.event === 3 ? "#ffb6c7" : "#eeffffbc",
        );
  }
  weather(s.dayWas, s.weatherWas, 1 - v);
  weather(s.day, s.weather, v);
  c.globalAlpha = 1;
}
type Badge = (
  x: number,
  y: number,
  str: string,
  bg: string,
  size: number,
) => void;
export function feature(
  c: C,
  p: Platform,
  x: number,
  y: number,
  t: number,
  badge: Badge,
) {
  if (specialArt(c, p, x, y, badge)) return true;
  if (p.actor === 0) {
    const flap = Math.sin(t * 4) * 6;
    for (let j = 0; j < 9; j++)
      rect(c, x - 117 + j * 8, y + 5 + j * 3 + flap, 12, 7 + j, "#26458a");
    oval(c, x - 114, y + flap, 20, 8, "#4277c0");
    oval(c, x, y + 31, 83, 34, "#153871");
    oval(c, x, y + 30, 80, 31, "#427ec3");
    oval(c, x + 20, y + 46, 55, 16, "#b6f4ed");
    oval(c, x - 18, y + 49 + flap, 25, 9, "#2357a2");
    rect(c, x + 44, y + 21, 9, 10, "#101635");
    rect(c, x + 46, y + 21, 4, 4, "white");
    for (let j = 0; j < 9; j++)
      rect(c, x - 54 + j * 10, y + 12 + (j % 3) * 3, 4, 4, "#8adadc");
    for (let j = 0; j < 5; j++)
      rect(c, x + 20 + j * 5, y - ((t * 42 + j * 7) % 38), 3, 6, "#bbfaff");
    return true;
  }
  if (p.actor === 1) {
    for (let j = -3; j <= 3; j++)
      for (let i = 0; i < 17; i++)
        rect(
          c,
          x + j * 12 + 6 * Math.sin(i * 0.35 + t * 3 + j),
          y + 32 + i * 4,
          5,
          6,
          i % 2 ? "#ffaaf1" : "#edeaff",
        );
    oval(c, x, y + 26, 58, 28, "#9259c6");
    oval(c, x, y + 21, 51, 23, "#ffadfe");
    for (const d of [-1, 1]) rect(c, x + d * 12, y + 23, 5, 7, "#4b3171");
    for (let j = 0; j < 5; j++)
      oval(
        c,
        x + Math.cos(j * 9) * 60,
        y - ((t * 40 + j * 21) % 90),
        4,
        5,
        "#caffff",
      );
    return true;
  }
  if (p.gate !== undefined) {
    badge(x, y - 19, "◇" + worlds[p.gate].name, "#ffea97", 11);
    rect(c, x - 27, y - 9, 54, 8, "#946dff");
  }
  if (p.isle !== undefined)
    badge(
      x,
      y - 18,
      islands[p.isle] + (p.isle === 2 ? String(p.order! + 1) : ""),
      "#fff3b0",
      11,
    );
  if (p.kind === "vine")
    for (const d of [-1, 1])
      for (let j = 0; j < 12; j++)
        rect(c, x + d * 24 + 4 * Math.sin(t + j), y - j * 4, 4, 5, "#368742");
  if (p.kind === "shoal")
    for (let j = -1; j <= 1; j++) fish(c, x + 20 * j, y - 6, 1, "#ffb746");
  if (p.kind === "mist") cloud(c, x - 22, y, 0.52, "white");
  if (p.kind === "icicle")
    for (let i = 0; i < 7; i++)
      rect(c, x - 27 + i * 8, y + 14, 5, 10 + (i % 3) * 8, "#c6fbff");
  if (p.kind === "draft")
    for (let j = 0; j < 4; j++)
      rect(c, x - 24 + 14 * j, y - ((t * 70 + 12 * j) % 55), 4, 13, "#adfffc");
  if (p.kind === "petal")
    for (let j = -2; j <= 2; j++) oval(c, x + j * 12, y, 8, 6, "#ffb6db");
  if (p.kind === "foam") oval(c, x, y + 7, 32, 17, "#bffbff");
  return false;
}
export function overlaySky(
  c: C,
  g: Game,
  Y: (y: number) => number,
  badge: Badge,
) {
  const s = g.sky;
  if (
    s.id >= 6 &&
    g.c.mode !== 5 &&
    (!view.clean || [7, 8, 9, 10].includes(s.id))
  )
    badge(
      180,
      624,
      objective(g),
      s.quest.restored & (1 << (s.id - 6)) ? "#fff792" : "#b5fff2",
      13,
    );
  for (const e of s.enemies) {
    const x = e.x,
      y = Y(e.y),
      t = e.age;
    if (t < e.warn) {
      badge(x, y, "！", "#ffbc79", 14);
      continue;
    }
    const flap = Math.sin(14 * t) * 7;
    if (e.id === 0) {
      for (const d of [-1, 1])
        oval(c, x + d * 8, y - 10 + flap, 8, 7, "#fff7d4");
      oval(c, x, y, 15, 10, "#3c2842");
      for (const d of [-1, 1]) rect(c, x + d * 5, y - 8, 5, 18, "#ffc728");
    } else if (e.id === 1) {
      oval(c, x, y, 14, 9, "#713985");
      oval(c, x - 5, y - 5 + flap, 12, 6, "#cb6dca");
      rect(c, x + 10, y, 11, 5, "#ffca45");
    } else {
      cloud(c, x - 11, y, 0.34, "#473671");
      rect(c, x - 3, y + 9, 7, 9, "#ffdc32");
    }
    rect(c, x + 4, y - 4, 4, 5, "white");
  }
  if (s.relayDone) {
    const relay = g.a.events.findLast((e) => e.name === "彗星リレー");
    if (relay && g.time - relay.time < 1.8) {
      const t = (g.time - relay.time) / 1.8;
      for (const side of [-1, 1]) {
        for (let j = 12; j >= 0; j--) {
          const u = t - j * 0.012;
          rect(
            c,
            180 + side * (130 - 260 * u),
            535 - 430 * u,
            j ? 4 : 8,
            j ? 4 : 8,
            j ? (side > 0 ? "#74ffff" : "#ffc35e") : "#ffffff",
          );
        }
      }
      badge(180, 112, "✦ 彗星リレー ✦", "#ffed85", 14);
    }
  }
  let note: Platform | undefined;
  for (const p of g.stage.ps)
    if (p.kind === "note" && p.y > g.b.y && !p.uses && (!note || p.y < note.y))
      note = p;
  if (note && (s.id === 3 || note.isle === 2)) {
    cloud(c, 271, 162, 0.6, "#fffbe0");
    badge(295, 153, "♪" + (note.tone + 1), "#ffffbc", 12);
  }
  if (!view.clean)
    badge(
      180,
      13,
      worlds[s.id].name + " · " + times[s.day] + " · " + climates[s.weather],
      "#e1f8ff",
      11,
    );
  if (g.time < s.noticeUntil || s.event >= 0)
    badge(
      180,
      558,
      g.time < s.noticeUntil
        ? s.notice
        : festivals[s.event] + " " + Math.ceil(s.end - g.time) + "s",
      "#fff0b8",
      12,
    );
}
export function postcardSky(c: C, id: number) {
  for (let i = 0; i < 3; i++) {
    c.globalAlpha = [1, 0.68, 0.74][i];
    c.drawImage(tile(id, i), 0, 0);
  }
  c.globalAlpha = 1;
}
export function preview(id: number) {
  return tile(id, 2).toDataURL();
}
