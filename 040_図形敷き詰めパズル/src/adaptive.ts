import { enumerate } from "./geometry.ts";
import {
  generate,
  defaults,
  random,
  allModes,
  hybrid,
  type Problem,
  type Config,
  type Mode,
} from "./generator.ts";
import { assess, type Candidate } from "./difficulty.ts";
import { levels } from "./quality.ts";
export const catalog = enumerate().slice(3).flat();
export const tuned = { ...hybrid, noise: 8, density: 2, tips: 0, holes: 0 };
export const targetDefaults = {
  target: "NORMAL",
  id: 0,
  low: 3,
  high: 8,
  few: 6,
  many: 8,
  fill: 0,
  forced: 1,
  minimum: 0,
  max: 4,
  logical: true,
  adaptive: true,
  epsilon: 0.2,
  config: defaults,
};
export type Request = typeof targetDefaults & { fixedMode?: Mode };
export type Prior = {
  id: number;
  mode: Mode;
  n: number;
  rank: number;
  [k: string]: any;
};
type RecordRow = {
  key: string;
  n: number;
  unique: number;
  distinct: number;
  matched: number;
  accepted: number;
  ms: number;
};
export type Training = Record<string, RecordRow>;
export function distance(grade: string, target: string) {
  return grade === "UNRATED"
    ? 10
    : Math.abs(levels.indexOf(grade) - levels.indexOf(target));
}
export function target(
  req: Request,
  prior: Prior[] = [],
  stats: Training = {},
  seen = new Set<string>(),
  cancel = () => false,
  progress = (_s: string) => {},
) {
  const start = performance.now(),
    c = req.config,
    end = start + c.budget,
    rng = random(c.seed);
  const allowed = catalog
    .map((shape, i) => i + 1)
    .filter(
      (id) =>
        (!req.id || req.id === id) &&
        catalog[id - 1].length >= req.low &&
        catalog[id - 1].length <= req.high,
    );
  const pool = new Set(allowed);
  const ranked = prior
    .filter((a) => pool.has(a.id) && a.stage === 1)
    .sort((a, b) => b[req.target] - a[req.target] || b.rank - a.rank);
  const pick = <T>(a: readonly T[]) => a[Math.floor(rng() * a.length)];
  let best: Candidate | undefined,
    loss = Infinity,
    conditions: string[] = [],
    matches = 0,
    attempts = 0;
  const log: {
    id: number;
    count: number;
    mode: string;
    seed: number;
    reason: string;
    grade?: string;
    score?: number;
  }[] = [];
  function result(status: string, error = "") {
    return {
      status,
      error,
      requested: req.target,
      actual: best?.grade,
      conditions,
      best,
      attempts,
      matches,
      log,
      stats,
      ms: performance.now() - start,
    };
  }
  if (!allowed.length || req.few > req.many) return result("NO_MATCH");
  try {
    for (let i = 0; i < c.attempts; i++) {
      if (cancel()) return result("CANCELLED");
      if (performance.now() >= end) return result("TIMEOUT");
      const explore = !req.adaptive || rng() < req.epsilon;
      const arms = Array.from({ length: explore ? 1 : 12 }, () => {
        const priorRow =
          !explore && ranked.length ? pick(ranked.slice(0, 24)) : undefined;
        const id = priorRow?.id ?? pick(allowed),
          mode =
            req.fixedMode ??
            (priorRow && rng() < 0.67 ? priorRow.mode : pick(allModes));
        const count = req.few + Math.floor(rng() * (req.many - req.few + 1));
        const key = JSON.stringify([
          id,
          count,
          c.r,
          c.f,
          req.target,
          mode,
          c.hybrid ?? hybrid,
          req.forced,
          req.minimum,
          req.fill,
          req.max,
          c.width,
          c.height,
          c.ratio,
          req.logical,
          c.mutation,
          c.parentMode,
        ]);
        const stat = stats[key];
        const value = stat ? (stat.accepted + 1) / (stat.n + 2) : 0.5;
        return { id, mode, count, key, value };
      });
      const { id, count, mode, key } = arms.sort(
        (a, b) => b.value - a.value,
      )[0];
      const stat = (stats[key] ??= {
        key,
        n: 0,
        unique: 0,
        distinct: 0,
        accepted: 0,
        matched: 0,
        ms: 0,
      });
      const seed = (c.seed + i) >>> 0,
        t = performance.now();
      attempts++;
      stat.n++;
      progress(
        attempts +
          " / " +
          c.attempts +
          "　#" +
          id +
          " × " +
          count +
          "　" +
          mode +
          "　seed " +
          seed,
      );
      const { problem: p, reason } = generate({
        ...c,
        shape: catalog[id - 1],
        mode,
        count,
        seed,
        attempts: 1,
        unique: false,
        budget: end - t,
      });
      const row = { id, count, mode, seed, reason };
      log.push(row);
      if (!p?.unique) {
        stat.ms += performance.now() - t;
        continue;
      }
      stat.unique++;
      if (seen.has(p.hash)) {
        row.reason = "重複";
        stat.ms += performance.now() - t;
        continue;
      }
      seen.add(p.hash);
      stat.distinct++;
      const a = assess(p, req.target, req.max, end);
      stat.ms += performance.now() - t;
      if (a.grade === req.target) {
        stat.matched++;
        matches++;
      }
      const fail: string[] = [];
      if (a.grade !== req.target) fail.push("難易度不一致");
      if (req.logical && a.grade === "UNRATED") fail.push("推理未完了");
      if (a.score < req.minimum) fail.push("品質不足");
      if (p.quality.density < req.fill) fail.push("充填率不足");
      if (a.info.logic.forcedRate > req.forced) fail.push("初期強制率超過");
      Object.assign(row, {
        grade: a.grade,
        score: a.score,
        reason: fail.join("・") || "採用",
      });
      const cost = distance(a.grade, req.target) + fail.length - a.score / 200;
      if (cost < loss) {
        best = a;
        loss = cost;
        conditions = fail;
      }
      if (performance.now() >= end) return result("TIMEOUT");
      if (!fail.length) {
        stat.accepted++;
        return result("TARGET_MATCH");
      }
    }
    return result(
      performance.now() >= end
        ? "TIMEOUT"
        : best
          ? "NEAREST_CANDIDATE"
          : "NO_MATCH",
    );
  } catch (e) {
    return result("ERROR", String(e));
  }
}
export const evoDefaults = {
  target: "NORMAL",
  parents: 3,
  generations: 4,
  children: 6,
  config: defaults,
  evolve: true,
};
export function evolution(
  opts: typeof evoDefaults,
  initial: Problem[] = [],
  progress = (_s: string) => {},
) {
  const { target, config: c } = opts,
    start = performance.now(),
    end = start + c.budget;
  if (
    opts.parents < 1 ||
    opts.parents > 8 ||
    opts.generations < 1 ||
    opts.generations > 30 ||
    opts.children < 1 ||
    opts.children > 50
  )
    throw Error("進化上限");
  const seen = new Set<string>(),
    population: Candidate[] = [],
    history = [],
    events = [];
  for (
    let i = 0;
    i < opts.parents * 12 &&
    population.length < opts.parents &&
    performance.now() < end;
    i++
  ) {
    const p =
      initial[i] ??
      generate({
        ...c,
        mode: "RANDOM",
        seed: (c.seed + i) >>> 0,
        attempts: 1,
        budget: end - performance.now(),
      }).problem;
    if (!p?.unique || seen.has(p.hash)) continue;
    seen.add(p.hash);
    population.push(assess(p, target, 4, end));
  }
  const roots = population.map((a) => a.p);
  if (!roots.length) throw Error("一意解の親を生成できませんでした");
  const fitness = (a: Candidate) => a.score - 100 * distance(a.grade, target);
  let best = population.slice().sort((a, b) => fitness(b) - fitness(a))[0],
    ancestor = best.p;
  for (let g = 1; g <= opts.generations && performance.now() < end; g++) {
    const next = population.slice(),
      t = performance.now();
    let unique = 0,
      success = 0,
      duplicates = 0,
      improved = 0;
    progress("世代 " + g + " / " + opts.generations);
    for (let k = 0; k < opts.children && performance.now() < end; k++) {
      const lineage = k % population.length,
        a = population[lineage],
        ts = performance.now();
      const { problem: p, reason } = generate(
        {
          ...a.p.config,
          seed: (c.seed + 1000 * g + k) >>> 0,
          mutation: c.mutation,
          mode: "MUTATION",
          attempts: 1,
          unique: false,
          budget: end - ts,
        },
        a.p,
      );
      const event = {
        g,
        lineage,
        parent: a.p.id,
        child: p?.id,
        mutation: p?.mutation,
        status: reason,
        ms: performance.now() - ts,
      };
      events.push(event);
      if (!p) continue;
      success++;
      if (!p.unique) continue;
      unique++;
      if (seen.has(p.hash)) {
        duplicates++;
        event.status = "重複";
        continue;
      }
      seen.add(p.hash);
      const b = assess(p, target, 4, end);
      Object.assign(event, {
        delta: b.score - a.score,
        from: a.grade,
        to: b.grade,
        gradeDelta: distance(a.grade, target) - distance(b.grade, target),
        score: b.score,
        ms: performance.now() - ts,
      });
      if (fitness(b) > fitness(next[lineage])) {
        next[lineage] = b;
        improved++;
      }
      if (fitness(b) > fitness(best)) {
        best = b;
        ancestor = a.p;
      }
    }
    if (opts.evolve) population.splice(0, population.length, ...next);
    history.push({
      g,
      unique,
      success,
      duplicates,
      improved,
      diversity: seen.size,
      lines: population.length,
      mean: next.reduce((s, a) => s + a.score, 0) / next.length,
      highest: Math.max(...next.map((a) => a.score)),
      ms: performance.now() - t,
    });
  }
  return {
    roots,
    ancestor,
    best,
    history,
    events,
    status: performance.now() >= end ? "TIMEOUT" : "DONE",
    ms: performance.now() - start,
  };
}
