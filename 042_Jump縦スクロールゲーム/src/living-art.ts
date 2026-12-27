import { paintFox, poses, stamp } from "./sprites.ts";
import { type Town, names } from "./fox.ts";
import { creature, plant } from "./ecology.ts";
import { patterns } from "./catalog.ts";
import { type Citizen } from "./life.ts";
type C = CanvasRenderingContext2D;
export function accents(c: C, v: Town, t: number) {
  c.save();
  if (v.seen["actor/0"])
    creature(c, 6, 30 + ((t * 11) % 300), 131 + Math.sin(t) * 7, t, 2);
  if (v.seen["title/relay"])
    for (let j = 0; j < 2; j++)
      for (let k = 0; k < 12; k++) {
        c.fillStyle = k === 0 ? "white" : j ? "#ffa991" : "#ffdf68";
        c.globalAlpha = 1 - k / 12;
        c.fillRect(
          360 - ((t * 38 + j * 28) % 360) + k * 4,
          112 + j * 14 - k,
          4,
          4,
        );
      }
  c.globalAlpha = 1;
  if (v.life.day === 3)
    patterns.forEach((p, i) => {
      if (!v.seen["star/" + i]) return;
      c.strokeStyle = "#faffb8";
      c.fillStyle = "#fff";
      c.beginPath();
      p.forEach((x, j) => {
        const X = 40 + i * 67 + x * 0.36,
          Y = 92 + j * 17;
        c.lineTo(X, Y);
        c.fillRect(X - 2, Y - 2, 4, 4);
      });
      c.stroke();
    });
  if (v.seen["world/2"])
    v.plants.slice(0, 6).forEach((n, i) => {
      if (!n) return;
      c.save();
      c.translate(110 + 28 * i, 510);
      c.scale(0.42, 0.42);
      plant(c, i, n, 0, 0, t, v.life.day);
      c.restore();
    });
  const l = v.life;
  if (l.festival >= 0) {
    for (let i = 0; i < 21; i++) {
      const x = 15 + i * 16,
        y = 230 + Math.sin(i * 0.31) * 12;
      c.fillStyle = "#fff9bc";
      c.fillRect(x, y, 16, 2);
      c.fillStyle = ["#ff767b", "#7af6ff", "#ffe774"][i % 3];
      for (let j = 0; j < 5; j++)
        c.fillRect(x + j + 2, y + j * 2, 10 - 2 * j, 2);
    }
    if (l.fireworks)
      for (let n = 0; n < 3; n++) {
        const u = (t * 0.34 + n * 0.37) % 1;
        c.globalAlpha = Math.sin(Math.PI * u) * 0.87;
        for (let i = 0; i < 20; i++) {
          const a = (i * Math.PI) / 10,
            r = (1 - (1 - u) ** 3) * (i % 2 ? 32 : 55);
          c.fillStyle = ["#fff691", "#ffb0ee", "#9bffdf"][n];
          c.fillRect(
            64 + n * 112 + Math.cos(a) * r,
            130 + Math.sin(a) * r + u * u * 38,
            4,
            4,
          );
        }
      }
  }
  c.restore();
}
export function gallery(
  c: C,
  t: number,
  pose = -1,
  id = -1,
  gear: number[] = [],
) {
  const all = id === -1;
  c.fillStyle = "#121a3d";
  c.fillRect(0, 0, c.canvas.width, c.canvas.height);
  c.textAlign = "center";
  if (all) {
    const w = 78;
    names.forEach((name, i) => {
      c.font = "bold 11px system-ui";
      c.fillStyle = "#ffdd77";
      c.fillText(name, 133 + i * w, 19);
    });
    poses.forEach((name, j) => {
      const y = 30 + j * 50;
      c.fillStyle = j % 2 ? "#263661" : "#344778";
      c.fillRect(0, y, 720, 49);
      c.fillStyle = "#fff";
      c.font = "bold 13px system-ui";
      c.fillText(name, 48, y + 28);
      for (let i = 0; i < 8; i++) paintFox(c, i, j, t, 133 + i * w, y + 43, 2);
    });
  } else {
    c.fillStyle = "#91cef8";
    c.fillRect(0, 0, 300, 154);
    paintFox(c, id, pose, t, 150, 137, 6, 1, gear);
  }
}
export function graph(c: C, v: Town, t: number) {
  c.fillStyle = "#151e44";
  c.fillRect(0, 0, 300, 300);
  const ids = v.joined.flatMap((d, i) => (d ? [i] : []));
  const pos = ids.map((_, i) => [
    150 + Math.sin((i * 6.283) / ids.length) * 112,
    150 - Math.cos((i * 6.283) / ids.length) * 110,
  ]);
  for (const [i, id] of ids.entries())
    for (let j = i + 1; j < ids.length; j++) {
      const n = v.friend[id][ids[j]];
      if (!n) continue;
      c.strokeStyle = n >= 8 ? "#ffb872" : "#60cfbe";
      c.lineWidth = Math.min(5, 1 + Math.sqrt(n) / 2);
      c.beginPath();
      c.moveTo(pos[i][0], pos[i][1]);
      c.lineTo(pos[j][0], pos[j][1]);
      c.stroke();
    }
  ids.forEach((id, i) => {
    const [x, y] = pos[i];
    paintFox(c, id, 0, t + i, x, y + 10, 2);
    c.fillStyle = "#fff";
    c.textAlign = "center";
    c.font = "bold 11px system-ui";
    c.fillText(names[id], x, y + 24);
  });
}
export function paths(c: C, people: Citizen[]) {
  c.strokeStyle = "#24275e";
  c.lineWidth = 1;
  for (const p of people) {
    c.beginPath();
    c.moveTo(p.x, p.y);
    c.lineTo(p.dx, p.dy);
    c.stroke();
  }
}
