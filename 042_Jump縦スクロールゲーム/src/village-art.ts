import { paintFox, stamp } from "./sprites.ts";
import { sites, type Citizen } from "./life.ts";
import { dna } from "./ecology.ts";
import { rank, type Town } from "./fox.ts";

type C = CanvasRenderingContext2D;
const ink = "#292044",
  cream = "#fff6c6";
const sky = [
  ["#8482dc", "#ffcca1"],
  ["#489cf3", "#bcfaff"],
  ["#ad60b0", "#ffac78"],
  ["#182457", "#514f9e"],
];
const roof = [
  "#f55b43",
  "#4e8fef",
  "#865fe1",
  "#ff81a7",
  "#10bbce",
  "#c65492",
  "#5451bd",
  "#ec775c",
  "#429686",
  "#edab39",
];
const icons = ["♥", "⚑", "◆", "✿", "≈", "♫", "★", "✂", "✉", "★"];
function house(c: C, i: number, x: number, y: number, night: boolean) {
  c.save();
  c.translate(x, y);
  const b = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  b(-32, -4, 67, 10, "#447b56");
  if (i === 9) {
    b(-23, -8, 46, 10, ink);
    b(-19, -13, 38, 11, "#84b4bf");
    b(-15, -41, 30, 31, ink);
    b(-12, -38, 24, 28, "#ffda54");
    b(-9, -37, 4, 25, cream);
  } else {
    b(-26, -35, 52, 36, ink);
    b(-23, -32, 46, 30, cream);
    b(-23, -30, 46, 9, "#f2b373");
    b(-23, -6, 46, 4, "#bf6b41");
    b(-8, -18, 16, 18, ink);
    b(-5, -15, 10, 13, "#994437");
    b(0, -10, 3, 3, "#ffdb62");
    for (const x of [-20, 11]) {
      b(x, -18, 10, 11, ink);
      b(x + 2, -16, 6, 7, night ? "#fff180" : "#5ccfe8");
      b(x + 2, -16, 3, 3, "#fff");
    }
    if (i === 0 || i === 8) {
      b(12, -54, 11, 22, ink);
      b(15, -52, 5, 18, "#d05d37");
    }
    for (let n = 0; n < 6; n++) {
      const w = 32 - n * (i === 6 ? 3 : 4);
      b(-w, -28 - n * 5, w * 2, 9, ink);
      b(-w + 3, -25 - n * 5, w * 2 - 6, 5, roof[i]);
      b(-w + 3, -25 - n * 5, 6, 4, "#ffcb8c");
    }
    b(-12, -46, 24, 21, ink);
    b(-10, -44, 20, 17, roof[i]);
    if (i === 6) {
      b(5, -57, 15, 7, ink);
      b(17, -63, 9, 12, ink);
      b(20, -61, 4, 8, "#80efff");
    }
  }
  c.textAlign = "center";
  c.font = "bold 16px system-ui";
  c.fillStyle = i === 9 ? ink : cream;
  c.fillText(icons[i], 0, i === 9 ? -17 : -30);
  c.restore();
}
function tree(c: C, x: number, y: number, size: number, rose = false) {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  stamp(
    c,
    -5,
    -12,
    [
      "...####...",
      "..#hhgg#..",
      ".#hhgggg#.",
      ".#hggggg#.",
      "#hhgggggd#",
      "#ggggggdd#",
      "#gggggddd#",
      ".#dddddd#.",
      "..######..",
      "....#b#...",
      "....#b#...",
      "...####...",
    ],
    {
      "#": "#274955",
      h: rose ? "#ffe298" : "#bbec59",
      g: rose ? "#ff9191" : "#5ac850",
      d: rose ? "#cf557c" : "#25945a",
      b: "#ac563a",
    },
  );
  c.restore();
}
export function landscape(
  c: C,
  v: Town,
  phase: number,
  lots: boolean[],
  level = rank(v),
) {
  const b = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const grad = c.createLinearGradient(0, 0, 0, 620);
  grad.addColorStop(0, sky[phase][0]);
  grad.addColorStop(0.68, sky[phase][1]);
  grad.addColorStop(1, sky[phase][0]);
  c.fillStyle = grad;
  c.fillRect(0, 0, 360, 680);
  const night = phase === 3;
  // Each restored world adds one lantern along the skyline.
  for (let i = 0; i < 14; i++)
    if (v.relics & v.surveyed & (1 << i)) {
      const x = 30 + i * 22,
        y = 106 + Math.abs(6.5 - i) * 0.5 * 8;
      b(x - 1, y - 25, 2, 26, "#40375a");
      b(x - 8, y - 2, 16, 22, "#352952");
      b(
        x - 6,
        y,
        12,
        16,
        ["#ffa652", "#66ffe9", "#fc90ef", "#f8ef74", "#56dbff", "#c99bff"][
          i % 6
        ],
      );
      b(x - 2, y + 3, 4, 10, "#fffdd7");
      b(x - 1, y + 20, 3, 7, "#ffbf54");
    }
  for (let i = 0; i < 56; i++)
    b(dna(32, i) % 360, dna(60, i) % 670, 2, i % 4 ? 2 : 5, "#ffffffa0");
  for (let i = 0; i < 9; i++) {
    const w = [9, 16, 19, 21, 21, 21, 19, 16, 9][i];
    b(310 - w, 111 + i * 5, w * 2, 5, night ? "#f1f4ff" : "#ffe787");
  }
  for (const [x, y, s] of [
    [15, 138, 4],
    [264, 174, 3],
    [-58, 480, 6],
    [222, 535, 5],
    [54, 575, 4],
    [-50, 235, 5],
    [295, 280, 4],
  ]) {
    c.save();
    c.translate(x, y);
    c.scale(s, s);
    stamp(
      c,
      0,
      0,
      [
        ".........wwww",
        ".......wwwwwwww",
        "...www.wwwwwwwww...ww",
        "..wwwwwwwwwwwwwwwwwwwww",
        ".wwwwwwwwwwwwwwwwwwwwwww",
        "wwwwwwwwwwwwwwwwwwwwwwwwww",
        "..dddddddddddddddddddddd",
      ],
      { w: night ? "#7164b6" : "#fffbeb", d: night ? "#54499b" : "#badff5" },
    );
    c.restore();
  }
  // Terraced island, shaded sides and a stepped turf edge.
  for (let row = 0; row < 58; row++) {
    const y = 166 + row * 6;
    const w = Math.round(5 + Math.sqrt(1 - ((row - 28.5) / 29) ** 2) * 26) * 5;
    const depth = 23 + (dna(3, row) % 15);
    b(176 - w, y - 4, 2 * w + 8, depth + 11, ink);
    b(180 - w, y, 2 * w, depth + 6, "#8e493d");
    b(180 - w, y, 2 * w, 18, "#db8149");
    b(180 - w, y, 2 * w, 12, "#308c56");
  }
  for (let row = 0; row < 58; row++) {
    const y = 166 + row * 6,
      w = Math.round(5 + Math.sqrt(1 - ((row - 28.5) / 29) ** 2) * 26) * 5;
    b(180 - w, y, w * 2, 6, "#b4ea65");
    b(188 - w, y, w * 2 - 16, 6, "#85d953");
  }
  for (let i = 0; i < 180; i++) {
    const x = (dna(9, i) % 300) - 150,
      y = (dna(1, i) % 342) - 171;
    if ((x / 145) ** 2 + (y / 168) ** 2 > 1) continue;
    b(177 + x, 338 + y, 6, 3, i % 2 ? "#b4e65c" : "#63c951");
    if (i % 4 === 0) {
      b(178 + x, 336 + y, 4, 4, i % 8 ? cream : "#ffaf5f");
      b(179 + x, 337 + y, 2, 2, "#fe8023");
    }
  }
  if (!lots[5]) {
    // A spring occupies the south clearing until the concert hall opens.
    c.save();
    c.translate(144, 432);
    c.scale(4, 4);
    stamp(
      c,
      0,
      0,
      [
        ".....gggggggg.....",
        "...ggccccccccgg...",
        "..gcccbbbbbbcccg..",
        ".gcbbwwbbbbbbcccg.",
        "gcbbbbbblbbbbbbbcg",
        "gcbbblllbbbbwwbbcg",
        ".gcbblbbbbbbbbbcg.",
        "..gccccccbbbbbccg.",
        "....ggccccccccgg..",
        "......gggggggg....",
      ],
      { g: "#479652", c: "#82f4e7", b: "#35b9ec", w: "#eeffff", l: "#69cf4d" },
    );
    c.restore();
  }
  for (const [i, [x, y]] of sites.entries()) {
    if (!lots[i]) continue;
    const end = y + 31;
    b(170, Math.min(325, end), 20, Math.abs(325 - end) + 7, "#ffc977");
    b(Math.min(x, 180) - 7, end - 8, Math.abs(x - 180) + 16, 16, "#ffe59c");
  }
  for (const [x, y, s] of [
    [108, 235, 4],
    [132, 223, 3],
    [235, 223, 4],
    [250, 246, 3],
    [54, 346, 3],
    [306, 347, 3],
    [137, 504, 3],
    [222, 508, 3],
    [54, 413, 2],
    [306, 415, 2],
  ])
    tree(c, x, y, s, !!v.seen["world/2"] && x % 3 === 0);
  for (const [i, [x, y]] of sites.entries()) {
    if (lots[i]) house(c, i, x, y, night);
    else if (i !== 9 && i !== 5) {
      tree(c, x - 6, y, 4, i === 3);
      tree(c, x + 16, y + 6, 3);
    }
  }
  if (!lots[1]) {
    for (const x of [130, 218]) {
      for (let j = 0; j < 4; j++) {
        b(x + j * 7, 366 + (j % 2) * 5, 3, 8, "#239050");
        b(
          x + j * 7 - 2,
          363 + (j % 2) * 5,
          7,
          5,
          j % 2 ? "#ff7386" : "#fff4be",
        );
      }
      b(x - 3, 379, 31, 4, "#955033");
      for (let j = 0; j < 3; j++) {
        b(x + 12 * j, 375, 5, 13, "#995336");
        b(x + 12 * j, 375, 5, 8, "#ffe6ac");
      }
    }
  }
  if (v.seen["world/1"]) tree(c, 128, 291, 5);
  if (level >= 2)
    for (const x of [125, 225]) {
      b(x, 339, 3, 22, ink);
      b(x, 338, 12, 8, "#f85264");
      b(x + 3, 340, 4, 4, cream);
    }
  if (level >= 3)
    for (const x of [30, 306]) {
      b(x, 350, 24, 5, ink);
      b(x + 4, 353, 16, 6, "#ffd455");
      b(x + 8, 357, 8, 12, "#fd9461");
    }
  if (level === 4)
    for (const x of [48, 271]) {
      b(x, 183, 34, 10, ink);
      b(x + 6, 190, 22, 10, "#925064");
      b(x + 13, 198, 9, 6, ink);
      house(c, 6, x + 16, 184, night);
    }
  if (v.seen["world/4"])
    for (let j = 0; j < 7; j++)
      b(241 - j, 214 + j * 4, 3 + j * 2, 4, j % 2 ? "#78d3ee" : "#d7fcff");
  if (v.seen["actor/1"])
    for (const x of [61, 296]) {
      b(x, 344, 3, 21, ink);
      b(x - 5, 338, 13, 9, "#ad96ea");
      b(x - 3, 341, 9, 7, "#fff4ad");
    }
  if (v.seen["island/0"])
    for (const x of [163, 195]) {
      b(x, 357, 6, 10, "#fe6791");
      b(x + 2, 355, 3, 5, cream);
    }
  if (Object.keys(v.seen).some((k) => k.startsWith("tech/"))) {
    b(204, 367, 13, 7, "#ffdd3c");
    b(209, 374, 4, 9, ink);
    b(205, 381, 11, 3, "#ffd057");
  }
  if (v.best) {
    c.fillStyle = ink;
    c.font = "bold 9px monospace";
    c.textAlign = "center";
    c.fillText(v.best + "m", 180, 352);
  }
  if (phase !== 1)
    b(0, 0, 360, 680, ["#ffbb8722", "", "#ff5a3926", "#28167652"][phase]);
}
export function villagers(c: C, v: Town, people: Citizen[], t: number) {
  for (const p of [...people].sort((a, b) => a.y - b.y)) {
    if (p.away) continue;
    const pose = p.moving
      ? p.action === 9
        ? 3
        : 2
      : p.fest >= 0
        ? 18
        : p.action === 4
          ? 17
          : p.action === 7
            ? 16
            : p.chat
              ? 15
              : p.action === 2
                ? 13
                : p.action === 3
                  ? 14
                  : [4, 7, 9].includes(p.action)
                    ? 15
                    : (t + p.id) % 4 < 0.16
                      ? 1
                      : 0;
    c.fillStyle = "#20504355";
    c.fillRect(p.x - 14, p.y - 3, 28, 6);
    paintFox(
      c,
      p.id,
      pose,
      t + p.id,
      p.x,
      p.y,
      2,
      p.dir,
      p.id === v.id ? v.gear : [],
    );
    if (p.chat) {
      c.font = "bold 11px system-ui";
      c.textAlign = "center";
      c.fillStyle = ink;
      const w = c.measureText(p.speech).width + 10;
      c.fillRect(p.x - w / 2, p.y - 53, w, 17);
      c.fillStyle = cream;
      c.fillText(p.speech, p.x, p.y - 40);
    }
  }
}
