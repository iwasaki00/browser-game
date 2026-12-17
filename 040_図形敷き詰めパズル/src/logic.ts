import { common, conflict, coloring, relations } from "./advanced.ts";
import { variants, valid, flood, x, y, type Cells } from "./geometry.ts";
import type { Public } from "./solver.ts";
export type State = { left: Cells; active: number[]; fixed: number[] };
export type Rule = {
  pair?: number[];
  assumption?: number;
  level: number;
  id: number;
  cell: number;
  reason: string;
  conflict: Cells;
  proof?: Rule[];
};
type Step = Rule & {
  step: number;
  before: State;
  after: State;
  removed: number[];
  depth: number;
  placed: Cells;
};
type Status =
  | "SOLVED_LOGICALLY"
  | "SOLVED_WITH_BOUNDED_ASSUMPTIONS"
  | "STALLED"
  | "CONTRADICTION"
  | "TIMEOUT"
  | "NODE_LIMIT"
  | "CANCELLED"
  | "ERROR";
export const logicDefaults = {
  level: 4,
  ms: 500,
  nodes: 100000,
  steps: 12,
  depth: 1,
};
const at = (p: number) => "(" + (x(p) + 1) + ", " + (y(p) + 1) + ")";
export function logical(
  { cells, shape, r, f }: Public,
  opts: Partial<typeof logicDefaults> & {
    reverse?: boolean;
    skip?: number[];
    maxLog?: number;
    allowed?: (row: Cells) => boolean;
    firstOnly?: boolean;
    localFirst?: boolean;
  } = {},
  cancel = () => false,
) {
  const cfg = { ...logicDefaults, ...opts },
    start = performance.now(),
    rows: Cells[] = [],
    steps: Step[] = [];
  const set = new Set(cells),
    by = new Map(cells.map((p) => [p, [] as number[]]));
  let state: State = { left: cells, active: [], fixed: [] },
    nodes = 0,
    forced = 0,
    depth = 0,
    chain = 0,
    longest = 0;
  const uses = Array(8).fill(0) as number[];
  const enabled = (n: number) => !cfg.skip?.includes(n);
  let status: Status = "STALLED",
    issue = "";
  function check() {
    if (cancel()) throw "CANCELLED";
    if (performance.now() - start >= cfg.ms) throw "TIMEOUT";
    if (++nodes > cfg.nodes) throw "NODE_LIMIT";
  }
  // Each index is local to one board. Only build conflicts for tested rows.
  const conflicts = new Map<number, Set<number>>();
  function overlaps(id: number) {
    let hit = conflicts.get(id);
    if (!hit) {
      hit = new Set<number>();
      for (const cell of rows[id]) for (const j of by.get(cell)!) hit.add(j);
      if (conflicts.size < 512) conflicts.set(id, hit);
    }
    return hit;
  }
  function apply(s: State, id: number, place: boolean): State {
    if (!place) return { ...s, active: s.active.filter((j) => j !== id) };
    const b = rows[id],
      hit = overlaps(id);
    return {
      fixed: [...s.fixed, id],
      left: s.left.filter((p) => !b.includes(p)),
      active: s.active.filter((j) => !hit.has(j)),
    };
  }
  function infer(
    s: State,
    level: number,
    remaining = Math.min(3, cfg.depth),
  ): Rule | undefined {
    check();
    const active = new Set(s.active);
    let forcedRule: Rule | undefined;
    for (const cell of s.left) {
      const a = by.get(cell)!.filter((i) => active.has(i));
      if (!a.length)
        return {
          level: 0,
          id: -1,
          cell,
          reason: at(cell) + " を覆う候補がありません",
          conflict: [cell],
        };
      if (a.length === 1 && !forcedRule)
        forcedRule = {
          level: 1,
          id: a[0],
          cell,
          reason: at(cell) + " を覆えるのは候補 #" + (a[0] + 1) + " だけです",
          conflict: [],
        };
    }
    if (forcedRule || level < 2) return forcedRule;
    if (level >= 5 && enabled(5)) {
      const r = common(s, rows);
      if (r) return r;
    }
    const trials = new Map<number, State>();
    for (const id of s.active) {
      check();
      // L2: a remaining cell must have a live placement disjoint from id.
      if (!enabled(2)) continue;
      const hit = overlaps(id);
      const cell = s.left.find(
        (p) =>
          !rows[id].includes(p) &&
          !by.get(p)!.some((j) => active.has(j) && !hit.has(j)),
      );
      if (cell !== undefined)
        return {
          level: 2,
          id,
          cell,
          reason: "この配置で " + at(cell) + " の候補がすべて消えます",
          conflict: [cell],
        };
    }
    if (level < 3) return;
    for (const id of s.active) {
      check();
      const left = new Set(s.left);
      for (const p of rows[id]) left.delete(p);
      while (left.size) {
        const cell = left.values().next().value!,
          old = [...left];
        flood(left, cell);
        const region = old.filter((p) => !left.has(p));
        if (region.length % shape.length && enabled(3))
          return {
            level: 3,
            id,
            cell,
            reason:
              at(cell) +
              " を含む " +
              region.length +
              " マスの領域は " +
              shape.length +
              " で割り切れません",
            conflict: region,
          };
      }
    }
    if (level < 4) return;
    for (const id of s.active) trials.set(id, apply(s, id, true));
    if (level >= 6) {
      for (const [id, next] of trials) {
        if (enabled(6)) {
          const pair = conflict(next, rows, check);
          if (pair)
            return {
              level: 6,
              id,
              cell: pair[0],
              conflict: pair,
              reason: "残る2マスに両立する候補の組がありません",
            };
        }
        if (level >= 7 && enabled(7)) {
          const a = coloring(next, rows, shape.length, check);
          if (a)
            return {
              level: 7,
              id,
              cell: a.region[0],
              conflict: a.region,
              reason:
                "市松の黒 " +
                a.target +
                " マスを候補の黒数 [" +
                a.weights +
                "] で作れません",
            };
        }
      }
    }
    if (level < 4 || remaining < 1) return;
    // Exhaust single assumptions first; recurse only on the experimental L8 pass.
    for (const technique of [4, 8]) {
      if (!enabled(technique) || technique > level) continue;
      for (const [id, next] of trials) {
        let temp = next;
        const atDepth = Math.min(3, cfg.depth) - remaining + 1;
        depth = Math.max(depth, atDepth);
        const proof: Rule[] = [];
        for (let i = 0; i < Math.min(32, cfg.steps) && temp.left.length; i++) {
          const rule = infer(
            temp,
            technique === 4 ? 3 : remaining > 1 ? 8 : 7,
            remaining - 1,
          );
          if (!rule) break;
          proof.push(rule);
          if (!rule.level)
            return {
              level: technique,
              id,
              cell: rule.cell,
              conflict: rule.conflict,
              proof,
              assumption: Math.max(
                atDepth,
                ...proof.map((r) => r.assumption ?? 0),
              ),
              reason:
                "仮置き後 " + proof.length + " 手目で矛盾。" + rule.reason,
            };
          temp = apply(temp, rule.id, rule.level === 1);
        }
      }
    }
  }
  try {
    check();
    if (
      !valid(shape, shape.length) ||
      !cells.length ||
      set.size !== cells.length
    )
      throw "ERROR";
    for (const b of variants(shape, r, f))
      for (const anchor of cells) {
        const row = b.map((p) => p - b[0] + anchor);
        if (
          row.every((p) => set.has(p)) &&
          (!cfg.allowed || cfg.allowed(row))
        ) {
          for (const p of row) by.get(p)!.push(rows.length);
          state.active.push(rows.length);
          rows.push(row);
        }
      }
    if (cfg.localFirst) {
      // Prefer compact, exposed forced moves that remove more competitors.
      const rank = (p: number) => {
        const a = by.get(p)!;
        return a.length === 1
          ? overlaps(a[0]).size +
              [1, -1, 1024, -1024].filter((d) => !set.has(p + d)).length * 3
          : 0;
      };
      const priority = new Map(cells.map((p) => [p, rank(p)]));
      state.left = [...cells].sort(
        (a, b) => priority.get(b)! - priority.get(a)!,
      );
    }
    if (cfg.reverse) {
      state.left = [...cells].reverse();
      state.active.reverse();
    }
    forced = new Set([...by.values()].filter((a) => a.length === 1).flat())
      .size;
    while (state.left.length) {
      const rule = infer(state, cfg.level);
      check();
      if (!rule) break;
      if (steps.length >= Math.min(2000, cfg.maxLog ?? 2000))
        throw "NODE_LIMIT";
      const before = state,
        place = rule.level === 1;
      if (rule.level) {
        state = apply(state, rule.id, place);
        uses[rule.level - 1]++;
      }
      longest = Math.max(longest, (chain = place ? chain + 1 : 0));
      const live = new Set(state.active);
      steps.push({
        ...rule,
        before,
        after: state,
        step: steps.length + 1,
        depth: rule.assumption ?? 0,
        placed: place ? rows[rule.id] : [],
        removed: before.active.filter(
          (i) => !live.has(i) && (!place || i !== rule.id),
        ),
      });
      if (cfg.firstOnly && rule.level) break;
      if (!rule.level) {
        status = "CONTRADICTION";
        break;
      }
    }
    if (!state.left.length)
      status =
        uses[3] || uses[7]
          ? "SOLVED_WITH_BOUNDED_ASSUMPTIONS"
          : "SOLVED_LOGICALLY";
  } catch (e) {
    issue = String(e);
    status =
      e === "TIMEOUT" || e === "NODE_LIMIT" || e === "CANCELLED" ? e : "ERROR";
  }
  const count = cells.length / shape.length;
  return {
    status,
    issue,
    relations: cfg.level >= 5 ? relations(state, rows) : undefined,
    steps,
    rows,
    state,
    nodes,
    ms: performance.now() - start,
    uses,
    depth,
    forced,
    forcedRate: forced / count,
    count,
    total: cells.length,
    initial: rows.length,
    chain: longest,
    removed: steps.reduce((n, s) => n + s.removed.length, 0),
    max: uses.reduce((v, n, i) => (n ? i + 1 : v), 0),
    completion: state.fixed.length / count,
    remaining: state.left.length / cells.length,
  };
}
export type Logic = ReturnType<typeof logical>;
export function replay(l: Logic, n: number) {
  return n ? l.steps[n - 1].after : (l.steps[0]?.before ?? l.state);
}
