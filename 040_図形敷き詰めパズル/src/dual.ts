import { catalog } from "./adaptive.ts";
import {
  norm,
  sort,
  dirs,
  valid,
  key,
  variants,
  rotate,
  flip,
} from "./geometry.ts";
export type Piece = {
  shapeId: number;
  shape: number[];
  count: number;
  rotate: boolean;
  flip: boolean;
};
export type Dual = {
  format: 5;
  kind: "DUAL";
  cells: number[];
  pieces: Piece[];
  seed: number;
  method: string;
};
export type Row = { shapeId: number; cells: number[] };
export type PartialBoard = {
  fixed?: Row[];
  wall?: number[][];
  join?: number[][];
  excluded?: Row[];
};
export type Budget = { limit?: number; cancel?: () => boolean };
export function piece(
  shapeId: number,
  count: number,
  rotate = true,
  flip = true,
): Piece {
  return { shapeId, shape: catalog[shapeId - 1], count, rotate, flip };
}
export function checkPieces(a: Piece[]) {
  if (
    a.length !== 2 ||
    a.some(
      (t) =>
        !catalog[t.shapeId - 1] ||
        !Number.isInteger(t.shapeId) ||
        String(t.shape) !== String(catalog[t.shapeId - 1]) ||
        !Number.isInteger(t.count) ||
        t.count < 1 ||
        t.count > 10 ||
        typeof t.rotate !== "boolean" ||
        typeof t.flip !== "boolean",
    ) ||
    key(a[0].shape) === key(a[1].shape)
  )
    throw Error("異なる2図形と各1〜10個を指定してください");
}
export function canonicalDual(p: Dual) {
  const types = p.pieces.slice().sort((a, b) => a.shapeId - b.shapeId);
  const forms = types.map((t) => variants(t.shape, t.rotate, t.flip));
  const keys: string[] = [];
  for (let f = 0; f < 2; f++)
    for (let i = 0; i < 4; i++) {
      const transform = (a: number[]) => {
        let b = f ? flip(a) : norm(a);
        for (let j = 0; j < i; j++) b = rotate(b);
        return String(b);
      };
      keys.push(
        transform(p.cells) +
          "|" +
          types
            .map((t, j) =>
              [
                t.shapeId,
                t.count,
                +t.rotate,
                +t.flip,
                forms[j].map(transform).sort().join("/"),
              ].join(":"),
            )
            .join("|"),
      );
    }
  return "DUAL5:" + keys.sort()[0];
}
export const rowKey = (r: Row) => r.shapeId + ":" + sort([...r.cells]);
export const solutionKey = (s: Row[]) => s.map(rowKey).sort().join("|");
export function candidates(p: Dual, b: PartialBoard = {}) {
  checkPieces(p.pieces);
  if (p.kind !== "DUAL" || p.format !== 5 || !valid(p.cells, p.cells.length))
    throw Error("盤面が不正です");
  const board = new Set(p.cells),
    rows: Row[] = [],
    excluded = new Set(b.excluded?.map(rowKey));
  for (const [a, c] of [...(b.wall || []), ...(b.join || [])])
    if (!board.has(a) || !board.has(c) || !dirs.includes(a - c))
      throw Error("境界が不正です");
  for (const t of p.pieces)
    for (const shape of variants(t.shape, t.rotate, t.flip))
      for (const anchor of board) {
        const cells = shape.map((x) => x - shape[0] + anchor),
          r = { shapeId: t.shapeId, cells };
        if (
          cells.every((x) => board.has(x)) &&
          !excluded.has(rowKey(r)) &&
          !b.wall?.some(([a, c]) => cells.includes(a) && cells.includes(c)) &&
          !b.join?.some(([a, c]) => cells.includes(a) !== cells.includes(c))
        )
          rows.push(r);
      }
  return rows;
}
type State = { open: number[]; left: number[]; rows: Row[]; placed: Row[] };
function place(p: Dual, s: State, r: Row): State {
  const left = s.left.slice();
  left[p.pieces.findIndex((t) => t.shapeId === r.shapeId)]--;
  return {
    left,
    placed: [...s.placed, r],
    open: s.open.filter((c) => !r.cells.includes(c)),
    rows: s.rows.filter((q) => !q.cells.some((c) => r.cells.includes(c))),
  };
}
function start(p: Dual, b: PartialBoard): State {
  let s: State = {
    left: p.pieces.map((t) => t.count),
    open: p.cells,
    rows: candidates(p, b),
    placed: [],
  };
  for (const r of b.fixed || []) {
    if (!s.rows.some((q) => rowKey(q) === rowKey(r)))
      return { ...s, left: [-1, -1] };
    s = place(p, s, r);
  }
  return s;
}
export function complete(p: Dual, rows: Row[]) {
  const s = start(p, { fixed: rows });
  return !s.open.length && s.left.every((n) => !n);
}
function inspect(p: Dual, s: State) {
  const [a, b] = p.pieces,
    [na, nb] = s.left;
  const components: { cells: number[]; pairs: number[][] }[] = [];
  const fail = (why: string) => ({
    why,
    components,
    rows: [] as Row[],
    by: new Map<number, Row[]>(),
  });
  if (
    na < 0 ||
    nb < 0 ||
    na * a.shape.length + nb * b.shape.length !== s.open.length
  )
    return fail("面積または残数が不一致");
  const rows = s.rows.filter((r) => (r.shapeId === a.shapeId ? na : nb));
  const by = new Map<number, Row[]>();
  for (const c of s.open) by.set(c, []);
  for (const r of rows) for (const c of r.cells) by.get(c)!.push(r);
  for (const v of by.values()) if (!v.length) return fail("覆えないマス");
  const rest = new Set(s.open);
  for (const root of rest) {
    const region = new Set([root]);
    rest.delete(root);
    for (const c of region)
      for (const d of dirs) if (rest.delete(c + d)) region.add(c + d);
    const cap = [0, 0];
    for (const r of rows)
      if (region.has(r.cells[0])) cap[+(r.shapeId === b.shapeId)]++;
    const pairs: number[][] = [];
    for (let i = 0; i <= Math.min(na, cap[0]); i++) {
      const j = (region.size - i * a.shape.length) / b.shape.length;
      if (Number.isInteger(j) && j >= 0 && j <= nb && j <= cap[1])
        pairs.push([i, j]);
    }
    components.push({ cells: [...region], pairs });
    if (!pairs.length) return fail("領域の面積・候補数が不一致");
  }
  // With a fixed area, the B count follows from the A total.
  const sums = (i: number, j: number) => {
    let v = new Set([0]);
    for (const part of components.slice(i, j)) {
      const next = new Set<number>();
      for (const x of v)
        for (const [y] of part.pairs) if (x + y <= na) next.add(x + y);
      v = next;
    }
    return v;
  };
  if (!sums(0, components.length).has(na))
    return fail("領域間の個数配分が不可能");
  components.forEach((part, i) => {
    const l = sums(0, i),
      r = sums(i + 1, components.length);
    part.pairs = part.pairs.filter(([v]) =>
      [...l].some((x) => r.has(na - v - x)),
    );
  });
  return { why: "", components, rows, by };
}
export function exact(p: Dual, b: PartialBoard = {}, budget: Budget = {}) {
  const begin = performance.now(),
    solutions: Row[][] = [];
  let nodes = 0,
    stop = "";
  function visit(s: State) {
    if (budget.cancel?.()) {
      stop = "CANCELLED";
      return;
    }
    if (nodes >= (budget.limit ?? 30000)) {
      stop = "TIMEOUT";
      return;
    }
    nodes++;
    const info = inspect(p, s);
    if (info.why) return;
    if (!s.open.length) {
      solutions.push(s.placed);
      return;
    }
    let choices = info.rows;
    for (const list of info.by.values())
      if (list.length < choices.length) choices = list;
    for (const r of choices) {
      visit(place(p, s, r));
      if (stop || solutions.length >= 2) return;
    }
  }
  visit(start(p, b));
  return {
    status: stop || ["NO SOLUTION", "UNIQUE", "MULTIPLE"][solutions.length],
    nodes,
    ms: performance.now() - begin,
    solutions,
  };
}
export function reason(p: Dual, b: PartialBoard = {}, budget: Budget = {}) {
  const begin = performance.now();
  let s = start(p, b),
    status = "PARTIAL",
    why = "",
    work = 0;
  const steps = [] as {
    rule: string;
    action: string;
    row: Row;
    focus: number[];
    left: number[];
    regions: ReturnType<typeof inspect>["components"];
    choices: Row[];
    hints: string[];
  }[];
  function outOfTime() {
    if (budget.cancel?.()) status = "CANCELLED";
    else if (++work > (budget.limit ?? 2000)) status = "TIMEOUT";
    else return false;
    return true;
  }
  loop: while (!outOfTime()) {
    const info = inspect(p, s);
    if (info.why) {
      status = "CONTRADICTION";
      why = info.why;
      break;
    }
    if (!s.open.length) {
      status = "SOLVED";
      break;
    }
    const move = (
      rule: string,
      row: Row,
      text: string,
      focus = row.cells,
      regions = info.components,
      choices = info.by.get(focus[0]) || [],
    ) => {
      const fixed = rule === "M1";
      steps.push({
        rule,
        action: fixed ? "PLACE" : "BAN",
        row,
        focus,
        left: s.left,
        regions,
        choices,
        hints: [
          "残り " + s.left.join(" / ") + "　注目マス " + focus.join(", "),
          text,
          "#" +
            row.shapeId +
            " [" +
            row.cells +
            "] を" +
            (fixed ? "確定" : "除外"),
        ],
      });
      s = fixed
        ? place(p, s, row)
        : { ...s, rows: s.rows.filter((q) => q !== row) };
    };
    const used = s.rows.find(
      (r) => !s.left[+(r.shapeId === p.pieces[1].shapeId)],
    );
    if (used) {
      move("M2", used, "この種類の残数は0");
      continue;
    }
    for (const [c, v] of info.by)
      if (v.length === 1) {
        move("M1", v[0], "このマスを覆える配置は1通り", [c]);
        continue loop;
      }
    for (const part of info.components)
      for (const r of info.rows) {
        const j = +(r.shapeId === p.pieces[1].shapeId);
        if (part.cells.includes(r.cells[0]) && part.pairs.every((t) => !t[j])) {
          move(
            info.components.length > 1 ? "M4" : "M3",
            r,
            "面積" +
              part.cells.length +
              "の領域に割り当て可能な個数 " +
              JSON.stringify(part.pairs) +
              " にこの種類を含められない",
          );
          continue loop;
        }
      }
    for (const [c, v] of info.by) {
      for (const d of dirs) {
        const n = c + d;
        if (!info.by.has(n)) continue;
        const same = v.every((q) => q.cells.includes(n));
        const apart = v.every((q) => !q.cells.includes(n));
        const conflict = same
          ? info.by.get(n)!.find((q) => !q.cells.includes(c))
          : undefined;
        if (conflict) {
          move(
            "M5",
            conflict,
            "全候補がこの2マスを結合するため、分離する配置は不可",
            [c, n],
          );
          continue loop;
        }
        if (apart) {
          const q = info.rows.find(
            (r) =>
              !r.cells.includes(c) &&
              v.every((u) => u.cells.some((x) => r.cells.includes(x))),
          );
          if (q) {
            move(
              "M5",
              q,
              "この境界は全候補で分離。仮の配置が注目マスの全候補と重なる",
              [c, n],
            );
            continue loop;
          }
        }
      }
    }
    for (const r of info.rows) {
      if (outOfTime()) break loop;
      const h = inspect(p, place(p, s, r));
      if (h.why) {
        move(
          h.why.startsWith("領域間")
            ? "M4"
            : h.why.startsWith("領域の")
              ? "M3"
              : "M6",
          r,
          "仮置きすると" + h.why,
          r.cells,
          h.components,
        );
        continue loop;
      }
    }
    break;
  }
  const score = steps.reduce(
    (v, m) => v + [0, 1, 0, 4, 6, 3, 5][Number(m.rule[1])],
    0,
  );
  return {
    steps,
    status,
    why,
    work,
    ms: performance.now() - begin,
    placed: s.placed,
    remaining: s.left,
    score,
    difficulty:
      status !== "SOLVED"
        ? "未判定"
        : score <= 6
          ? "D-A"
          : score <= 15
            ? "D-B"
            : "D-C",
  };
}
