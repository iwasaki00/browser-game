import { expose, type Problem } from "./generator.ts";
import { logical, type Logic } from "./logic.ts";
import { difficulty, evaluate, policy } from "./quality.ts";
export function grade2(min: number, count: number, depth: number) {
  if (!min) return "UNRATED";
  if (min === 1) return count <= 4 ? "BEGINNER" : "EASY";
  if (min <= 3) return "NORMAL";
  return min === 8 && depth >= 2 ? "EXPERT" : "HARD";
}
export function profile(
  p: Problem,
  max = 8,
  compare = true,
  until = Infinity,
  depth = 3,
) {
  const pub = expose(p);
  const run = (level: number, reverse = false) =>
    logical(pub, {
      level,
      depth,
      reverse,
      ms: Math.min(350, until - performance.now()),
    });
  let min = 0,
    best: Logic | undefined,
    v1 = "UNRATED",
    orderMin = 0;
  const tests = [];
  for (let level = 1; level <= max; level++) {
    const l = run(level);
    if (
      l.status === "CONTRADICTION" ||
      l.status === "ERROR" ||
      l.state.fixed.some((i) =>
        p.result.answers.some(
          (a) => !a.some((b) => String(b) === String(l.rows[i])),
        ),
      )
    )
      throw Error("論理解の不整合");
    if (level === 4) v1 = difficulty(l);
    if (!min) {
      best = l;
      if (l.status.startsWith("SOLVED")) min = level;
    }
    const alt = compare ? run(level, true) : undefined;
    if (!orderMin && alt?.status.startsWith("SOLVED")) orderMin = level;
    tests.push({
      level,
      status: l.status,
      reverse: alt?.status,
      steps: l.steps.length,
      reverseSteps: alt?.steps.length,
      uses: l.uses,
      reverseUses: alt?.uses,
      ms: l.ms,
    });
    if (!compare && min) break;
    if (performance.now() >= until) break;
  }
  if (!best) throw Error("level");
  const l = best,
    proofDepth = Math.max(0, ...l.steps.map((s) => s.depth));
  const unknown = tests.some((a) => a.level < min && a.status !== "STALLED");
  const grade = unknown ? "UNRATED" : grade2(min, l.count, proofDepth);
  const counts = p.cells.map((q) => l.rows.filter((a) => a.includes(q)).length);
  const starts = p.cells.filter((_, i) => counts[i] === 1);
  const m = p.quality,
    first = l.steps.findIndex((s) => s.level === 1);
  return {
    grade,
    min,
    orderMin,
    v1,
    tests,
    logic: l,
    reason: unknown
      ? "下位技法の検証が未完了"
      : min
        ? "最初に完了した制限は L1〜L" + min + "、証明の仮定深度 " + proofDepth
        : "制限内で論理完了せず",
    operations: {
      cells: p.total,
      pieces: l.count,
      fixed: l.state.fixed.length,
      taps: p.total,
    },
    inference: {
      forced: l.forced,
      rate: l.forcedRate,
      initial: l.initial,
      maxCandidates: Math.max(...counts),
      eliminations: l.removed,
      chain: l.chain,
      stalls: tests.filter((t) => t.status === "STALLED").length,
      depth: proofDepth,
      first,
      starts,
      coverage: starts.length / p.total,
      density: l.initial / p.total,
      conflicts: counts.reduce((n, c) => n + (c * (c - 1)) / 2, 0),
      falseCandidates: p.unique ? l.initial - l.count : null,
    },
    visibility: { ...m, cellPxAt360: Math.min(320 / m.w, 460 / m.h) },
  };
}
export function assess(p: Problem, target: string, max = 8, until = Infinity) {
  const info = profile(p, max, false, until);
  const q = evaluate(
    p,
    info.logic,
    { ...policy, target },
    false,
    0,
    info.grade,
  );
  return { p, grade: info.grade, score: q.score, info };
}
export type Candidate = ReturnType<typeof assess>;
