import type { Game } from "./stage.ts";
export const poses = [
  "待機",
  "瞬き",
  "歩行",
  "走行",
  "準備",
  "上昇",
  "頂点",
  "落下",
  "着地",
  "高速上昇",
  "PERFECT",
  "FEVER",
  "ダメージ",
  "睡眠",
  "食事",
  "交流",
  "演奏",
  "水やり",
  "お祝い",
];
export const frames = [5, 3, 8, 8, 4, 6, 4, 4, 4, 4, 5, 6, 4, 6, 6, 6, 6, 6, 6];
export const durations = [
  180, 65, 105, 68, 50, 90, 60, 115, 40, 60, 75, 80, 85, 240, 170, 150, 120,
  130, 105,
];
type C = CanvasRenderingContext2D;
const fur = [
  "#ff852d",
  "#ab612c",
  "#fa8195",
  "#78b5f7",
  "#e3f4ff",
  "#26bec5",
  "#914860",
  "#6d58c7",
];
const cloth = [
  "#348fc8",
  "#409655",
  "#df406c",
  "#4574c6",
  "#679dcc",
  "#12618b",
  "#4b3469",
  "#392971",
];
const symbols = [
  [".....", ".....", "....."],
  ["....##", "..##gg#", ".#ggg#", "#g###"],
  ["..rr..", "rrwwrr", "rryyrr", "..rr.."],
  ["..ww....", ".wwww.ww", "wwwwwwww", ".cccccc."],
  ["..c..", "c.w.c", ".www.", "c.w.c", "..c.."],
  ["...##", "..#cc#", "#cc#c#", "#cc##", ".##"],
  ["..####", "..#yy#", "..#..#", "yy#.yy", "yy..yy"],
  ["..y..", "yyyyy", ".ywy.", ".y.y."],
];
const hats = [
  [],
  ["..ggg.", "...g..", "#######", "#ggggg#", "#########"],
  ["..rrr##", "##rrrrr#", "#rrrrr#", ".######"],
  ["#wwwwww#", ".#wbbw#", ".######"],
  ["...##", "..#bb#", "..#byb#", ".#bbbbb#", "#########"],
];
const extras = [
  ["#9bff7a", "#ff405f", "#e5ffff", "#8457ea"],
  ["#ff405f", "#7be44e", "#6cddff", "#ab86f9"],
  ["#ffc131", "#201630", "#60eeff"],
  ["#b96d30", "#fc8fc3", "#ffdb70"],
  ["#efffff", "#fa7ec0", "#46d8bf"],
  ["#deffff", "#ffbf17", "#55fcff"],
];
export const spriteCount=()=>atlas.size;
const atlas = new Map<string, HTMLCanvasElement>();
export function stamp(
  c: C,
  x: number,
  y: number,
  rows: string[],
  colors: Record<string, string>,
) {
  rows.forEach((row, r) => {
    for (let i = 0; i < row.length; i++)
      if (colors[row[i]]) {
        c.fillStyle = colors[row[i]];
        c.fillRect(x + i, y + r, 1, 1);
      }
  });
}
// Transparent 36×32 cells. Foot origin (18,28), independent of the 22 px landing span.
function frame(c: C, id: number, a: number, n: number, e: number[]) {
  const pal: Record<string, string> = {
    "#": "#211b40",
    w: "#fff7db",
    o: fur[id],
    b: cloth[id],
    y: "#ffcb38",
    g: "#78d549",
    r: "#ff425c",
    c: "#73e1ff",
    d: "#53427e",
  };
  const ink = (x: number, y: number, ...rows: string[]) =>
    stamp(c, x, y, rows, pal);
  const phase = n / frames[a],
    wave = Math.round(Math.sin(phase * 6.283) * 2),
    walk = a === 2 || a === 3,
    nap = a === 13,
    squat = nap
      ? 4
      : a === 8
        ? [3, 2, 1, 0][n]
        : a === 4
          ? n
          : a === 5
            ? [1, 0, 0, -1, -1, 0][n]
            : walk
              ? n % 4 === 1
                ? -1
                : 0
              : a === 7
                ? n % 2
                : a === 9
                  ? -2
                  : a === 11
                    ? -Math.abs(wave)
                    : wave > 0
                      ? 1
                      : 0;
  const y = 13 + squat + (a === 18 ? -Math.abs(wave) : a === 3 ? -1 : 0),
    tail = y + 8 + wave - (id === 1 ? 2 : 0),
    blink = nap || (a === 1 && n !== 2) || (a === 0 && n === 4);
  c.save();
  if (a === 12) c.translate(n % 2 ? 1 : -1, 0);
  if (a === 3) ink(2, y + 6 + (n % 3), "ww..w", "..ww");
  if (a === 9) ink(11, y + 14, "w..y...w", ".w....y.");
  if (e[4]) {
    pal.f = extras[4][e[4] - 1];
    ink(
      1,
      y + 2,
      ...[
        [],
        [
          "##",
          "#f##",
          "#fff##",
          ".#ffff##",
          ".#ffffff#",
          "..##ffff#",
          "...#fff#",
          "....###",
        ],
        [".###", "#fyf#", "#fff#", ".#ff#", "#fyf#", ".###"],
        ["....#", "..##f#", ".#fff#", "#ff#ff#", "#f#.##", "#"],
      ][e[4]],
    );
  }
  if (id === 5)
    ink(
      3,
      tail - 2,
      "##..##",
      "#c##c#",
      ".#ccc#",
      "..#oo###",
      "...#oooo#",
      "....#####",
    );
  else if (nap)
    ink(
      5,
      23,
      "..######",
      ".#oooooo####",
      "#woooooooooo#",
      "#www#######",
      ".###",
    );
  else
    ink(
      5,
      tail - 1,
      "###",
      id === 4 ? "#ww###" : "#ww##",
      "#wwoo##",
      id === 7 ? ".#yoyoo##" : ".#ooooo##",
      "..##ooooo#",
      "....#####",
    );
  // Species-specific tail fur, fins, ribbons and markings.
  if (!nap) {
    if (id === 1) ink(3, tail - 4, "..#g#", ".#gg#", "#gg#", ".##");
    if (id === 2) ink(4, tail - 2, ".r.r.", "rryrr", ".rrr.");
    if (id === 3) ink(3, tail - 2, ".ww.ww.", "wwwwwww", ".wccww.");
    if (id === 4) ink(4, tail - 2, "..w..", "wcwcw", "..w..");
    if (id === 6) ink(4, tail - 4, "..yyy", "..y..", "yyy..", "yyy..");
    if (id === 7) ink(4, tail - 3, "..y..", "yyyyy", ".ywy.", ".y.y.");
  }
  if (e[3]) {
    pal.p = extras[3][e[3] - 1];
    ink(9, y + 7, ".####", "#pppp#", "#pyyp#", "#pppp#", ".####");
  }
  if (!nap) {
    const gait = [-2, -1, 0, 1, 2, 1, 0, -1][n];
    for (const d of [-1, 1]) {
      const dx = walk ? d * gait : a === 7 ? d : a === 5 ? -d : 0;
      const dy =
        walk && n < 4 === d > 0 ? -1 : a === 5 && d < 0 ? -2 : a === 9 ? 1 : 0;
      ink(16 + d * 2 + dx, 25 + dy, "#oo#", "#bb#", "####");
    }
  }
  ink(
    14,
    y + 7,
    ".######.",
    "#oooooo#",
    "#obwwbo#",
    "#obbbbo#",
    "#obyybo#",
    ".######.",
  );
  if (id === 2) ink(13, y + 11, ".rrrrrrrr.", "rwrrwwrrwr");
  if (id === 6) ink(15, y + 9, "yy..yy", ".ywwy.", "..##..");
  const arm =
    a === 18
      ? -5
      : a === 16 || a === 17
        ? wave - 2
        : a === 15 || a === 10 || a === 11 || a === 7
          ? wave - 3
          : a === 14
            ? -2
            : walk
              ? Math.sign(wave)
              : 0;
  for (const d of [-1, 1])
    ink(
      17 + 5 * d,
      y + 10 + (d === 1 || a === 7 || a === 10 ? arm : 0),
      ".#.",
      "#o#",
      ".#.",
    );
  pal.s = e[1]
    ? extras[1][e[1] - 1]
    : id === 4
      ? "#51ccff"
      : id === 7
        ? "#ffc442"
        : "#ff3958";
  ink(8, y + 8 + Math.sign(wave), "sssssss", ".sssss");
  ink(14, y + 8, "#ssssss#");
  const h = y + (nap || (a === 14 && n % 3 === 0) ? 1 : 0);
  ink(
    11,
    h,
    "..##......##..",
    "..#o#....#o#..",
    "..#wo####ow#..",
    "..#oooooyyo#..",
    ".#ooooooooyo#.",
    ".#oooooooooo#.",
    ".#oowwwwwwwo#.",
    "..#www##www#..",
    "...########...",
  );
  if (id === 0) ink(13, h + 1, ".w......w");
  if (id === 2) ink(11, h + 1, "rr..........rr", ".r..........r.");
  if (id === 6) ink(12, h - 1, "..#######..", ".#dddyddd#.", "###########");
  if (id === 7) ink(11, h, "#............#", "d#..........#d");
  if (id === 1) ink(13, h - 1, "#........#", "#o......o#");
  if (id === 4) ink(12, h, ".#........#.", "#w#......#w#");
  if (id === 3) ink(11, h + 3, "ww..........ww", ".ww........ww.");
  if (id === 5) ink(16, h + 3, "cc.cc");
  if (id === 7) ink(17, h + 3, "yy");
  if (id === 2) ink(14, h + 6, "r......r");
  const eye = blink || a === 10 ? "##..##" : a === 12 ? "r#..#r" : "#...#.";
  ink(16, h + 5, eye, blink || a === 10 ? "wwwwww" : "#www#w");
  if (a === 7 || a === 12) ink(17, h + 7, "rr");
  if (id)
    ink(
      11 + (id === 6 ? 9 : 0),
      h - 2 + ((n + id) % 4 === 1 ? -1 : 0),
      ...symbols[id],
    );
  if (e[0]) ink(14, h - 3, ...hats[e[0]]);
  if (e[5]) {
    pal.k = extras[5][e[5] - 1];
    ink(14, h - 5, "k..k..k", "kk.k.kk", "kkkkkkk", "#kkykk#", "#######");
  }
  if (e[2]) {
    pal.l = extras[2][e[2] - 1];
    ink(
      14,
      h + 4,
      ".lll.lll.",
      "l.#.l.#.l",
      e[2] === 2 ? ".###.###." : ".lll.lll.",
    );
  }
  if (a === 13) ink(24, y - 1 - n, "yyy", ".y.", "yyy");
  if (a === 14) ink(21, y + 8 + (n % 2), ".g.", "rrr", "ryr", ".r.");
  if (a === 16) {
    ink(19, y + 8, "..##...#", "##yy###y", "#yryyyy#", "##yy###.", ".###....");
    ink(25, y + 1 - n, ".yyy", ".y..", "yy..");
    ink(21 + (n % 2), y + 9, "#o#");
  }
  if (a === 17) {
    ink(20, y + 8, ".###....", "#cwc#..c", "#ccc#cc.", ".###....");
    ink(28, y + 9 + (n % 4), "c..", ".c.", "..c");
  }
  if (a === 18) ink(8, y - 2 + wave, "y....r", "..c...", "g...w.");
  if (a === 15) ink(24, y - 2 + wave, "r.r", "rrr", ".r.");
  if (a === 10 || a === 11 || a === 9)
    ink(26, y + n * 2 - 5, ".y.", "ywy", ".y.");
  if (a === 6) ink(8, y + 3 - n, "w.w", ".w.");
  c.restore();
}
export function paintFox(
  c: C,
  id: number,
  a: number,
  t: number,
  x: number,
  y: number,
  size = 3,
  dir = 1,
  gear: number[] = [],
) {
  const key = [id, a, ...gear.slice(0, 6)].join("/");
  let strip = atlas.get(key);
  if (!strip) {
    strip = document.createElement("canvas");
    strip.width = 36 * frames[a];
    strip.height = 32;
    const ctx = strip.getContext("2d")!;
    for (let n = 0; n < frames[a]; n++) {
      frame(ctx, id, a, n, gear);
      ctx.translate(36, 0);
    }
    if (atlas.size >= 192) atlas.delete(atlas.keys().next().value!);
    atlas.set(key, strip);
  }
  const i = Math.floor((Math.max(0, t) * 1000) / durations[a]) % frames[a];
  c.save();
  c.imageSmoothingEnabled = false;
  c.translate(Math.round(x), Math.round(y));
  c.scale(dir * size, size);
  c.drawImage(strip, 36 * i, 0, 36, 32, -18, -28, 36, 32);
  c.restore();
}
export function effects(
  c: C,
  e: number[],
  x: number,
  y: number,
  t: number,
  age: number,
) {
  c.save();
  if (e[6])
    for (let i = 1; i < 7; i++) {
      c.fillStyle = [
        "",
        "#ffdc58",
        "#ff92b6",
        "#94f8ff",
        ["#ff7889", "#f9dd37", "#5affc5", "#86bfff"][i % 4],
      ][e[6]];
      c.globalAlpha = 1 - i / 8;
      const u = x - 11 + Math.sin(i + t * 6) * 9,
        v = y + i * 6;
      if (e[6] === 3) {
        c.strokeStyle = c.fillStyle;
        c.beginPath();
        c.arc(u, v, 3, 0, 7);
        c.stroke();
      } else c.fillRect(u, v, e[6] === 2 ? 6 : 3, 4);
    }
  if (e[7] && age < 0.36) {
    c.globalAlpha = 1 - age / 0.36;
    c.strokeStyle = c.fillStyle = ["", "#ffda54", "#abfaff", "#a4ff66"][e[7]];
    if (e[7] === 1) {
      c.beginPath();
      c.ellipse(x, y, 12 + age * 100, 3 + age * 25, 0, 0, 7);
      c.stroke();
    } else
      for (let j = -4; j <= 4; j++)
        c.fillRect(
          x + j * age * 35,
          y - 80 * age + Math.sin(j) * 6,
          e[7] === 2 ? 3 : 6,
          3,
        );
  }
  c.restore();
}
export function hero(
  c: C,
  g: Game,
  t: number,
  x: number,
  y: number,
  dir: number,
) {
  const f = g.fox,
    b = g.b,
    age = t - g.last;
  const a =
    t - g.sky.hurt < 0.32
      ? 12
      : g.sky.ride > 0
        ? 0
        : age < 0.12
          ? 8
          : age < 0.18
            ? 4
            : g.a.grade === 0 && age < 0.42
              ? 10
              : g.a.fever >= 0
                ? 11
                : g.rocketLeft || b.vy > 800
                  ? 9
                  : Math.abs(b.vy) < 110
                    ? 6
                    : b.vy < 0
                      ? 7
                      : 5;
  effects(c, f.gear, x, y, t, age);
  paintFox(
    c,
    f.id,
    a,
    a === 8 ? age : a === 4 ? age - 0.12 : t,
    x,
    y,
    3,
    dir,
    f.gear,
  );
  if (t - f.at < 1.2)
    paintFox(c, f.saved.at(-1)!, 15, t, x + 24, y - (t - f.at) * 60, 1.6);
}
