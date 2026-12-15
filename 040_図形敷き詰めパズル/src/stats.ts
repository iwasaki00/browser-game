import { generate, type Config } from "./generator.ts";
import { analyse, evaluate } from "./quality.ts";
export function trial(
  c: Config,
  save?: (
    p: NonNullable<ReturnType<typeof generate>["problem"]>,
    l: ReturnType<typeof analyse>,
  ) => void,
) {
  const {
    problem: p,
    reason,
    elapsed,
    searchMs,
  } = generate({ ...c, unique: false, attempts: 1 });
  const l = p ? analyse(p) : null,
    q = p && l ? evaluate(p, l) : null;
  if (p && l && save) save(p, l);
  return {
    grade: q?.grade ?? "UNRATED",
    score: q?.score ?? 0,
    eligible: q?.accepted ?? false,
    logical: l?.status ?? "NONE",
    logicMs: l?.ms ?? 0,
    L1: l?.uses[0] ?? 0,
    L2: l?.uses[1] ?? 0,
    L3: l?.uses[2] ?? 0,
    L4: l?.uses[3] ?? 0,
    completion: l?.completion ?? 0,
    chain: l?.chain ?? 0,
    removed: l?.removed ?? 0,
    forcedRate: l?.forcedRate ?? 0,
    assumption: l?.depth ?? 0,
    parentMs: p?.parentMs ?? 0,
    mutation: p?.mutation ?? "",
    delta: p?.parentHash ? (q?.score ?? 0) - p.parentScore : 0,
    mode: c.mode,
    seed: c.seed,
    size: c.shape.length,
    shape: c.shape.join(" "),
    count: c.count,
    status: reason,
    ok: !!p,
    gen: elapsed - searchMs,
    solve: searchMs,
    hash: p?.hash ?? "",
    nodes: p?.result.nodes ?? 0,
    forced: p?.result.forced ?? 0,
    candidates: p?.result.rows.length ?? 0,
    backtracks: p?.result.backtracks ?? 0,
    depth: p?.result.depth ?? 0,
    ...p?.quality,
  };
}
export type Row = ReturnType<typeof trial>;
export function summary(rows: Row[]) {
  const ok = rows.filter((a) => a.ok),
    n = rows.length;
  const count = (s: string) => rows.filter((a) => a.status === s).length;
  const mean = (list: number[]) =>
    list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;
  const dist = (list: number[]) => {
    list.sort((a, b) => a - b);
    const q = (p: number) => list[Math.ceil(p * list.length) - 1] ?? 0;
    return [mean(list), q(0.5), q(0.95), q(1)];
  };
  const duplicates = ok.length - new Set(ok.map((a) => a.hash)).size;
  return {
    n,
    success: ok.length,
    failed: n - ok.length,
    unique: count("UNIQUE"),
    multiple: count("MULTIPLE"),
    none: count("UNSOLVABLE"),
    timeout: count("TIMEOUT"),
    limited: count("NODE_LIMIT"),
    duplicates,
    distinctUnique: new Set(
      ok.filter((a) => a.status === "UNIQUE").map((a) => a.hash),
    ).size,
    accepted: new Set(ok.filter((a) => a.eligible).map((a) => a.hash)).size,
    logicalSolved: ok.filter((a) => a.logical.startsWith("SOLVED")).length,
    score: dist(ok.map((a) => a.score)),
    logicMs: dist(ok.map((a) => a.logicMs)),
    acceptance: count("UNIQUE") / (n || 1),
    dupRate: duplicates / (ok.length || 1),
    gen: dist(rows.map((a) => a.gen)),
    solve: dist(rows.filter((a) => a.ok || a.solve > 0).map((a) => a.solve)),
    ...Object.fromEntries(
      (
        [
          "density",
          "w",
          "h",
          "area",
          "ratio",
          "perimeter",
          "holes",
          "tips",
          "nodes",
          "forced",
          "candidates",
          "depth",
          "backtracks",
        ] as const
      ).map((k) => [k, dist(ok.map((a) => a[k]!))]),
    ),
  } as Record<string, number | number[]>;
}
