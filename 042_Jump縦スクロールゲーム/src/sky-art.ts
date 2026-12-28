import type { Game } from "./stage.ts";
import type { Platform } from "./physics.ts";
import { crestKinds } from "./adventure.ts";
type C = CanvasRenderingContext2D;
type Badge = (
  x: number,
  y: number,
  s: string,
  color: string,
  size: number,
) => void;
const colors = [
  "#ff5467",
  "#ffde58",
  "#51dfff",
  "#ffc463",
  "#60ffed",
  "#ffe596",
];
const ink = "#1a2045";
function brush(c: C) {
  return (x: number, y: number, w: number, h: number, col: string) => {
    c.fillStyle = col;
    c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
}
function cog(c: C, x: number, y: number, r: number, a: number) {
  const b = brush(c);
  for (let j = 0; j < 12; j++) {
    const d = a + (j * Math.PI) / 6;
    b(x + Math.cos(d) * r - 6, y + Math.sin(d) * r - 6, 12, 12, "#df9157");
  }
  for (const [f, col] of [
    [1, "#ffc06b"],
    [0.83, "#9a5651"],
    [0.63, "#203d56"],
    [0.34, "#f6aa5b"],
    [0.18, "#4be5da"],
  ] as const)
    for (let j = -f * r; j < f * r; j += 4) {
      const w = Math.sqrt(Math.max(0, (f * r) ** 2 - j * j));
      b(x - w, y + j, w * 2, 4, col);
    }
}
export function skyTile(c: C, id: number, l: number, p: string[]) {
  const b = brush(c);
  if (id === 8) {
    for (let i = 0; i < 3; i++) {
      const x = i % 2 ? 350 : 12,
        y = 166 + i * 222,
        r = l === 1 ? 150 : 71;
      for (const [k, col] of [
        "#ff717f",
        "#ffa953",
        "#ffe579",
        "#73ffc4",
        "#6beaff",
        "#9271fe",
        "#ef89fa",
      ].entries()) {
        const radius = r - 6 * k;
        for (let j = -radius; j <= radius; j += 3)
          b(x + j, y - Math.sqrt(radius * radius - j * j), 4, 8, col);
      }
      for (let j = 0; j < 9; j++)
        b(x - 86 + j * 22, y - 10 - (j % 3) * 6, 40, 33, "#fff9f4");
    }
  } else if (id === 9) {
    for (let i = 0; i < 5; i++) {
      const x = i % 2 ? 314 : 36,
        y = 35 + i * 136;
      if (l === 1)
        for (let j = 0; j < 30; j++)
          b(x + (j < 15 ? -j * 4 : j * 3 - 105), y + j * 5, 5, 6, "#ffda89");
      for (let j = 0; j < 9; j++) {
        const h = 24 + Math.cos(j * 1.27) * 19;
        b(x - 110 + j * 24, y - h, 26, 45 + h, "#b778bd");
        b(x - 110 + j * 24, y - h + 5, 26, 42 + h, p[l + 2]);
      }
    }
  } else if (id === 10) {
    for (let i = 0; i < 7; i++) {
      const x = l === 1 ? i * 56 : i % 2 ? 318 : -22,
        y = (i * 197) % 600;
      if (l === 1) {
        b(x, y, 48, 680 - y, p[3]);
        b(x + 12, y - 51, 6, 51, p[4]);
        for (let k = 0; k < 36; k++)
          b(
            x + 6 + (k % 3) * 12,
            y + 8 + Math.floor(k / 3) * 16,
            6,
            9,
            k % 5 ? "#1c4b61" : "#ffba61",
          );
      } else {
        b(x + 20, 0, 11, 680, p[4]);
        b(x + 23, 0, 4, 680, "#d18a51");
        cog(c, x + 29, y + 30, 28, i);
      }
    }
  } else if (id === 11) {
    for (let i = 0; i < 3; i++) {
      const x = (i % 2 ? 260 : 0) + (l === 1 ? 50 : 0),
        y = i * 225 + 76;
      for (let j = 0; j < 3; j++) {
        const X = x + j * 40,
          Y = y - (j === 1 ? 45 : 0);
        b(X, Y, 38, 114, p[4]);
        b(X, Y, 27, 112, "#ffc8ab");
        for (let k = 0; k < 11; k++)
          b(
            X - 5 + 2 * k,
            Y - k * 5,
            48 - 4 * k,
            5,
            k % 3 ? "#ac4676" : "#ef6a89",
          );
        b(X + 16, Y - 76, 3, 26, "#ffd16a");
        b(X + 19, Y - 74, 21, 10, "#ff506a");
        for (let k = 0; k < 3; k++)
          b(X + 10, Y + 12 + k * 27, 9, 17, "#703f84");
      }
      for (let k = 0; k < 13; k++)
        b(
          x - 10 + k * 5,
          y + 93 + k * 5,
          142 - k * 10,
          6,
          k === 0 ? "#ffc070" : p[4],
        );
    }
  }
}
export function specialArt(
  c: C,
  p: Platform,
  x: number,
  y: number,
  badge: Badge,
) {
  if (p.kind === "normal") return false;
  const i = crestKinds.indexOf(p.kind);
  if (i < 0 && p.kind !== "bridge") return false;
  const b = brush(c),
    w = p.w,
    L = x - w / 2,
    k = p.crest ?? 0;
  const col =
    i === 2
      ? colors[k]
      : (["#ff9956", "#78ffda", "", ...colors.slice(3)][i] ?? "#acffff");
  b(L - 3, y - 3, w + 6, 19, ink);
  b(L, y, w, 12, col);
  b(L + 3, y, w - 6, 3, "#fffbd4");
  for (let j = 0; j < 5; j++) b(L + 4 + (j * (w - 6)) / 5, y + 9, 5, 6, ink);
  if (i === 1) {
    badge(x - w / 4, y + 7, "月", "#b2c3ff", 11);
    badge(x + w / 4, y + 7, "日", "#ffe489", 11);
  } else
    badge(
      x,
      y + 8,
      i === 2
        ? ["赤", "黄", "青"][k]
        : (["☀", "", "", "ϟ", "⊕", "♜"][i] ?? "═"),
      col,
      13,
    );
  return true;
}
export function skyEffects(c: C, g: Game) {
  const id = g.sky.id,
    q = g.sky.quest,
    t = g.time,
    b = brush(c),
    bit = 1 << (id - 6);
  if (q.restored & bit)
    for (let j = 0; j < 15; j++) {
      const x = 8 + j * 24,
        y = (j * 149 - t * 24 + 680000) % 680;
      b(x, y, 10, 3, "#fff69d");
      b(x + 3, y - 4, 3, 11, "#fffa97");
    }
  if (id === 6 && q.lit > t) {
    for (const p of g.stage.ps)
      if (p.route && p.y > g.b.y)
        b(p.x - p.w / 2 - 4, 572 + g.cam - p.y, p.w + 8, 10, "#fff3a6");
  }
  if ((id !== 9 && id !== 10) || q.won & bit) return;
  const flash = q.flash > t;
  if (q.next - t <= 1.4 || flash) {
    for (const x of [q.x, q.x - 360, q.x + 360]) {
      b(x - 36, 0, 72, 680, flash ? "#ffdb70b8" : "#ff45554a");
      for (let j = 0; j < 34; j++) {
        for (const d of [-36, 33]) b(x + d, j * 20, 3, 13, "#ffb46d");
        if (flash) b(x - 10 + Math.sin(j) * 10, j * 20, 20, 21, "#ffffbf");
      }
    }
  }
  if (id !== 10) return;
  const x = 180 + 60 * Math.sin(t * 0.9),
    y = 156 + 8 * Math.sin(t * 2),
    hit = q.shot > t;
  const metal = hit ? "#fffde4" : "#e89855";
  for (const d of [-1, 1]) {
    b(x + d * 78 - 29, y + 12, 58, 67, ink);
    b(x + d * 78 - 24, y + 18, 48, 53, metal);
    cog(c, x + d * 78, y + 38, 18, d * t);
    for (let j = 0; j < 5; j++)
      b(x + d * (31 + j * 5) - 5, y - 14 - j * 8, 11, 19, "#ffdb81");
  }
  b(x - 58, y + 18, 116, 74, ink);
  b(x - 52, y + 25, 104, 55, "#357181");
  b(x - 44, y - 23, 88, 64, ink);
  b(x - 38, y - 17, 76, 50, metal);
  b(x - 29, y - 4, 58, 23, ink);
  b(x - 18, y + 2, 36, 9, "#ff4b55");
  b(x - 6, y, 12, 13, "#ffe875");
  for (let j = 0; j < 5; j++)
    b(x - 37 + j * 16, y + 56, 12, 16, j < 5 - q.progress ? "#58fff3" : ink);
  if (hit)
    for (let j = 0; j < 24; j++)
      b(
        x + ((g.b.x - x) * j) / 24,
        y + 55 + ((525 + g.cam - g.b.y - y) * j) / 24,
        6,
        9,
        "#74ffff",
      );
}
