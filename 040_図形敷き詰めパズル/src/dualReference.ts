import type { Dual, PartialBoard, Row, Budget } from "./dual.ts";
// Independent coordinate enumeration. No geometry, MRV, key or placement helpers.
export function reference(p: Dual, b: PartialBoard = {}, budget: Budget = {}) {
  const free = new Set(p.cells),
    solutions: Row[][] = [],
    path: Row[] = [];
  const eq = (a: Row, t: Row) =>
    t.shapeId === a.shapeId &&
    a.cells.length === t.cells.length &&
    a.cells.every((x) => t.cells.includes(x));
  const forms = p.pieces.map((t) => {
    const set = new Map<string, number[]>();
    for (const sign of t.flip ? [1, -1] : [1])
      for (let k = 0; k < (t.rotate ? 4 : 1); k++) {
        const xs = t.shape
          .map((q) => {
            let x = (q % 1024) * sign,
              y = Math.floor(q / 1024);
            for (let j = 0; j < k; j++) [x, y] = [-y, x];
            return x + y * 1024;
          })
          .sort((a, b) => a - b);
        const d = xs.map((c) => c - xs[0]);
        set.set(d.join(), d);
      }
    return [...set.values()];
  });
  let nodes = 0,
    stop = "";
  function walk(left: number[]) {
    if (budget.cancel?.()) {
      stop = "CANCELLED";
      return;
    }
    if (nodes >= (budget.limit ?? 100000)) {
      stop = "TIMEOUT";
      return;
    }
    nodes++;
    if (!free.size) {
      if (
        left.every((n) => n === 0) &&
        (!b.fixed ||
          (new Set(b.fixed.map((r) => path.findIndex((q) => eq(q, r)))).size ===
            b.fixed.length &&
            b.fixed.every((r) => path.some((q) => eq(q, r)))))
      )
        solutions.push(path.slice());
      return;
    }
    const anchor = Math.min(...free);
    for (let i = 0; i < p.pieces.length; i++)
      if (left[i])
        for (const ds of forms[i]) {
          const cells = ds.map((d) => anchor + d),
            row = { shapeId: p.pieces[i].shapeId, cells };
          if (
            !cells.every((c) => free.has(c)) ||
            b.excluded?.some((t) => eq(row, t)) ||
            b.fixed?.some(
              (t) => t.cells.some((c) => cells.includes(c)) && !eq(row, t),
            )
          )
            continue;
          const hit = (edge: number[]) =>
            edge.filter((x) => cells.includes(x)).length;
          if (
            b.join?.some((e) => hit(e) === 1) ||
            b.wall?.some((e) => hit(e) === 2)
          )
            continue;
          cells.forEach((c) => free.delete(c));
          path.push(row);
          left[i]--;
          walk(left);
          left[i]++;
          path.pop();
          cells.forEach((c) => free.add(c));
          if (stop || solutions.length === 2) return;
        }
  }
  walk(p.pieces.map((t) => t.count));
  return {
    status: stop || ["NO SOLUTION", "UNIQUE", "MULTIPLE"][solutions.length],
    nodes,
    solutions,
  };
}
