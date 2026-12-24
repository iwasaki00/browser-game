import {
  variants,
  norm,
  sort,
  metrics,
  dirs,
  x,
  y,
  type Cells,
} from "./geometry.ts";
import {
  exact,
  complete,
  reason,
  candidates,
  canonicalDual,
  solutionKey,
  type Dual,
  type Row,
} from "./dual.ts";
import { quality, grow, methods, type Weight } from "./dualGenerate.ts";
import { reference } from "./dualReference.ts";
import type { Entry } from "./bank.ts";
import type { Position, Move, Result } from "./guide.ts";
export const dualIntro =
  "AとBの2種類を、見本の個数ずつ使います。残り／必要数を見ながら、なぞるかタップして形を作ると自動判定します。直接配置では上の見本を選んでください。";
export function group(p: Dual) {
  const k = p.pieces
    .map((t) => t.shape.length)
    .sort()
    .join("+");
  return (
    ({ "3+3": 11, "3+4": 12, "4+4": 13 } as Record<string, number>)[k] ?? 14
  );
}
export const category = (a: Entry, n: number) =>
  n === 0
    ? true
    : a.dual
      ? n === 10 || n === group(a.dual)
      : n === -2 ||
        (n === -1 && a.sets.some((v) => v.startsWith("MINI "))) ||
        (n === 1 && a.shape.length <= 5) ||
        (n === 9 && a.shape.length >= 6) ||
        n === a.shape.length;
export const chooseBand = (n: number, r = Math.random()) =>
  n === -2 ? (r < 0.7 ? 1 : 9) : n || (r < 0.5 ? 1 : r < 0.8 ? 10 : 9);
