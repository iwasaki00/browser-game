import { stamp } from "./sprites.ts";
import type { Town } from "./fox.ts";
export function dna(seed: number, n = 0) {
  let x = (seed + Math.imul(n, 2654435761)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}
type C = CanvasRenderingContext2D;
export const plants = [
  "雲の花",
  "虹の花",
  "星の花",
  "音符の花",
  "氷晶の花",
  "風の木",
  "彗星草",
  "無限樹",
  "星雲の花",
  "虹霜の花",
  "歌う木",
];
export const seeds = [
  "雲",
  "花園",
  "星座",
  "音楽の島",
  "氷晶",
  "巨大樹",
  "彗星リレー",
  "6世界",
  "雲 × 星",
  "氷晶 × 虹",
  "音符 × 風",
];
const petals = [
  [".pp.pp.", "ppppppp", ".wwwww."],
  ["..ppp..", ".pwwwp.", "pwy.ywp"],
  ["...p...", "ppppppp", "..pyp..", ".pp.pp."],
  ["..ppp..", "..p.p..", "ppp.ppp", "pp..pp."],
  ["p..p..p", ".pwpwp.", "..pwp..", ".pwpwp.", "p..p..p"],
  ["....ppp", "..pppp.", ".pppgp.", "ppppp..", "..g...."],
  ["....ppp", "..ppp..", ".pyw...", "ppp...."],
  [".pp.pp.", "pwwpwwp", "pwpppwp", ".pp.pp."],
  ["p..w..p", ".ppppp.", "ppwywpp", ".ppppp."],
  [".p...p.", "..ppp..", ".pwwwp.", "pppyppp"],
  ["..p.ppp", ".pp.p.p", "ppppppp", "pwywywp", ".ppppp."],
];
export const crosses = [
  [0, 2],
  [4, 1],
  [3, 5],
];
export function breed(v: Town, i: number, seed: number) {
  if (!crosses[i]?.every((k) => v.plants[k] >= 3) || v.plants[i + 8])
    return false;
  v.plants[i + 8] = 1;
  v.life.genes[i + 8] =
    dna(seed ^ v.life.genes[crosses[i][0]] ^ v.life.genes[crosses[i][1]], i) ||
    1;
  v.pollen[i] = v.life.genes[i + 8] % 4;
  return true;
}
export function grow(v: Town, visits: string[] = [], run = false) {
  const s = v.seen;
  const flags = [
    s["world/3"],
    s["world/2"],
    v.joined[7],
    s["island/2"],
    s["world/4"],
    s["world/1"],
    s["title/relay"],
    [0, 1, 2, 3, 4, 5].every((i) => s["world/" + i]),
  ];
  const changes: string[] = [];
  for (let i = 0; i < 11; i++) {
    if (!v.plants[i] && flags[i]) {
      v.plants[i] = 1;
      v.life.genes[i] = dna(v.routes[0]?.seed ?? v.runs, i) || 1;
      changes.push(plants[i] + "の種");
    } else if (run && v.plants[i] > 0 && v.plants[i] < 5) {
      const bonus =
        visits.includes(
          [
            "world/3",
            "event/3",
            "star/0",
            "event/6",
            "world/4",
            "event/0",
            "title/relay",
            "world/5",
          ][i],
        ) ||
        v.best >= 1000 ||
        v.plants.filter((n) => n >= 4).length >= 3;
      v.plants[i] = Math.min(5, v.plants[i] + 1 + Number(bonus));
      if (v.plants[i] === 5) changes.push(plants[i] + " 満開");
    }
  }
  return changes;
}
export function plant(
  c: C,
  i: number,
  n: number,
  x: number,
  y: number,
  t: number,
  day: number,
  variant = 0,
) {
  const hue = [
    "#fffcef",
    day === 3 ? "#75fefa" : "#ff5f8b",
    day === 3 ? "#fff456" : "#ffb828",
    "#ec7de2",
    "#92f2ff",
    "#67d655",
    "#fd8948",
    "#56dead",
    "#bda0ff",
    "#83aeff",
    "#f690cc",
  ][i];
  const pal = {
    p: variant ? ["", "#ff91cf", "#7df2ef", "#ffe392"][variant] : hue,
    w: "#fffde1",
    y: "#ffbc34",
    g: "#318c60",
  };
  c.save();
  c.translate(x, y);
  c.scale(3, 3);
  stamp(c, -4, -3, ["yyyyyyyy", ".pppppp.", ".pppppp."], {
    p: "#bd593e",
    y: "#f89158",
  });
  if (n) {
    const h = n * 2;
    c.fillStyle = pal.g;
    c.fillRect(0, -h - 3, 1, h);
    stamp(c, -2, -h - 4, ["gg.gg", ".ggg."], pal);
    if (n >= 3) {
      stamp(c, -3 + Math.round(Math.sin(t * 2 + i)), -h - 7, petals[i], pal);
      if (n >= 4) stamp(c, -3, -8, ["gg.....", ".gg.ggg", "...gg.."], pal);
      if (n === 5)
        stamp(
          c,
          -5,
          -h - 9,
          [
            "w........y.",
            "...........",
            "..........w",
            "...........",
            "y..........",
          ],
          pal,
        );
    }
  }
  c.restore();
}
export const species = [
  ["minnow", "空飛ぶ小魚", 1, "#ffe89a", 32, "活発", 4, "海を泳ぐ"],
  ["prism", "虹魚", 1.4, "#ff799b", 23, "好奇心旺盛", 3, "海の虹色の群れ"],
  ["star", "星魚", 1.6, "#ffd647", 15, "恥ずかしがり屋", 1, "海の星模様"],
  ["ice", "氷晶魚", 1.6, "#99eaff", 25, "冒険好き", 2, "海の青いひれ"],
  ["cloud", "雲クラゲ", 1.5, "#e9dfff", 12, "のんびり", 2, "海で漂う傘"],
  ["light", "光るクラゲ", 1.9, "#64fff3", 9, "芸術家", 1, "巨大クラゲに遭遇"],
  [
    "whale",
    "小型天空クジラ",
    2.7,
    "#6597f4",
    14,
    "のんびり",
    1,
    "天空クジラに遭遇",
  ],
  ["comet", "彗星魚", 1.3, "#ffac59", 42, "活発", 2, "海で流れる尾"],
] as const;
const bodies = [
  ["....ppp..", "p.pppppp.", "pppppp#pp", "p.wwwwww."],
  ["..p..ccp..", "p.ppccypp.", "cpppcypp#p", "p.pcywwwp.", "..p..pp..."],
  ["....y....", "..yyyyy..", "pyypyp#yp", ".pywwwwp.", "..y...y.."],
  ["...w.p...", "p..wppw..", ".pcwcpc#w", "p.wwccw..", "...w.w..."],
  ["...ppp...", ".ppwwppp.", "ppppppppp", "..#...#..", ".p.p.p.p."],
  [
    "....w....",
    "..wpppw..",
    ".ppwywpp.",
    "wp#ppp#pw",
    "..p.w.p..",
    ".p..p..p.",
  ],
  [
    ".....pppp...",
    "pp..ppppppp.",
    ".p.ppppppp#p",
    "..ppppwwwww.",
    ".p.wwwwwww..",
    "....pp......",
  ],
  ["ww....ppp..", "..yypppypp.", "yyppppyyy#p", "..yypppypp.", "ww....ppp.."],
];
export function creature(
  c: C,
  id: number,
  x: number,
  y: number,
  t: number,
  size: number,
  dir = 1,
) {
  c.save();
  c.translate(x, y);
  c.scale(dir * size, size);
  const pal = {
    p: species[id][3],
    w: "#fff8df",
    y: "#ffcb46",
    c: "#68f3df",
    "#": "#181e52",
  };
  stamp(c, -5, -3, bodies[id], pal);
  const m = Math.round(Math.sin(t * 5 + id));
  if (id === 4 || id === 5) stamp(c, -3 + m, 2, ["p..p..p", ".p..p..p"], pal);
  else stamp(c, -6, m - 2, ["p.", "pp", "p."], pal);
  c.restore();
}
export function school(ids: number[], limit = 0) {
  const all = ids.flatMap((id) => Array<number>(species[id][6]).fill(id));
  return Array.from(
    { length: all.length ? limit || all.length : 0 },
    (_, i) => ({
      id: all[i % all.length],
      x: 40 + (dna(i, 8) % 220),
      y: 40 + (dna(i, 9) % 208),
      dir: i % 2 ? -1 : 1,
    }),
  );
}
export function swim(fish: ReturnType<typeof school>, dt: number, t: number) {
  const leaders = new Map<number, (typeof fish)[number]>();
  fish.forEach((p, i) => {
    const lead = leaders.get(p.id);
    if (!lead) leaders.set(p.id, p);
    const speed = species[p.id][4];
    if (lead && Math.abs(p.x - lead.x) > 47) p.dir = Math.sign(lead.x - p.x);
    if (p.x <= 26) p.dir = 1;
    if (p.x >= 274) p.dir = -1;
    p.x += p.dir * dt * speed * (lead ? 1.18 : 1);
    const target = lead
      ? lead.y + Math.sin(i * 4) * 22
      : 52 +
        (dna(i, 7) % 170) +
        Math.sin(t * 0.6 + i) * (p.id === 4 || p.id === 5 ? 39 : 15);
    p.y += (target - p.y) * Math.min(1, dt * 0.7);
    const near = fish[(i + 1) % fish.length];
    if (
      near !== p &&
      Math.abs(p.x - near.x) < 16 &&
      Math.abs(p.y - near.y) < 12
    )
      p.y += dt * (p.y < near.y ? -17 : 17);
    if (p.id === 7 && Math.sin(t * 0.7 + i) > 0.94) p.x += p.dir * dt * 21;
    p.y = Math.max(16, Math.min(266, p.y));
  });
}
