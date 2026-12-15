import { type Logic, logical } from "./logic.ts";
import { verify, type Public } from "./solver.ts";
import type { Problem } from "./generator.ts";
import { norm, rotate, flip, variants, key } from "./geometry.ts";
export function canonical(p: Public) {
  if (p.r && p.f) return key(p.cells) + "|" + key(p.shape) + "|true|true";
  const keys: string[] = [];
  for (const mirror of [false, true]) {
    let board = mirror ? flip(p.cells) : norm(p.cells);
    let forms = variants(p.shape, p.r, p.f).map((a) => (mirror ? flip(a) : a));
    for (let i = 0; i < 4; i++) {
      keys.push(board.join() + "|" + forms.map(String).sort().join("/"));
      board = rotate(board);
      forms = forms.map(rotate);
    }
  }
  return p.r + "|" + p.f + "|" + keys.sort()[0];
}
export const levels = [
  "BEGINNER",
  "EASY",
  "NORMAL",
  "HARD",
  "EXPERT",
  "UNRATED",
];
export const thresholds = { small: 4, expert: 2 };
export function difficulty(l: Logic, t = thresholds) {
  if (!l.status.startsWith("SOLVED")) return levels[5];
  if (l.uses[3] >= t.expert) return levels[4];
  if (l.uses[3] || (l.uses[1] && l.uses[2])) return levels[3];
  if (l.max > 1) return levels[2];
  return levels[l.count <= t.small ? 0 : 1];
}
export const weights = {
  density: 10,
  aspect: 8,
  perimeter: 5,
  tips: 5,
  holes: 5,
  complexity: 7,
  start: 10,
  variety: 8,
  chain: 7,
  logical: 15,
  target: 15,
  novelty: 5,
};
export const policy = {
  weights,
  target: "EASY",
  minimum: 65,
  similarity: 1.01,
  thresholds,
};
const clamp = (a: number) => Math.min(1, Math.max(0, a));
export function evaluate(
  p: Problem,
  l: Logic,
  cfg = policy,
  duplicate = false,
  similarity = 0,
  gradeOverride?: string,
) {
  const m = p.quality,
    grade = gradeOverride ?? difficulty(l, cfg.thresholds),
    easy = levels.indexOf(cfg.target) < 2;
  const raw = {
    density: m.density,
    aspect: m.ratio,
    perimeter: m.perimeter,
    tips: m.tips,
    holes: m.holes,
    complexity: m.perimeter / Math.sqrt(p.total),
    start: l.forcedRate,
    variety: l.uses.filter(Boolean).length,
    chain: l.chain,
    logical: l.completion,
    target: grade,
    novelty: 1 - similarity,
  };
  const values = {
    density: clamp(1 - Math.abs(m.density - 0.75)),
    aspect: Math.min(m.ratio, 1 / m.ratio),
    perimeter: clamp(1 - m.perimeter / (2 * p.total + 2)),
    tips: clamp(1 - m.tips / p.config.count),
    holes: 1 / (1 + Math.abs(m.holes - (easy ? 0 : 1))),
    complexity: clamp(1 - Math.abs(raw.complexity - (easy ? 6 : 9)) / 10),
    start: easy ? clamp(l.forcedRate) : l.forced ? 1 - clamp(l.forcedRate) : 0,
    variety: easy ? Number(l.max === 1) : Math.min(1, raw.variety / 4),
    chain: l.chain / p.config.count,
    logical: l.completion,
    target: Number(cfg.target === grade),
    novelty: 1 - similarity,
  };
  let sum = 0,
    total = 0;
  for (const k of Object.keys(weights) as (keyof typeof weights)[]) {
    const w = cfg.weights[k];
    sum += w * values[k];
    total += w;
  }
  const score = +((100 * sum) / (total || 1)).toFixed(2);
  const reasons: string[] = [];
  if (
    !m.connected ||
    p.parts.length !== p.config.count ||
    p.total !== p.cells.length ||
    !verify(p, p.parts)
  )
    reasons.push("領域不正");
  if (p.result.status !== "UNIQUE") reasons.push("一意性未確認");
  if (duplicate) reasons.push("重複");
  if (similarity >= cfg.similarity) reasons.push("類似度上限");
  if (score < cfg.minimum) reasons.push("基準点未満");
  if (grade === "UNRATED") reasons.push("推理未完了");
  return { grade, score, raw, values, reasons, accepted: !reasons.length };
}
export function analyse(p: Problem) {
  const l = logical({ cells: p.cells, shape: p.shape, r: p.r, f: p.f });
  if (
    l.status === "CONTRADICTION" ||
    l.status === "ERROR" ||
    l.state.fixed.some((i) =>
      p.result.answers.some(
        (a) => !a.some((b) => String(b) === String(l.rows[i])),
      ),
    )
  )
    throw Error("論理確定と実解が矛盾");
  return l;
}
