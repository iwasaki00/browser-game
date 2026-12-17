import {
  dirs,
  S,
  metrics,
  valid,
  norm,
  x,
  y,
  variants,
  type Cells,
  sort,
} from "./geometry.ts";
import { random, expose, type Config, type Problem } from "./generator.ts";
import { canonical } from "./quality.ts";
import { solve, type Public } from "./solver.ts";
import { adapt, type Board } from "./asset.ts";
import { assess } from "./difficulty.ts";
export const styles = [
  "左右",
  "上下",
  "点",
  "90°",
  "成長",
  "長方形削減",
  "長方形追加",
  "穴",
  "境界1",
  "境界2",
];
function transform(q: number, s: string, offset = 0) {
  const a = x(q),
    b = y(q);
  return s === "左右"
    ? offset - a + b * S
    : s === "上下"
      ? a + (offset - b) * S
      : s === "点"
        ? offset - a - b * S
        : offset - b + a * S;
}
export function symmetry(cells: Cells, parts: Cells[], s: string) {
  const t = cells.map((p) => transform(p, s)),
    delta = cells[0] - Math.min(...t);
  return {
    board: String(sort(t.map((q) => q + delta))) === String(cells),
    partition: parts.length
      ? parts.every((a) =>
          parts.some(
            (b) =>
              String(b) === String(sort(a.map((q) => transform(q, s) + delta))),
          ),
        )
      : null,
  };
}
function makeBoard(c: Config, s: string, parent?: Public) {
  const rng = random(c.seed),
    n = c.shape.length * c.count;
  const pick = <T>(a: T[]) => a[Math.floor(rng() * a.length)];
  const sym = styles.slice(0, 4).includes(s);
  const offset = n % 2 ? 0 : 1;
  function orbit(q: number) {
    const a = new Set([q]);
    if (sym)
      for (let i = 0; i < 3; i++) {
        q = transform(q, s, offset);
        a.add(q);
      }
    return [...a];
  }
  let b = orbit(0),
    removed: number[] = [];
  if (s === "90°" && n % 4 > 1) throw Error("90°の面積条件");
  if (s.startsWith("境界")) {
    if (
      !parent ||
      parent.cells.length !== n ||
      String(parent.shape) !== String(c.shape) ||
      parent.r !== c.r ||
      parent.f !== c.f
    )
      throw Error("親と条件が不一致");
    b = parent.cells.slice();
    for (let i = 0; i < Number(s.slice(-1)); i++) {
      const options = b.filter(
        (q) =>
          dirs.some((d) => !b.includes(q + d)) &&
          valid(
            b.filter((p) => p !== q),
            b.length - 1,
          ),
      );
      if (!options.length) throw Error("削除不可");
      const q = pick(options);
      removed.push(q);
      b = b.filter((p) => p !== q);
    }
  } else if (s.startsWith("長方形") || s === "穴") {
    const w = Math.max(2, Math.round(Math.sqrt(n * c.ratio))),
      h = Math.max(
        1,
        s === "長方形追加"
          ? Math.floor(n / w)
          : Math.ceil((n + Number(s === "穴")) / w),
      );
    if (w > 160 || h > 160) throw Error("寸法超過");
    b = Array.from(
      { length: w * h },
      (_, i) => (i % w) + Math.floor(i / w) * S,
    );
    if (s === "穴") {
      if (w < 3 || h < 3) throw Error("穴の寸法不足");
      b = b.filter((q) => q !== Math.floor(w / 2) + Math.floor(h / 2) * S);
    }
    while (b.length > n) {
      const opts = b
        .filter((q) => [0, w - 1].includes(x(q)) || [0, h - 1].includes(y(q)))
        .filter((q) =>
          valid(
            b.filter((p) => p !== q),
            b.length - 1,
          ),
        );
      if (!opts.length) throw Error("削減不可");
      const q = pick(opts);
      b = b.filter((p) => p !== q);
    }
  }
  while (b.length < n) {
    const front = [...new Set(b.flatMap((q) => dirs.map((d) => q + d)))].filter(
      (q) =>
        !b.includes(q) &&
        !removed.includes(q) &&
        orbit(q).length <= n - b.length,
    );
    if (!front.length) throw Error("面積調整不可");
    b.push(...orbit(pick(front)));
  }
  b = norm(b);
  if (!valid(b, n)) throw Error("面積・連結不正");
  if (sym && !symmetry(b, [], s).board) throw Error("対称性不成立");
  if (s === "穴" && !metrics(b).holes) throw Error("穴消失");
  return b;
}
function filter(p: Public) {
  const set = new Set(p.cells),
    covered = new Set<number>(),
    weights = new Set<number>();
  const black = (a: Cells) => a.filter((q) => (x(q) + y(q)) % 2 === 0).length;
  const by = new Map<number, Cells[]>();
  for (const form of variants(p.shape, p.r, p.f))
    for (const q of p.cells) {
      const row = form.map((z) => z - form[0] + q);
      if (row.every((z) => set.has(z))) {
        weights.add(black(row));
        for (const z of row) {
          covered.add(z);
          if (!by.has(z)) by.set(z, []);
          by.get(z)!.push(row);
        }
      }
    }
  if (covered.size !== set.size) return "候補なし";
  const forced = new Set([...by.values()].filter((a) => a.length === 1).flat());
  if (new Set([...forced].flat()).size !== forced.size * p.shape.length)
    return "強制配置衝突";
  let sums = new Set([0]);
  for (let i = 0; i < p.cells.length / p.shape.length; i++)
    sums = new Set([...sums].flatMap((n) => [...weights].map((w) => n + w)));
  return sums.has(black(p.cells)) ? "" : "市松不成立";
}
export function features(p: Problem) {
  const {
    cells,
    result: { counts, rows },
  } = p;
  let edges = 0;
  const degree = rows.map(() => 0);
  rows.forEach((row, i) => {
    for (let j = 0; j < i; j++)
      if (row.some((q) => rows[j].includes(q))) {
        edges++;
        degree[i]++;
        degree[j]++;
      }
  });
  return {
    counts,
    forced: cells.filter((_, i) => counts[i] === 1),
    edges,
    degree,
    conflict: (2 * edges) / Math.max(1, rows.length * (rows.length - 1)),
    cuts: cells.filter(
      (q) =>
        !valid(
          cells.filter((z) => z !== q),
          cells.length - 1,
        ),
    ),
    local: cells.filter((q) =>
      dirs.every((d) => cells.includes(q + d) === cells.includes(q - d)),
    ).length,
    forms: variants(p.shape).length,
  };
}
export function structural(c: Config, s: string, parent?: Public) {
  let cells: Cells;
  try {
    cells = makeBoard(c, s, parent);
  } catch (e) {
    return { status: "FAILED", reason: String(e) };
  }
  const board: Board = { cells, shape: c.shape, r: c.r, f: c.f };
  const m = metrics(cells);
  if (m.w > c.width || m.h > c.height)
    return { status: "FAILED", reason: "寸法超過" };
  const key = canonical(board);
  if (s.startsWith("境界") && parent && key === canonical(parent))
    return { status: "FAILED", reason: "親と同一" };
  const reason = filter(board);
  const mode = s.startsWith("境界")
    ? "A10"
    : styles.slice(0, 4).includes(s)
      ? "A8"
      : "A9";
  if (reason && mode === "A9")
    return { board, status: "UNSOLVABLE", reason, key };
  const exact = solve(board, c.limit),
    status = exact.status;
  const sym =
    mode === "A8" ? symmetry(cells, exact.answers[0] ?? [], s) : undefined;
  const p =
    status === "UNIQUE"
      ? adapt(board, exact, c, mode + "-" + c.seed + "-" + key)
      : undefined;
  return {
    board,
    key,
    status,
    reason: reason || status,
    sym,
    p,
    analysis: p ? assess(p, "NORMAL") : undefined,
  };
}
