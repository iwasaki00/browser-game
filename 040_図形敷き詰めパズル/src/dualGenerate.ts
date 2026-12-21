import { dirs, metrics, norm, variants, x, y } from "./geometry.ts";
import { checkPieces, type Dual, type Piece } from "./dual.ts";
export const methods = [
  "D1 RANDOM",
  "D2 COMPACT",
  "D3 RECTANGLE",
  "D4 INTERLOCK",
  "D5 BALANCED",
  "D6 ADAPTIVE",
];
export function random(seed: number) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
export type Weight = {
  pair: string;
  counts: string;
  mode: number;
  weight: number;
};
export function policy(
  history: Weight[],
  pair: string,
  counts: string,
  seed: number,
) {
  const pool = history.filter(
    (w) => w.pair === pair && (!counts || counts === w.counts),
  );
  if (!pool.length) throw Error("この条件の学習記録がありません");
  let n = random(seed ^ 0x1ab122)() * pool.reduce((a, b) => a + b.weight, 0);
  return pool.find((t) => (n -= t.weight) <= 0) || pool[0];
}
export function grow(pieces: Piece[], seed: number, mode: number): Dual {
  checkPieces(pieces);
  const rng = random(seed),
    pick = <T>(v: T[]) => v[Math.floor(rng() * v.length)];
  const bag = pieces.flatMap((t, i) => Array(t.count).fill(i) as number[]);
  const shapes = pieces.map((t) => variants(t.shape, t.rotate, t.flip));
  const board = new Map<number, number>();
  while (bag.length) {
    const i = bag.splice(Math.floor(rng() * bag.length), 1)[0];
    let best = -Infinity,
      chosen: number[] = [];
    const edge = [...board.keys()].filter((c) =>
      dirs.some((d) => !board.has(c + d)),
    );
    const attempts = mode === 1 ? 1 : 30;
    for (let a = 0; a < attempts || (!chosen.length && a < 300); a++) {
      const shape = pick(shapes[i]);
      const offset = board.size ? pick(edge) + pick(dirs) - pick(shape) : 0;
      const cells = shape.map((c) => c + offset);
      if (cells.some((c) => board.has(c))) continue;
      const all = [...board.keys(), ...cells],
        w = Math.max(...all.map(x)) - Math.min(...all.map(x)) + 1,
        h = Math.max(...all.map(y)) - Math.min(...all.map(y)) + 1;
      let contact = 0,
        mixed = 0;
      for (const c of cells)
        for (const d of dirs)
          if (board.has(c + d)) {
            contact++;
            if (board.get(c + d) !== i) mixed++;
          }
      const near = cells.reduce(
        (s, c) =>
          s +
          [...board].filter(
            ([v, j]) =>
              j !== i && Math.abs(x(v) - x(c)) + Math.abs(y(v) - y(c)) <= 3,
          ).length,
        0,
      );
      const value =
        [
          0,
          0,
          contact * 2 + (all.length / (w * h)) * 6,
          -(w * h - all.length) - Math.abs(w - h) * 0.5,
          mixed * 3 + contact * 0.3,
          near / cells.length + mixed * 0.6 - Math.abs(w - h) * 0.25,
        ][mode] +
        rng() * 0.8;
      if (value > best) {
        best = value;
        chosen = cells;
      }
    }
    if (!chosen.length) throw Error("接続候補なし");
    chosen.forEach((c) => board.set(c, i));
  }
  return {
    format: 5,
    kind: "DUAL",
    pieces,
    seed,
    method: methods[mode - 1],
    cells: norm([...board.keys()]),
  };
}
export function quality(p: Dual) {
  const m = metrics(p.cells),
    aspect = Math.max(m.ratio, 1 / m.ratio),
    cell = Math.floor(Math.min(364 / m.w, 432 / m.h));
  const score = Math.round(
    60 + 40 * m.density - 5 * m.holes - 2 * m.tips - 7 * (aspect - 1),
  );
  return {
    ...m,
    cell,
    score,
    pass:
      score >= 65 &&
      cell >= 32 &&
      m.holes <= 1 &&
      m.tips <= 6 &&
      aspect <= 2.2 &&
      p.cells.length <= 40 &&
      p.cells.length >= 10,
  };
}
