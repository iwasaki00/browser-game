import { type Cells, x, y } from "./geometry.ts";
import { type Entry } from "./bank.ts";
export const colors = [
  [
    "#50dfca",
    "#ffb559",
    "#7798ef",
    "#fb8385",
    "#b69cec",
    "#d1ea7b",
    "#f399cf",
    "#54bddf",
  ],
  [
    "#dfa566",
    "#a25832",
    "#e9cb97",
    "#bb8246",
    "#83452b",
    "#efb071",
    "#c99071",
    "#f0d5b3",
  ],
  [
    "#89dabf",
    "#ffc48b",
    "#9dbbf4",
    "#fc9fba",
    "#c6aced",
    "#e2da7e",
    "#91d3ea",
    "#ffb597",
  ],
  [
    "#56f9d5",
    "#ff87ca",
    "#849fff",
    "#f5e965",
    "#c88bff",
    "#ff9171",
    "#6af3ff",
    "#acf970",
  ],
];
export const grounds = ["#0a1927", "#38251b", "#f3f0eb", "#08091b"];
export function glyph(cells: Cells) {
  const w = Math.max(...cells.map(x)) + 1,
    h = Math.max(...cells.map(y)) + 1;
  return (
    '<svg viewBox="0 0 ' +
    w * 10 +
    " " +
    h * 10 +
    '" aria-hidden="true">' +
    cells
      .map(
        (p) =>
          '<rect x="' +
          (10 * x(p) + 0.45) +
          '" y="' +
          (10 * y(p) + 0.45) +
          '" width="9.1" height="9.1" rx="1.3" fill="currentColor"/>',
      )
      .join("") +
    "</svg>"
  );
}
export function emblem() {
  const pieces = [
    [0, "3,66 25,41 37,59 6,79"],
    [2, "25,41 48,25 53,48 37,59"],
    [7, "48,25 73,16 63,40 53,48"],
    [1, "73,16 104,10 89,31 63,40"],
    [5, "104,10 102,37 89,31"],
    [3, "102,37 90,58 75,51 89,31"],
    [0, "89,31 75,51 52,64 53,48 63,40"],
    [4, "53,48 52,64 37,59"],
    [7, "37,59 52,64 22,77 6,79"],
    [2, "52,64 75,51 90,58 64,75"],
    [1, "52,64 64,75 22,77"],
    [3, "6,79 22,77 39,82 20,98"],
    [1, "22,77 64,75 52,93 39,82"],
    [0, "64,75 81,83 76,103 52,93"],
    [4, "39,82 52,93 41,112 20,98"],
    [7, "52,93 76,103 57,122 41,112"],
    [2, "20,98 41,112 25,131 12,116"],
    [1, "41,112 57,122 25,131"],
  ];
  const wing = pieces
    .map(
      ([k, points]) =>
        '<polygon points="' + points + '" style="fill:var(--c' + k + ')"/>',
    )
    .join("");
  const rays = Array.from(
    { length: 28 },
    (_, i) =>
      '<path d="M0 74L0 -130" transform="rotate(' +
      (i * 360) / 28 +
      ' 0 74)"/>',
  ).join("");
  return (
    '<svg class="butterfly" viewBox="-175 0 350 148" aria-hidden="true"><defs><linearGradient id="shine" x2=".6" y2="1"><stop stop-color="#fff" stop-opacity=".46"/><stop offset=".5" stop-color="#fff" stop-opacity=".02"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient></defs><g stroke="currentColor" opacity=".16" fill="none">' +
    rays +
    '<circle cy="74" r="72"/><circle cy="74" r="98"/><circle cy="74" r="103"/><circle cy="74" r="143"/></g><g fill="currentColor">' +
    [
      [135, 49],
      [110, 91],
      [71, 131],
      [22, 15],
      [149, 110],
      [122, 20],
    ]
      .map(([x, y], i) =>
        [x, -x]
          .map(
            (a) =>
              '<path transform="translate(' +
              a +
              " " +
              y +
              ") scale(" +
              (i % 2 ? 0.42 : 0.8) +
              ')" d="M0 -9 Q1 -1 7 0 Q1 1 0 9 Q-1 1 -7 0 Q-1 -1 0 -9"/>',
          )
          .join(""),
      )
      .join("") +
    '</g><g stroke="var(--lead)" stroke-width="2.2" stroke-linejoin="round">' +
    [1, -1]
      .map(
        (d) =>
          '<g transform="scale(' +
          d +
          ' 1)">' +
          wing +
          '<path stroke="currentColor" stroke-width="1" fill="url(#shine)" d="M3 66L25 41 48 25 73 16 104 10 102 37 90 58 64 75 81 83 76 103 57 122 25 131 12 116 20 98 6 79Z"/><path stroke="currentColor" stroke-width="1.3" fill="none" d="M0 60 Q0 43 16 33"/><circle cx="16" cy="33" r="2.4" fill="currentColor" stroke="none"/></g>',
      )
      .join("") +
    '<path fill="currentColor" d="M0 48 L7 73 0 110 -7 73Z"/></g></svg>'
  );
}
export function artwork(
  canvas: HTMLCanvasElement,
  a: Entry,
  theme: number,
  size = 360,
  parts = a.art?.parts ?? a.parts,
) {
  const c = canvas.getContext("2d");
  if (!c) throw Error("画像描画が利用できません");
  canvas.width = canvas.height = size;
  const w = Math.max(...a.cells.map(x)) + 1,
    h = Math.max(...a.cells.map(y)) + 1,
    u = (size * 0.81) / Math.max(w, h);
  c.fillStyle = grounds[theme];
  c.fillRect(0, 0, size, size);
  c.strokeStyle = theme === 2 ? "#908278" : "#edc5817a";
  c.lineWidth = size / 650;
  c.strokeRect(size * 0.033, size * 0.033, size * 0.934, size * 0.934);
  c.translate((size - w * u) / 2, (size - h * u) / 2);
  c.scale(u, u);
  parts.forEach((part, i) => {
    const color = colors[theme][i % 8];
    for (const q of part) {
      c.save();
      c.translate(x(q), y(q));
      c.fillStyle = color;
      c.fillRect(0, 0, 1.003, 1.003);
      if (theme !== 2) {
        if (theme === 1) {
          c.strokeStyle = "#532d182e";
          c.lineWidth = 0.018;
          for (let j = 0; j < 11; j++) {
            c.beginPath();
            c.moveTo(0, j / 10);
            c.bezierCurveTo(
              0.2,
              j / 10 + 0.18 * Math.sin(q + j),
              0.7,
              j / 10 - 0.09,
              1,
              j / 10,
            );
            c.stroke();
          }
        } else {
          const g = c.createLinearGradient(0, 0, 0.45, 1);
          g.addColorStop(0, theme === 3 ? "#070829dc" : "#ffffff68");
          g.addColorStop(1, theme === 3 ? "#101535aa" : "#030f4833");
          c.fillStyle = g;
          c.fillRect(0, 0, 1, 1);
          if (!theme) {
            c.fillStyle = "#fffc";
            c.globalAlpha = 0.15;
            c.beginPath();
            c.moveTo(0, 0);
            c.lineTo(0.65, 0);
            c.lineTo(0, 0.85);
            c.fill();
          }
        }
      }
      c.lineWidth = 0.06;
      c.strokeStyle = theme === 3 ? color : grounds[theme];
      if (theme === 3) {
        c.shadowColor = color;
        c.shadowBlur = u * 0.12;
      }
      [-1024, 1, 1024, -1].forEach((d, k) => {
        if (part.includes(q + d)) return;
        const pts = [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ];
        c.beginPath();
        c.moveTo(pts[k][0], pts[k][1]);
        c.lineTo(pts[(k + 1) % 4][0], pts[(k + 1) % 4][1]);
        c.stroke();
      });
      c.restore();
    }
  });
}
export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export async function png(a: Entry, theme: number, parts?: Cells[]) {
  const c = document.createElement("canvas");
  artwork(c, a, theme, 1440, parts);
  const file = await new Promise<Blob | null>((ok) =>
    c.toBlob(ok, "image/png"),
  );
  if (!file) throw Error("PNGの作成に失敗しました");
  download(file, "shape-bank-" + (a.number ?? a.seed) + ".png");
}
