import {
  initial,
  variants,
  norm,
  sort,
  flip,
  rotate,
  dirs,
  x,
  y,
  S,
  metrics,
  holes,
  valid,
  type Cells,
} from "./geometry.ts";
import { solve, verify, type Public, type Limits } from "./solver.ts";
export const modes = ["RANDOM", "COMPACT", "RECTANGLE", "IRREGULAR"] as const;
import { canonical, analyse, evaluate } from "./quality.ts";
export const allModes = [...modes, "HYBRID", "MUTATION"] as const;
export type Mode = (typeof allModes)[number];
export const hybrid = {
  perimeter: 0,
  forced: 0,
  conflict: 0,
  density: 9,
  contact: 0.5,
  aspect: 2,
  noise: 2,
  tips: 0.4,
  holes: 0.8,
  diversity: 1,
};
export const mutations = ["AUTO", "MOVE", "ROTATE", "FLIP", "REBUILD"] as const;
export type Config = Omit<Public, "cells"> & {
  mode: Mode;
  hybrid?: typeof hybrid;
  parentMode?: (typeof modes)[number];
  mutation?: (typeof mutations)[number];
  count: number;
  width: number;
  height: number;
  ratio: number;
  seed: number;
  attempts: number;
  budget: number;
  unique: boolean;
  limit: Limits;
};
export const defaults: Config = {
  shape: initial,
  r: true,
  f: true,
  mode: "COMPACT",
  count: 8,
  width: 40,
  height: 40,
  ratio: 1,
  seed: 21,
  attempts: 10,
  budget: 3000,
  unique: true,
  limit: { ms: 500, nodes: 100000 },
};
export const expose = ({ cells, shape, r, f }: Public) => ({
  cells,
  shape,
  r,
  f,
});
export const fingerprint = canonical;
export function random(seed: number) {
  let state = Math.imul(seed ^ (seed >>> 16), 0x7feb352d);
  state = Math.imul(state ^ (state >>> 15), 0x846ca68b);
  state ^= state >>> 16;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
type Features = {
  fill: number;
  contact: number;
  aspect: number;
  rough: number;
};
// Adding k cells changes perimeter by the tile perimeter minus 2 × contact.
export const scores = {
  RANDOM: () => 0,
  COMPACT: ({ fill, contact }: Features) => 10 * fill + contact,
  RECTANGLE: ({ fill, aspect }: Features) => 18 * fill - 4 * aspect,
  IRREGULAR: ({ fill, rough, contact }: Features) =>
    -8 * Math.abs(fill - 0.57) - 3 * rough - 0.45 * Math.abs(contact - 2),
};
function grow(
  c: Config,
  rng: () => number,
  deadline: number,
  base?: Cells[],
  orientation?: Cells,
) {
  const forms = variants(c.shape, c.r, c.f);
  const fits = forms.filter(
    (b) => Math.max(...b.map(x)) < c.width && Math.max(...b.map(y)) < c.height,
  );
  if (!fits.length) return;
  const parts = base ?? [fits[Math.floor(rng() * fits.length)]];
  const set = new Set(parts.flat());
  const hcfg = c.hybrid ?? hybrid;
  while (parts.length < c.count) {
    const edge = new Set<number>();
    for (const p of set)
      for (const d of dirs) if (!set.has(p + d)) edge.add(p + d);
    const board = [...set],
      xs = board.map(x),
      ys = board.map(y);
    const l = Math.min(...xs),
      t = Math.min(...ys),
      right = Math.max(...xs),
      bottom = Math.max(...ys);
    const options: { row: Cells; score: number; w: number; h: number }[] = [];
    for (const b of forms) {
      if (performance.now() >= deadline) return;
      if (orientation && String(b) !== String(orientation)) continue;
      const offsets = new Set<number>();
      for (const p of edge) for (const q of b) offsets.add(p - q);
      const bw = Math.max(...b.map(x)) + 1,
        bh = Math.max(...b.map(y)) + 1;
      for (const o of offsets) {
        if (b.some((q) => set.has(q + o))) continue;
        const w = Math.max(right + 1, x(o) + bw) - Math.min(l, x(o));
        const h = Math.max(bottom + 1, y(o) + bh) - Math.min(t, y(o));
        if (w > c.width || h > c.height) continue;
        const row = b.map((q) => q + o);
        let contact = 0;
        if (c.mode !== "RANDOM")
          for (const p of row)
            for (const d of dirs) if (set.has(p + d)) contact++;
        const score =
          c.mode === "HYBRID" || c.mode === "MUTATION"
            ? (hcfg.density * (board.length + b.length)) / (w * h) +
              hcfg.contact * contact -
              hcfg.aspect * Math.abs(Math.log(w / h / c.ratio)) +
              rng() * hcfg.noise
            : scores[c.mode]({
                fill: (board.length + b.length) / (w * h),
                contact,
                aspect: Math.abs(Math.log(w / h / c.ratio)),
                rough: Math.abs(Math.log(w / h)),
              }) +
              rng() * 0.95;
        options.push({ row, w, h, score });
      }
    }
    if (!options.length) return;
    options.sort((a, b) => b.score - a.score);
    const top = options.slice(0, 6);
    if (c.mode === "COMPACT" || c.mode === "IRREGULAR") {
      for (const a of top) {
        const n = holes(norm(board.concat(a.row)), a.w, a.h);
        a.score += c.mode === "COMPACT" ? -2 * n : -0.6 * Math.abs(n - 1);
      }
      top.sort((a, b) => b.score - a.score);
    }
    if (c.mode === "HYBRID" || c.mode === "MUTATION") {
      for (const a of top) {
        const m = metrics(norm(board.concat(a.row)));
        if (hcfg.perimeter)
          a.score -=
            (hcfg.perimeter * m.perimeter) / (board.length + a.row.length);
        if (hcfg.forced || hcfg.conflict) {
          const points = board.concat(a.row),
            counts = new Map(points.map((p) => [p, 0]));
          for (const form of forms)
            for (const p of points) {
              const row = form.map((q) => q + p - form[0]);
              if (row.every((q) => counts.has(q)))
                for (const q of row) counts.set(q, counts.get(q)! + 1);
            }
          const values = [...counts.values()];
          a.score +=
            ((hcfg.conflict || 0) *
              values.reduce((n, k) => n + (k * (k - 1)) / 2, 0) -
              (hcfg.forced || 0) * values.filter((k) => k === 1).length) /
            values.length;
        }
        a.score -=
          hcfg.tips * m.tips +
          hcfg.holes * Math.abs(m.holes - 1) +
          (hcfg.diversity *
            parts.filter((b) => String(norm(b)) === String(norm(a.row)))
              .length) /
            parts.length;
      }
      top.sort((a, b) => b.score - a.score);
    }
    const choice =
      c.mode === "COMPACT" && rng() < 0.28
        ? top[Math.floor(rng() * top.length)]
        : top[0];
    parts.push(choice.row);
    for (const p of choice.row) set.add(p);
  }
  const all = [...set],
    offset = Math.min(...all.map(x)) + S * Math.min(...all.map(y));
  return parts.map((b) => sort(b.map((p) => p - offset)));
}
export function generate(c: Config, source?: Problem, research = false) {
  const start = performance.now(),
    deadline = start + c.budget,
    rng = random(c.seed);
  if (
    !valid(c.shape, c.shape.length) ||
    c.shape.length < 2 ||
    c.shape.length > (research ? 10 : 8) ||
    !Number.isInteger(c.count) ||
    c.count < 2 ||
    c.count > 40
  )
    throw Error("設定エラー");
  let parentMs = 0,
    parentScore = 0,
    parentHash = "",
    parent: Cells[] | undefined,
    mutation = "";
  if (c.mode === "MUTATION") {
    const result = source
      ? { problem: source }
      : generate({
          ...c,
          mode: c.parentMode ?? "RANDOM",
          unique: false,
          attempts: 1,
        });
    const p = result.problem;
    if (p) {
      if (
        source &&
        (!verify(p, p.parts) ||
          !p.unique ||
          p.parts.length !== c.count ||
          String(p.shape) !== String(c.shape) ||
          p.r !== c.r ||
          p.f !== c.f)
      )
        throw Error("親の条件が不正");
      parent = p.parts;
      parentHash = p.hash;
      parentScore = evaluate(p, analyse(p)).score;
    }
    parentMs = performance.now() - start;
  }
  let reason = "配置失敗",
    tries = 0,
    searchMs = 0;
  while (tries < c.attempts && performance.now() < deadline) {
    tries++;
    let base: Cells[] | undefined, orientation: Cells | undefined;
    if (c.mode === "MUTATION") {
      if (!parent) {
        reason = "親生成失敗";
        break;
      }
      base = parent.slice();
      const allowed = [
        "MOVE",
        "REBUILD",
        ...(c.r ? ["ROTATE"] : []),
        ...(c.f ? ["FLIP"] : []),
      ];
      mutation =
        !c.mutation || c.mutation === "AUTO"
          ? allowed[Math.floor(rng() * allowed.length)]
          : c.mutation;
      if (!allowed.includes(mutation)) {
        reason = "変異が許可条件外";
        break;
      }
      const n =
        mutation === "REBUILD"
          ? Math.min(c.count - 1, 2 + Math.floor(rng() * 2))
          : 1;
      for (let i = 0; i < n; i++) {
        const occupied = new Set(base.flat());
        const edge = base.filter(
          (b) =>
            b.some((p) => dirs.some((d) => !occupied.has(p + d))) &&
            valid(
              base!.filter((t) => t !== b).flat(),
              (base!.length - 1) * c.shape.length,
            ),
        );
        if (!edge.length) break;
        const b = edge[Math.floor(rng() * edge.length)];
        base.splice(base.indexOf(b), 1);
        if (mutation !== "REBUILD")
          orientation =
            mutation === "ROTATE"
              ? rotate(b)
              : mutation === "FLIP"
                ? flip(b)
                : norm(b);
      }
    }
    const parts = grow(c, rng, deadline, base, orientation);
    if (!parts) continue;
    const cells = sort(parts.flat()),
      p = { cells, shape: c.shape, r: c.r, f: c.f };
    if (parts.length !== c.count || !verify(p, parts))
      throw Error("生成領域が不正");
    const quality = metrics(cells),
      hash = fingerprint(p);
    if (hash === parentHash) {
      reason = "親と同一";
      continue;
    }
    const remaining = deadline - performance.now();
    if (remaining <= 0) break;
    const result = solve(p, {
      ...c.limit,
      ms: Math.min(c.limit.ms, remaining),
    });
    searchMs += result.ms;
    if (result.status === "UNSOLVABLE" || result.status === "ERROR")
      throw Error("生成解と探索結果が矛盾");
    reason = result.status;
    if (performance.now() >= deadline) break;
    if (c.unique && reason !== "UNIQUE") continue;
    const elapsed = performance.now() - start;
    const problem = {
      ...p,
      id: "SB-" + c.mode + "-" + c.seed + "-" + tries + "-" + cells.join("."),
      format: 1,
      version: "0.6.0",
      parentMs,
      parentScore,
      parentHash,
      mutation,
      config: c,
      total: cells.length,
      parts,
      quality,
      hash,
      result,
      unique: reason === "UNIQUE" ? true : reason === "MULTIPLE" ? false : null,
      tries,
      generateMs: elapsed - searchMs,
      elapsed,
    };
    return { problem, reason, tries, elapsed, searchMs };
  }
  return {
    problem: null,
    reason: performance.now() >= deadline ? "TIMEOUT" : reason,
    tries,
    elapsed: performance.now() - start,
    searchMs,
  };
}
export type Problem = Public & {
  id: string;
  format: number;
  version: string;
  parentMs: number;
  parentScore: number;
  parentHash: string;
  mutation: string;
  config: Config;
  total: number;
  parts: Cells[];
  quality: ReturnType<typeof metrics>;
  hash: string;
  result: ReturnType<typeof solve>;
  unique: boolean | null;
  tries: number;
  generateMs: number;
  elapsed: number;
};
