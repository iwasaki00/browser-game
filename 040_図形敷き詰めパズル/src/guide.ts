import { dualRegions, typed } from "./dualPlay.ts";
import { complete } from "./dual.ts";
import { dirs, norm, variants, sort, type Cells, x, y } from "./geometry.ts";
import { solve, verify, type Public, type Limits } from "./solver.ts";
import { logical, type Logic } from "./logic.ts";
export type Edges = Record<string, "JOIN" | "WALL">;
export const blank = () => ({
  parts: [] as Cells[],
  edges: {} as Edges,
  notes: {} as Record<string, string>,
  excluded: [] as string[],
});
export type Position = ReturnType<typeof blank>;
export const edge = (a: number, b: number) =>
  [Math.min(a, b), Math.max(a, b)].join();
export const pair = (key: string) => key.split(",").map(Number);
export function compatible(row: Cells, edges: Edges) {
  return Object.entries(edges).every(([key, v]) => {
    const [a, b] = pair(key),
      u = row.includes(a),
      w = row.includes(b);
    return v === "JOIN" ? u === w : !(u && w);
  });
}
// Only explicit JOIN chains establish membership. Walls can enclose a
// whole piece if the entire reachable space has exactly the required area.
export function regions(p: Public, s: Position) {
  if (p.dual) return dualRegions(p.dual, s);
  const parts = s.parts.slice(),
    forms = variants(p.shape, p.r, p.f).map(String);
  for (const joinsOnly of [true, false]) {
    const remaining = new Set(
      p.cells.filter((q) => !parts.some((b) => b.includes(q))),
    );
    while (remaining.size) {
      const group = [remaining.values().next().value!];
      remaining.delete(group[0]);
      for (const q of group)
        for (const d of dirs) {
          const e = s.edges[edge(q, q + d)];
          if (
            (joinsOnly ? e === "JOIN" : e !== "WALL") &&
            remaining.delete(q + d)
          )
            group.push(q + d);
        }
      if (
        group.length === p.shape.length &&
        forms.includes(String(norm(group))) &&
        compatible(group, s.edges) &&
        (joinsOnly || Object.values(s.edges).includes("WALL"))
      )
        parts.push(sort(group));
    }
  }
  return parts;
}
export function cleared(p: Public, s: Position) {
  const parts = regions(p, s);
  return (
    parts.every((b) => compatible(b, s.edges)) &&
    (p.dual ? complete(p.dual, typed(p.dual, parts)) : verify(p, parts))
  );
}
export function residual(p: Public, s: Position, parts = s.parts) {
  const occupied = parts.flat();
  return { ...p, cells: p.cells.filter((q) => !occupied.includes(q)) };
}
export function check(p: Public, s: Position, limit: Limits) {
  const occupied = s.parts.flat(),
    forms = variants(p.shape, p.r, p.f).map(String);
  if (
    new Set(occupied).size !== occupied.length ||
    occupied.some((q) => !p.cells.includes(q)) ||
    s.parts.some(
      (b) => !forms.includes(String(norm(b))) || !compatible(b, s.edges),
    )
  )
    return "UNSOLVABLE";
  const left = residual(p, s);
  if (!left.cells.length) return "UNIQUE";
  return solve(
    left,
    limit,
    () => false,
    false,
    (row) => compatible(row, s.edges),
  ).status;
}
const loc = (q: number) => y(q) + 1 + "行" + (x(q) + 1) + "列";
export function explain(l: Logic, index: number) {
  const step = l.steps[index],
    { cell, level, reason, conflict, before } = step;
  const row = l.rows[step.id],
    choices = before.active
      .filter((i) => l.rows[i].includes(cell))
      .map((i) => l.rows[i]);
  const focus = [
    "",
    "このマスを覆う向きを数えましょう。",
    "このマスへの道をふさぐ置き方があります。",
    "取り残される区画の広さに注目。",
    "ここで矛盾する仮置きを探します。",
    "いつも一緒になるマスを探しましょう。",
    "同時に覆えるか考えましょう。",
    "黒と白の数に注目。",
    "仮置きの先まで追ってみましょう。",
  ][level];
  const detail =
    level === 1
      ? "ここを覆える置き方は1通りだけです。"
      : level === 2
        ? "斜線の位置に置くと、青枠のマスを覆う候補がすべて消えます。"
        : level === 5
          ? "注目マスを覆う全候補がもう一方も含みます。2マスを分ける置き方は使えません。"
          : reason;
  return {
    level,
    cell,
    row,
    choices,
    conflict,
    focus: loc(cell) + "　" + focus,
    detail,
    conclusion:
      level === 1
        ? "この図形を確定できます。"
        : "斜線の置き方を候補から除外できます。",
    proof: step.proof?.map((a) => a.reason),
    fixed: before.fixed.map((i) => l.rows[i]),
    remaining: before.active.length,
  };
}
export type Move = ReturnType<typeof explain>;
export const stage = (m: Move, k: number) => ({
  text: [m.focus, m.detail, m.conclusion][k - 1],
  focus: m.cell,
  row: k === 3 || (k === 2 && m.level !== 1) ? m.row : [],
  conflict: k > 1 ? m.conflict : [],
  apply: k === 3,
});
export type Result = {
  status: string;
  move?: Move;
  repair?: { key: string; cells: Cells }[];
  moves?: Move[];
  exact?: string;
};
export function guide(
  p: Public,
  s: Position,
  basic = true,
  limit = { ms: 600, nodes: 100000 },
  onlyCheck = false,
): Result {
  const exact = check(p, s, limit);
  if (exact === "UNSOLVABLE") {
    const repair: NonNullable<Result["repair"]> = [],
      end = performance.now() + 300;
    for (const [i, cells] of s.parts.entries()) {
      if (performance.now() > end) break;
      if (
        ["UNIQUE", "MULTIPLE"].includes(
          check(
            p,
            { ...s, parts: s.parts.filter((_, j) => j !== i) },
            { ...limit, ms: 50 },
          ),
        )
      )
        repair.push({ key: "領域 " + (i + 1), cells });
    }
    for (const key of Object.keys(s.edges)) {
      if (performance.now() > end) break;
      const edges = { ...s.edges };
      delete edges[key];
      if (
        ["UNIQUE", "MULTIPLE"].includes(
          check(p, { ...s, edges }, { ...limit, ms: 50 }),
        )
      )
        repair.push({
          key: "線 " + loc(pair(key)[0]) + "〜" + loc(pair(key)[1]),
          cells: pair(key),
        });
    }
    return { status: "CONTRADICTION", repair, exact };
  }
  if (!["UNIQUE", "MULTIPLE"].includes(exact)) return { status: exact, exact };
  if (onlyCheck || cleared(p, s)) return { status: "OK", exact };
  const left = residual(p, s, regions(p, s));
  const banned = new Set(s.excluded);
  for (const level of basic ? [3, 8] : [8]) {
    const l = logical(left, {
      level,
      depth: 3,
      ...limit,
      firstOnly: true,
      localFirst: true,
      allowed: (b) => compatible(b, s.edges) && !banned.has(String(b)),
    });
    if (l.steps[0]?.level)
      return { status: "MOVE", move: explain(l, 0), exact };
    if (l.status !== "STALLED")
      return {
        status: l.status === "CONTRADICTION" ? "ERROR" : l.status,
        exact,
      };
  }
  return { status: "STALLED", exact };
}
export function replayMoves(p: Public): Result {
  for (const level of [3, 8]) {
    const l = logical(p, { level, depth: 3, ms: 1200, maxLog: 400 });
    if (l.status.startsWith("SOLVED") || level === 8)
      return {
        status: l.status,
        moves: l.steps.flatMap((s, i) => (s.level ? [explain(l, i)] : [])),
      };
  }
  return { status: "STALLED" };
}
