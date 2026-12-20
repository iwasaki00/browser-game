import {
  valid,
  norm,
  variants,
  x,
  y,
  metrics,
  type Cells,
} from "./geometry.ts";
import { solve, verify, type Public } from "./solver.ts";
import { defaults, expose, type Problem, type Config } from "./generator.ts";
import { canonical, evaluate, policy } from "./quality.ts";
import { profile } from "./difficulty.ts";
export const version = "0.9.2.1";
export type Board = Public & { generatedParts?: Cells[] };
export function validate(p: Public) {
  for (const a of [p.shape, p.cells])
    if (
      !Array.isArray(a) ||
      a.length > 320 ||
      !valid(a, a.length) ||
      a.some((q) => x(q) < 0 || x(q) >= 160 || y(q) < 0 || y(q) >= 160) ||
      String(norm(a)) !== String(a)
    )
      throw Error("盤面不正");
  if (
    p.shape.length < 3 ||
    p.shape.length > 8 ||
    p.cells.length % p.shape.length ||
    p.cells.length > 40 * p.shape.length ||
    typeof p.r !== "boolean" ||
    typeof p.f !== "boolean"
  )
    throw Error("図形条件不正");
}
// Independent exact cover: anchor the first uncovered square, no bit masks or MRV.
export function independent(p: Public) {
  const forms = variants(p.shape, p.r, p.f),
    left = new Set(p.cells);
  let nodes = 0,
    count = 0;
  function visit() {
    if (++nodes > 100000 || count >= 2) return;
    const q = p.cells.find((c) => left.has(c));
    if (q === undefined) {
      count++;
      return;
    }
    for (const form of forms) {
      const row = form.map((c) => c - form[0] + q);
      if (row.every((c) => left.has(c))) {
        row.forEach((c) => left.delete(c));
        visit();
        row.forEach((c) => left.add(c));
        if (count >= 2 || nodes > 100000) return;
      }
    }
  }
  visit();
  return nodes > 100000 ? -1 : count;
}
export function adapt(
  p: Public,
  result: ReturnType<typeof solve>,
  config: Config,
  id: string,
): Problem {
  if (!result.answers.length || !result.answers.every((a) => verify(p, a)))
    throw Error("解の検証失敗");
  return {
    ...expose(p),
    id,
    format: 1,
    version,
    parentMs: 0,
    parentScore: 0,
    parentHash: "",
    mutation: "",
    config,
    total: p.cells.length,
    parts: result.answers[0],
    quality: metrics(p.cells),
    hash: canonical(p),
    result,
    unique: result.status === "UNIQUE",
    tries: 1,
    generateMs: 0,
    elapsed: result.ms,
  };
}
export const states = [
  "CANDIDATE",
  "VERIFIED",
  "APPROVED",
  "REJECTED",
  "NEEDS_REVIEW",
  "ARCHIVED",
] as const;
export function asset(input: Public, mode: string, seed: number) {
  const p = expose(input);
  validate(p);
  const key = canonical(p),
    count = p.cells.length / p.shape.length;
  const exact = solve(p, defaults.limit);
  if (exact.status !== "UNIQUE") throw Error(exact.status);
  if (independent(p) !== 1) throw Error("独立検証未完了");
  const id = "SB4-" + key;
  const problem = adapt(p, exact, { ...defaults, ...p, seed, count }, id);
  const { grade, min, logic } = profile(
    problem,
    8,
    false,
    performance.now() + 500,
  );
  const quality = evaluate(
    problem,
    logic,
    { ...policy, target: grade },
    false,
    0,
    grade,
  );
  return {
    ...p,
    id,
    key,
    format: 4,
    count,
    mode,
    seed,
    parts: problem.parts,
    unique: true,
    versions: {
      exact: "0.3.0",
      logical: version,
      difficulty: 2,
      quality: version,
    },
    grade,
    min,
    uses: logic.uses,
    quality,
    metrics: problem.quality,
    checks: { exact: exact.status, independent: true, logic: logic.status },
    human: [] as Record<string, unknown>[],
    state: (min && grade !== "UNRATED"
      ? "VERIFIED"
      : "NEEDS_REVIEW") as (typeof states)[number],
    favorite: false,
    plays: 0,
    clears: 0,
    created: new Date().toISOString(),
    sets: [] as string[],
    legacyHash: "",
  };
}
export type Asset = ReturnType<typeof asset>;
export const playable = (p: Asset) =>
  ["VERIFIED", "APPROVED"].includes(p.state) &&
  p.grade !== "UNRATED" &&
  p.unique === true &&
  p.checks?.exact === "UNIQUE" &&
  p.checks.independent === true;
