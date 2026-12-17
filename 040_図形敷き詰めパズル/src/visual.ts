import { edge, pair, stage, type Position, type Move } from "./guide.ts";
import { x, y, type Cells } from "./geometry.ts";
export const $ = (id: string) => document.getElementById(id)!;
export const btn = (id: string, label: string) =>
  '<button id="' + id + '">' + label + "</button>";
export function mark(board: HTMLElement, q: number, c: string) {
  board.querySelector('[data-q="' + q + '"]')?.classList.add(c);
}
export function illustrate(board: HTMLElement, m: Move, k: number) {
  const v = stage(m, k);
  for (const q of v.row) mark(board, q, m.level === 1 ? "yes" : "no");
  for (const q of v.conflict) {
    mark(board, q, "why");
    if (m.level === 7 && (x(q) + y(q)) % 2) mark(board, q, "black");
  }
  mark(board, v.focus, "focus");
}
export function drawLines(board: HTMLElement, cells: Cells, s: Position) {
  board.querySelectorAll("em").forEach((el) => el.remove());
  for (const [i, el] of Array.from(board.querySelectorAll("i")).entries()) {
    const q = cells[i];
    for (const [j, d] of [-1024, 1, 1024, -1].entries())
      if (!cells.includes(q + d))
        el.style.setProperty(
          "border-" + ["top", "right", "bottom", "left"][j],
          "2px solid var(--outline)",
        );
    for (const d of [1, 1024]) {
      const key = edge(q, q + d),
        state = s.edges[key],
        memo = s.notes[key];
      if (!state && !memo) continue;
      const tag = document.createElement("em");
      tag.className = (d === 1 ? "vert " : "horiz ") + (state || "note");
      tag.textContent = state === "JOIN" ? "●" : state ? "" : memo;
      el.append(tag);
    }
    const notes = Object.entries(s.notes)
      .filter(([key]) =>
        key.startsWith("p")
          ? pair(key.slice(1)).includes(q)
          : key === String(q),
      )
      .map((a) => a[1]);
    if (notes.length) {
      const tag = document.createElement("em");
      tag.className = "note pin";
      tag.textContent = notes.join("").slice(-2);
      el.append(tag);
    }
  }
}
export function nearest(
  board: HTMLElement,
  cells: Cells,
  e: Pick<PointerEvent, "clientX" | "clientY">,
  dx = 0,
  dy = 0,
) {
  const rect = board.getBoundingClientRect(),
    u = rect.width / (Math.max(...cells.map(x)) + 1);
  const a = (e.clientX - rect.left) / u,
    b = (e.clientY - rect.top) / u;
  if (a < 0 || b < 0 || a > rect.width / u || b > rect.height / u) return "";
  let best = Math.min(0.49, 20 / u),
    key = "";
  for (const q of cells)
    for (const d of [1, 1024]) {
      if (!cells.includes(q + d)) continue;
      const dist = Math.hypot(
        a - x(q) - (d === 1 ? 1 : 0.5),
        b - y(q) - (d === 1 ? 0.5 : 1),
      );
      if (
        Math.hypot(dx, dy) > 5 &&
        dist > 0.28 &&
        (d === 1
          ? Math.abs(dx) > 2 * Math.abs(dy)
          : Math.abs(dy) > 2 * Math.abs(dx))
      )
        continue;
      if (dist < best) {
        best = dist;
        key = edge(q, q + d);
      }
    }
  return key;
}
export function candidates(board: HTMLElement, m: Move) {
  let i = 0;
  const button = document.createElement("button");
  button.textContent = "候補を見る（" + m.choices.length + "通り）";
  button.onclick = () => {
    board
      .querySelectorAll(".option")
      .forEach((el) => el.classList.remove("option"));
    for (const q of m.choices[i]) mark(board, q, "option");
    button.textContent = "点線の候補 " + ++i + " / " + m.choices.length;
    i %= m.choices.length;
  };
  return button;
}
