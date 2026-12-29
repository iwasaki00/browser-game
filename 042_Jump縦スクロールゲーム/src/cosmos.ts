import type { Game } from "./stage.ts";
type C = CanvasRenderingContext2D;
const pen =
  (c: C) => (x: number, y: number, w: number, h: number, col: string) => {
    c.fillStyle = col;
    c.fillRect(Math.round(x), Math.round(y), Math.ceil(w), Math.ceil(h));
  };
function orb(c: C, x: number, y: number, r: number, col: string) {
  const b = pen(c);
  for (let j = -r; j < r; j += 3) {
    const w = Math.sqrt(r * r - j * j);
    b(x - w, y + j, w * 2, 3, col);
  }
}
function planet(c: C, x: number, y: number, r: number, col: string) {
  const b = pen(c);
  orb(c, x, y, r + 3, "#b8ffff");
  orb(c, x, y, r, col);
  for (let j = -r; j < r; j += 4) {
    const w = Math.sqrt(r * r - j * j);
    b(x + w * 0.38, y + j, w * 0.62, 4, "#11134765");
    if (j % 3 === 0)
      b(
        x - w * 0.85,
        y + j,
        w * (0.7 + 0.38 * Math.sin(j * 0.14)),
        4,
        "#fff9d68c",
      );
  }
}
export function cosmos(c: C, id: number, l: number) {
  const b = pen(c);
  if (id >= 13)
    for (let i = 0; i < 88; i++) {
      const x = (i * 83 + l * 26) % 360,
        y = (i * 199) % 680;
      b(x, y, 2, 2, "#fffede");
      if (i % 9 === 0) {
        b(x - 3, y, 8, 2, "#ffeeac");
        b(x, y - 3, 2, 8, "#fffde8");
      }
    }
  if (id === 18) {
    for (let j = 0; j < 240; j++) {
      const x = (j * 29) % 380,
        y = (j * 61) % 680;
      orb(
        c,
        x,
        y * 0.32 + x * 0.72 + 150 * (l - 1),
        12 + (j % 27),
        j % 2 ? "#fc80e712" : "#77faff18",
      );
    }
    for (let j = 0; j < 9; j++) {
      const x = 26 + j * 38,
        y = l * 186 + Math.sin(j * 1.8) * 44;
      orb(c, x, y, 5, "#fffab9");
      if (j < 8)
        for (let k = 0; k < 18; k++)
          b(
            x + k * 2,
            y + ((Math.sin((j + 1) * 1.8) - Math.sin(j * 1.8)) * 44 * k) / 18,
            2,
            2,
            "#ffe896",
          );
    }
  } else if (id === 19) {
    for (let i = 0; i < 320; i++) {
      const a = i * 0.085,
        r = 10 + i * 0.57;
      b(
        180 + r * Math.cos(a),
        244 + r * Math.sin(a) * 0.6,
        4,
        5,
        i % 2 ? "#fff590" : "#c3ffff",
      );
    }
  } else if (id === 12) {
    for (let i = 0; i < 4; i++) {
      const x = i % 2 ? 306 : 54,
        y = 60 + i * 164;
      if (l === 1) {
        for (let j = 0; j < 8; j++)
          orb(c, x + j * 24 - 90, y + 23, 18 + ((j * 13) % 29), "#eef9ff");
        b(x - 120, y + 34, 246, 12, "#b3def7");
      } else {
        orb(c, x, y, 27, "#b74257");
        orb(c, x - 4, y - 2, 23, "#ffad59");
        for (let j = -20; j < 24; j += 4)
          b(x - 8 + Math.abs(j) * 0.22, y + j, 9, 4, "#ffffd8");
        for (const dx of [-9, 8]) b(x + dx, y + 18, 2, 24, "#493759");
        b(x - 11, y + 39, 22, 13, "#783d43");
        b(x - 10, y + 40, 18, 4, "#ffe182");
      }
    }
  } else if (id === 13) {
    for (let x = 0; x < 360; x += 3) {
      const y =
        130 +
        270 * (l - 1) +
        56 * Math.sin(x * 0.025 + l) +
        17 * Math.sin(x * 0.053);
      for (let j = 0; j < 20; j++)
        b(
          x,
          y - j * 7,
          3,
          7,
          "rgba(" +
            (l === 1 ? "65,255,201," : "216,133,255,") +
            (1 - j / 20) * (0.8 + 0.16 * Math.cos(x)) +
            ")",
        );
      b(x, y, 3, 3, "#b8ffdf");
    }
  } else if (id === 14) {
    if (l === 1) {
      planet(c, 240, 270, 102, "#2c92ea");
      for (let i = 0; i < 18; i++)
        orb(
          c,
          214 + Math.sin(i * 0.61) * 29,
          199 + i * 7,
          6 + (i % 4) * 3,
          "#78d390",
        );
    } else planet(c, 42, 554, 30, "#aab6df");
  } else if (id === 15) {
    for (let j = 0; j < 3; j++) {
      const x = l === 1 ? 125 : j % 2 ? 273 : -46,
        y = j * 226 + 44;
      for (let i = 0; i < 11; i++) {
        b(x + 12 * i, y, 10, 36, "#2a64ae");
        b(x + 12 * i, y, 10, 3, "#88f6ff");
      }
      b(x - 8, y + 15, 150, 5, "#81bacd");
      b(x + 46, y - 20, 36, 81, "#d9e8f4");
      for (let i = 0; i < 4; i++) b(x + 50, y + i * 14, 27, 5, "#3e5c89");
      b(x + 61, y - 42, 6, 30, "#cc734f");
      b(x + 59, y - 44, 10, 8, "#ff6254");
    }
  } else if (id === 16) {
    for (let i = 0; i < 3; i++) {
      const x = (i + l) % 2 ? 52 : 304,
        y = 110 + i * 220,
        r = l === 1 ? 54 : 24;
      planet(c, x, y, r, ["#e69260", "#735cdd", "#21a2ac"][i]);
      if (l === 1)
        for (let j = -90; j < 90; j += 3)
          b(
            x + j,
            y - j * 0.4 + 17 * Math.sin(Math.acos(j / 90)),
            4,
            6,
            "#fff5af",
          );
    }
  } else if (id === 17 && l === 1) {
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 480; j++) {
        const a = j * 0.026 + i * 2.094,
          r = 45 + j * 0.36;
        b(
          180 + Math.cos(a) * r,
          300 + Math.sin(a) * r * 0.7,
          5,
          4,
          ["#ac65ed", "#ff984e", "#fecfab"][i],
        );
      }
    orb(c, 180, 300, 65, "#ff9c46");
    orb(c, 180, 300, 59, "#fff6b3");
    orb(c, 180, 300, 55, "#040519");
  }
}
export function motion(c: C, g: Game, id: number, t: number) {
  const b = pen(c);
  if (id === 18 || id === 19) {
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 14; j++)
        b(
          390 - ((i * 121 + t * 183) % 500) + j * 5,
          ((t * 146 + i * 213) % 710) - j * 3,
          6,
          j === 0 ? 5 : 2,
          j < 5 ? "#fffec3" : "#b4f1ff70",
        );
  } else if (id === 15) {
    for (let j = 0; j < 3; j++) {
      const angle = t * 0.9 + j * 2.094;
      for (let i = 0; i < 11; i++)
        b(
          179 + i * 7 * Math.cos(angle),
          188 + i * 7 * Math.sin(angle),
          6,
          6,
          "#b0eafe",
        );
    }
  } else if (id === 17) {
    for (let j = 0; j < 30; j++) {
      const a = j * 2.4 + t * 0.7,
        r = 160 - ((t * 45 + j * 8) % 150);
      b(180 + r * Math.cos(a), 300 + r * Math.sin(a), 3, 4, "#fff2b4");
    }
  } else if (id === 12) {
    const x = ((t * 36) % 640) - 245;
    for (let j = 0; j < 4; j++) {
      const X = x + j * 56;
      b(X, 161, 54, 22, "#202f59");
      b(X, 157, 54, 5, "#f6644c");
      b(X, 177, 54, 4, "#ffe385");
      for (let k = 0; k < 4; k++) b(X + 5 + k * 12, 165, 8, 8, "#ffefb1");
      for (const dx of [9, 40]) b(X + dx, 182, 7, 6, "#3f3965");
    }
    b(x + 208, 144, 10, 14, "#354360");
    for (let j = 0; j < 5; j++)
      b(x + 207 - j * 13, 140 - j * 5, 8 + j * 3, 5, "#ffffffb0");
  } else if (id === 13) {
    const beat = Math.floor(t / 0.32);
    for (let j = 0; j < 10; j++)
      b(8 + j * 36, 224, 5, 5 + ((beat + j * 13) % 5) * 6, "#90fff2");
  }
}