export function identify(d: Dual, c: Cells) {
  const form = String(norm(c));
  return d.pieces.findIndex(
    (t) =>
      t.shape.length === c.length &&
      variants(t.shape, t.rotate, t.flip).some((q) => String(q) === form),
  );
}
export function typed(d: Dual, parts: Cells[]): Row[] {
  return parts.map((c) => ({
    shapeId: d.pieces[identify(d, c)]?.shapeId ?? -1,
    cells: sort([...c]),
  }));
}
export function remaining(d: Dual, parts: Cells[]) {
  const ids = parts.map((c) => identify(d, c));
  return d.pieces.map((t, i) => t.count - ids.filter((j) => j === i).length);
}
export function constraints(d: Dual, s: Position) {
  const edges = (v: string) =>
    Object.keys(s.edges)
      .filter((k) => s.edges[k] === v)
      .map((k) => k.split(",").map(Number));
  return {
    fixed: typed(d, s.parts),
    wall: edges("WALL"),
    join: edges("JOIN"),
    excluded: typed(
      d,
      s.excluded.map((k) => k.split(",").map(Number)),
    ),
  };
}
export function dualRegions(d: Dual, s: Position) {
  const parts = s.parts.slice();
  if (!Object.keys(s.edges).length) return parts;
  const b = constraints(d, s),
    left = new Set(d.cells.filter((c) => !parts.flat().includes(c)));
  const rows = candidates(d, b).filter((r) =>
    r.cells.every((c) => left.has(c)),
  );
  // A forced candidate is not a user confirmation. Require a component
  // explicitly connected by JOIN, or isolated by WALL.
  for (const joins of [true, false]) {
    const open = new Set(left);
    const groups: Cells[] = [];
    for (const start of open) {
      const group = [start];
      open.delete(start);
      for (const u of group)
        for (const k of dirs) {
          const e = s.edges[[Math.min(u, u + k), Math.max(u, u + k)].join()];
          if ((joins ? e === "JOIN" : e !== "WALL") && open.delete(u + k))
            group.push(u + k);
        }
      groups.push(sort(group));
    }
    const all = typed(d, [...s.parts, ...groups]);
    if (
      complete(d, all) &&
      all.every(
        (r) =>
          !b.join.some(
            ([a, c]) => r.cells.includes(a) !== r.cells.includes(c),
          ) &&
          !b.wall.some(([a, c]) => r.cells.includes(a) && r.cells.includes(c)),
      )
    )
      return all.map((r) => r.cells);
    for (const group of groups) {
      const options = rows.filter((r) =>
        r.cells.some((c) => group.includes(c)),
      );
      if (
        options.length !== 1 ||
        String(options[0].cells) !== String(group) ||
        parts.some((p) => p.some((c) => group.includes(c)))
      )
        continue;
      if (remaining(d, parts)[identify(d, group)] > 0) parts.push(group);
    }
  }
  return parts;
}
export function dualMove(d: Dual, s: Position, task: string): Result {
  const replay = task === "replay",
    b = replay ? {} : constraints(d, s);
  const state = exact(d, b);
  if (state.status === "NO SOLUTION") return { status: "CONTRADICTION" };
  if (state.status !== "UNIQUE" && state.status !== "MULTIPLE")
    return { status: state.status };
  if (task === "check") return { status: "OK" };
  const l = reason(d, b);
  if (["CANCELLED", "TIMEOUT"].includes(l.status)) return { status: l.status };
  const fixed = replay ? [] : s.parts.slice();
  const moves: Move[] = l.steps.map((m) => {
    const isPlace = m.action === "PLACE",
      cell = m.focus[0],
      id = d.pieces.findIndex((v) => v.shapeId === m.row.shapeId);
    const v: Move = {
      cell,
      level: isPlace ? 1 : 2,
      row: m.row.cells,
      choices: m.choices.map((r) => r.cells),
      conflict: m.focus,
      focus:
        y(cell) +
        1 +
        "行" +
        (x(cell) + 1) +
        "列に注目。残り A " +
        m.left[0] +
        "、B " +
        m.left[1],
      detail: m.hints[1],
      conclusion:
        (isPlace ? "強調した" : "斜線の") +
        "図形" +
        "AB"[id] +
        (isPlace ? "を確定できます。" : "を除外できます。"),
      proof: undefined,
      fixed: fixed.slice(),
      remaining: m.choices.length,
    };
    if (isPlace) fixed.push(v.row);
    return v;
  });
  if (replay && l.status === "SOLVED") return { status: l.status, moves };
  return moves.length
    ? { status: "MOVE", move: moves[0] }
    : { status: "STALLED" };
}
export function dualEntry(input: Dual, id?: string): Entry {
  const { cells, pieces, format, kind, method, seed } = input,
    d = { cells, pieces, format, kind, method, seed };
  if (
    kind !== "DUAL" ||
    format !== 5 ||
    cells.length > 40 ||
    String(norm(cells)) !== String(cells) ||
    !cells.every(
      (c) =>
        Number.isSafeInteger(c) &&
        x(c) >= 0 &&
        y(c) >= 0 &&
        x(c) < 40 &&
        y(c) < 40,
    ) ||
    !Number.isSafeInteger(seed) ||
    !methods.includes(method)
  )
    throw Error("DUAL形式不正");
  const q = quality(d);
  if (!q.pass) throw Error("表示条件外");
  const a = exact(d),
    ref = reference(d);
  if (
    a.status !== "UNIQUE" ||
    ref.status !== "UNIQUE" ||
    solutionKey(a.solutions[0]) !== solutionKey(ref.solutions[0])
  )
    throw Error("一意性未確認");
  const logic = reason(d);
  if (logic.status !== "SOLVED") throw Error("論理未完了");
  const solution = a.solutions[0];
  for (const m of logic.steps)
    if (
      solution.some((t) => String(t.cells) === String(m.row.cells)) !==
      (m.action === "PLACE")
    )
      throw Error("推理不一致");
  const grade = ["BEGINNER", "EASY", "NORMAL"][
    ["D-A", "D-B", "D-C"].indexOf(logic.difficulty)
  ];
  const key = canonicalDual(d),
    uses = Array.from(
      { length: 8 },
      (_, i) => logic.steps.filter((m) => m.rule === "M" + (i + 1)).length,
    );
  const count = pieces.reduce((n, t) => n + t.count, 0),
    start = logic.steps[0]?.rule === "M1" ? 1 : 0;
  const raw = {
    density: q.density,
    aspect: q.ratio,
    perimeter: q.perimeter,
    tips: q.tips,
    holes: q.holes,
    complexity: logic.score,
    start,
    variety: uses.filter(Boolean).length,
    chain: uses[0],
    logical: 1,
    target: grade,
    novelty: 1,
  };
  return {
    dual: d,
    id: id ?? "DU95-" + key,
    format: 5,
    shape: pieces[0].shape,
    r: true,
    f: true,
    cells,
    key,
    count,
    seed,
    mode: method,
    grade,
    parts: solution.map((r) => r.cells),
    unique: true,
    versions: {
      exact: "1.0.0",
      logical: "1.0.0",
      difficulty: 3,
      quality: "1.0.0",
    },
    min: 8 - [...uses].reverse().findIndex(Boolean),
    uses,
    quality: {
      grade,
      score: q.score,
      raw,
      values: { ...raw, target: 1 },
      reasons: [],
      accepted: true,
    },
    metrics: metrics(cells),
    checks: { exact: "UNIQUE", independent: true, logic: "SOLVED_LOGICALLY" },
    human: [],
    state: "VERIFIED",
    favorite: false,
    plays: 0,
    clears: 0,
    created: new Date().toISOString(),
    sets: id ? ["DUAL"] : [],
    legacyHash: "",
  };
}
export function verifyDual(a: Entry) {
  const d = a.dual!,
    v = dualEntry(d, a.id);
  if (
    a.format !== 5 ||
    a.key !== v.key ||
    (a.id !== "DS94-" + d.seed && a.id !== "DU95-" + a.key) ||
    a.r !== true ||
    a.f !== true ||
    !d.pieces.every((t) => t.rotate && t.flip) ||
    a.metrics.w !== v.metrics.w ||
    a.metrics.h !== v.metrics.h ||
    a.grade !== v.grade ||
    a.count !== v.count ||
    String(a.cells) !== String(v.cells) ||
    String(a.shape) !== String(v.shape) ||
    !complete(d, typed(d, a.parts))
  )
    throw Error("DUALデータが一致しません");
  return v;
}
export function safePosition(d: Dual, s: Position) {
  const b = constraints(d, s),
    occupied = s.parts.flat();
  if (
    b.fixed.some((r) => r.shapeId < 0) ||
    remaining(d, s.parts).some((n) => n < 0) ||
    occupied.some((c) => !d.cells.includes(c)) ||
    new Set(occupied).size !== occupied.length ||
    Object.values(s.edges).some((v) => v !== "JOIN" && v !== "WALL") ||
    !s.notes ||
    b.excluded.some((r) => r.shapeId < 0)
  )
    throw Error("保存領域不正");
  candidates(d, b);
}
export function generateDual(
  data: { bank: Dual[]; weights: Weight[] },
  band: number,
  grade: string,
  seen: Set<string>,
  seed: number,
) {
  const source = data.bank.filter((d) => band === 10 || group(d) === band);
  for (let j = 0; j < 65 && source.length; j++) {
    const t = source[Math.floor(Math.random() * source.length)];
    const pair = t.pieces.map((x) => x.shapeId).join("+"),
      counts = t.pieces.map((x) => x.count).join("+");
    const training = data.weights.filter(
      (w) => w.pair === pair && w.counts === counts,
    );
    const modes = training.flatMap(
      (w) => Array(w.weight).fill(w.mode) as number[],
    );
    const m =
      j % 3 === 0
        ? methods.indexOf(t.method) + 1
        : modes.length
          ? modes[Math.floor(Math.random() * modes.length)]
          : [1, 5, 4][j % 3];
    try {
      const d = grow(t.pieces, seed + j, m);
      if (!quality(d).pass || seen.has(canonicalDual(d))) continue;
      const a = dualEntry(d);
      if (a.grade === grade) return a;
    } catch (e) {
      if (
        !(e instanceof Error) ||
        !["一意性未確認", "論理未完了", "接続候補なし"].includes(e.message)
      )
        throw e;
    }
  }
  return null;
}
