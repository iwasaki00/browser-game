import { variants, valid, sort, norm, type Cells } from "./geometry.ts";
export type Public = {
  dual?: import("./dual.ts").Dual;
  cells: Cells;
  shape: Cells;
  r: boolean;
  f: boolean;
};
export type Limits = { ms: number; nodes: number };
export type Status =
  | "UNSOLVABLE"
  | "UNIQUE"
  | "MULTIPLE"
  | "TIMEOUT"
  | "NODE_LIMIT"
  | "CANCELLED"
  | "ERROR";
export function verify({ cells, shape, r, f }: Public, parts: Cells[]) {
  const allowed = variants(shape, r, f).map(String);
  return (
    valid(shape, shape.length) &&
    valid(cells, cells.length) &&
    parts.every((a) => allowed.includes(String(norm(a)))) &&
    String(sort(parts.flat())) === String(sort([...cells]))
  );
}
export function solve(
  { cells, shape, r, f }: Public,
  limit: Limits,
  cancel = () => false,
  trace = false,
  allowed?: (row: Cells) => boolean,
) {
  const start = performance.now();
  const rows: Cells[] = [],
    answers: Cells[][] = [],
    log: string[] = [];
  const index = new Map(cells.map((p, i) => [p, i]));
  const by = cells.map(() => [] as number[]);
  const masks: bigint[] = [],
    bits = cells.map((_, i) => 1n << BigInt(i));
  let nodes = 0,
    backtracks = 0,
    depth = 0;
  function check() {
    if (cancel()) throw "CANCELLED";
    if (performance.now() - start >= limit.ms) throw "TIMEOUT";
  }
  function record(s: string) {
    if (trace && log.length < 300) log.push(s);
  }
  const path: number[] = [];
  function search(used: bigint) {
    check();
    if (nodes >= limit.nodes) throw "NODE_LIMIT";
    nodes++;
    depth = Math.max(depth, path.length);
    if (path.length * shape.length === cells.length) {
      answers.push(path.map((i) => rows[i]));
      record("解 " + answers.length);
      return;
    }
    let best: number[] | undefined;
    for (let i = 0; i < cells.length; i++) {
      if (used & bits[i]) continue;
      const options = by[i].filter((j) => !(used & masks[j]));
      if (!options.length) return;
      if (!best || options.length < best.length) best = options;
      if (best.length === 1) break;
    }
    for (const j of best!) {
      const before = answers.length;
      path.push(j);
      if (trace) record(path.length + " → #" + (j + 1));
      search(used | masks[j]);
      path.pop();
      if (answers.length >= 2) return;
      if (before === answers.length) {
        backtracks++;
        if (trace) record("戻る #" + (j + 1));
      }
    }
  }
  let status: Status;
  try {
    check();
    if (
      !valid(shape, shape.length) ||
      !cells.length ||
      index.size !== cells.length
    )
      throw "ERROR";
    // Only the first (row-major) tile is anchored. Each translated row occurs once.
    for (const b of variants(shape, r, f))
      for (const p of cells) {
        check();
        const row = b.map((q) => q - b[0] + p);
        if (!row.every((q) => index.has(q)) || (allowed && !allowed(row)))
          continue;
        let mask = 0n;
        for (const q of row) {
          const i = index.get(q)!;
          mask |= bits[i];
          by[i].push(rows.length);
        }
        masks.push(mask);
        rows.push(row);
      }
    search(0n);
    check();
    status =
      answers.length === 2
        ? "MULTIPLE"
        : answers.length
          ? "UNIQUE"
          : "UNSOLVABLE";
  } catch (e) {
    status =
      e === "CANCELLED" || e === "TIMEOUT" || e === "NODE_LIMIT" ? e : "ERROR";
    record(String(e));
  }
  const counts = by.map((list) => list.length);
  return {
    status,
    answers,
    rows,
    counts,
    forced: new Set(by.filter((b) => b.length === 1).flat()).size,
    nodes,
    depth,
    backtracks,
    log,
    ms: performance.now() - start,
  };
}
