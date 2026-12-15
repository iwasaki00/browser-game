import { dirs, x, y, flood, type Cells } from "./geometry.ts";
import type { State, Rule } from "./logic.ts";
export function relations(s: State, rows: Cells[]) {
  const same: number[][] = [],
    apart: number[][] = [];
  const alive = new Set(s.left);
  const by = new Map<number, Set<number>[]>();
  for (const i of s.active) {
    const row = new Set(rows[i]);
    for (const p of row) {
      if (!by.has(p)) by.set(p, []);
      by.get(p)!.push(row);
    }
  }
  for (const p of s.left) {
    const choices = by.get(p);
    if (!choices?.length) continue;
    for (const q of choices[0])
      if (q !== p && choices.every((a) => a.has(q))) same.push([p, q]);
    for (const d of dirs)
      if (d > 0 && alive.has(p + d) && !choices.some((a) => a.has(p + d)))
        apart.push([p, p + d]);
  }
  return { same, apart };
}
export function common(s: State, rows: Cells[]): Rule | undefined {
  for (const [p, q] of relations(s, rows).same) {
    const id = s.active.find(
      (i) => rows[i].includes(q) && !rows[i].includes(p),
    );
    if (id !== undefined)
      return {
        id,
        level: 5,
        cell: p,
        conflict: [q],
        reason: "全候補で同じ領域になる2マスを分断します",
        pair: [p, q],
      };
  }
}
export function conflict(s: State, rows: Cells[], check: () => void) {
  const choices = s.left
    .slice(0, 14)
    .map((p) => s.active.filter((i) => rows[i].includes(p)));
  for (let i = 0; i < choices.length; i++)
    for (let j = 0; j < i; j++) {
      const a = choices[i],
        b = choices[j];
      if (!a.length || !b.length || a.length > 10 || b.length > 10) continue;
      check();
      if (
        !a.some((u) =>
          b.some((v) => u === v || !rows[u].some((p) => rows[v].includes(p))),
        )
      )
        return [s.left[i], s.left[j]];
    }
}
const blacks = (a: Cells) => a.filter((p) => (x(p) + y(p)) & 1).length;
export function coloring(
  s: State,
  rows: Cells[],
  n: number,
  check: () => void,
) {
  const left = new Set(s.left);
  while (left.size) {
    check();
    const old = [...left];
    flood(left, old[0]);
    const region = old.filter((p) => !left.has(p));
    if (region.length % n) continue;
    const set = new Set(region),
      weights = new Set(
        s.active.filter((i) => set.has(rows[i][0])).map((i) => blacks(rows[i])),
      );
    let sums = new Set([0]);
    for (let k = 0; k < region.length / n; k++) {
      const next = new Set<number>();
      for (const a of sums) for (const w of weights) next.add(a + w);
      sums = next;
    }
    const target = blacks(region);
    if (!sums.has(target)) return { region, target, weights: [...weights] };
  }
}
