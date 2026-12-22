import { indexedShapes, key, flip } from "./geometry.ts";
import type { Entry } from "./bank.ts";
import type { Session } from "./metrics.ts";
import { collection } from "./progress.ts";
export type Log = Session & {
  auto?: boolean;
  hints?: number[];
  usability?: number;
};
export const chapters = [
  "はじめての工房",
  "小さなひらめき",
  "彩りの工房",
  "推理の迷宮",
  "光の美術館",
];
export const types = [
  "おまかせ",
  "今の自分に合う問題",
  "少し難しい問題",
  "苦手な図形の練習",
  "得意な図形を楽しむ",
  "好みに近い問題",
  "未収集図形の問題",
  "まだ遊んでいない問題",
];
export const modes7 = [
  "QUICK 5",
  "SESSION 10",
  "SAME SHAPE",
  "SHAPE HUNTER",
  "LOGIC CHALLENGE",
  "BEAUTIFUL BOARD",
  "NO HINT",
];
const ids = new Map(indexedShapes().map((c, i) => [key(c), i + 1]));
export const shapeId = (a: Pick<Entry, "shape">) => ids.get(key(a.shape))!;
export const tier = (a: Entry) =>
  ["BEGINNER", "EASY", "NORMAL"].indexOf(a.grade);
export const grade = (a: Entry) =>
  a.dual ? "DUAL D-" + "ABC"[tier(a)] : ["入門", "初級", "中級"][tier(a)];
export const steps = (a: Entry) => a.uses.reduce((n, v) => n + v, 0);
export function effort(a: Entry) {
  const m = a.metrics;
  return (
    tier(a) * 100 +
    a.shape.length +
    a.count * 2 +
    10 * (1 - a.quality.raw.start) +
    Math.log2(steps(a) + 1) * 3 +
    a.min * 2 +
    m.holes * 2 +
    3 * (1 - m.density) +
    Math.max(0, m.w - 7) * 2 +
    m.h * 0.3
  );
}
export function journey(bank: Entry[]) {
  const groups = [0, 1, 2].map((t) =>
    bank
      .filter((a) => a.number && a.number <= 130 && tier(a) === t)
      .sort((a, b) => effort(a) - effort(b) || a.number! - b.number!),
  );
  const [b, e, n] = groups;
  const split = (a: Entry[]) => [
    a.slice(0, Math.ceil(a.length / 2)),
    a.slice(Math.ceil(a.length / 2)),
  ];
  let last: Entry | undefined;
  return [b, ...split(e), ...split(n)].map((group) => {
    const ordered: Entry[] = [];
    while (group.length) {
      const cost = (a: Entry) =>
        effort(a) +
        (last && shapeId(last) === shapeId(a) ? 40 : 0) +
        (last?.mode === a.mode ? 3 : 0) +
        (last?.uses.join() === a.uses.join() ? 4 : 0);
      const next = group.slice(0, 7).sort((x, y) => cost(x) - cost(y))[0];
      group.splice(group.indexOf(next), 1);
      ordered.push(next);
      last = next;
    }
    return ordered;
  });
}
export function status(a: Entry, h: Log[], current: string[]) {
  const logs = h.filter((r) => r.id === a.id && !r.debug && !r.auto);
  if (
    a.art?.clean ||
    logs.some((r) => r.clear && !r.answer && r.hints && !r.hints.some(Boolean))
  )
    return 3;
  if (a.clears || logs.some((r) => r.clear)) return 2;
  return current.includes(a.id) || a.plays || logs.length ? 1 : 0;
}
export function validLogs(bank: Entry[], logs: Log[]) {
  const known = new Set(bank.map((a) => a.id));
  return logs.filter(
    (r) =>
      known.has(r.id) &&
      r.clear &&
      r.end &&
      !r.debug &&
      !r.answer &&
      !r.auto &&
      r.active > 0,
  );
}
const mean = (a: number[]) =>
  a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
function strain(r: Log, a: Entry) {
  const ms = r.active / a.count;
  return (
    Math.min(1, ms / 60000) +
    Math.min(1, (r.hints ?? []).reduce((s, n) => s + n, 0) / 2) +
    Math.min(1, (r.invalid + r.undo + r.redo) / a.count) +
    Math.min(1, Math.max(0, r.first) / 60000) +
    (r.difficulty ? (r.difficulty - 3) * 0.5 : 0)
  );
}
export function recommend(
  bank: Entry[],
  history: Log[],
  type: number,
  threshold = 10,
) {
  const logs = validLogs(bank, history),
    personal = logs.length >= threshold,
    by = new Map(bank.map((a) => [a.id, a]));
  const recent = personal ? logs.slice(0, 20) : [];
  const base = mean(
    recent.map(
      (r) =>
        tier(by.get(r.id)!) +
        Math.max(-0.8, Math.min(0.6, (1 - strain(r, by.get(r.id)!)) * 0.45)),
    ),
  );
  const target = Math.max(
    0,
    Math.min(2, Math.round(base) + (type === 2 ? 1 : 0)),
  );
  const states = collection(bank, history);
  const familiar = new Map<number, number[]>(),
    likes = new Set(bank.filter((a) => a.favorite).map(shapeId));
  for (const r of personal ? logs : []) {
    const a = by.get(r.id)!,
      id = shapeId(a);
    const arr = familiar.get(id) ?? [];
    arr.push(strain(r, a));
    familiar.set(id, arr);
    if (r.fun >= 4 || r.reward >= 4 || (r.usability ?? 0) >= 4) likes.add(id);
  }
  const scores = bank
    .map((a) => {
      const id = shapeId(a),
        seen = states.get(key(a.shape)) ?? 0,
        prior = familiar.get(id) ?? [];
      const played = a.plays || a.clears || history.some((r) => r.id === a.id);
      let reason =
        grade(a) + " ・ " + (played ? "品質と難易度から選択" : "未プレイ");
      let score =
        a.quality.score / 10 -
        15 * Math.abs(tier(a) - target) +
        (played ? 0 : 8) +
        (seen ? 0 : 3) -
        (a.clears ? 4 : 0);
      if (recent.slice(0, 4).some((r) => r.id === a.id)) score -= 12;
      if (personal && tier(a) === target)
        reason = "直近の実操作時間・ヒント・手戻りから選んだ" + grade(a);
      if (type === 3 || type === 4) {
        if (
          personal &&
          prior.length >= 2 &&
          ((type === 3 && mean(prior) >= 1) || (type === 4 && mean(prior) < 1))
        ) {
          score += 100;
          reason =
            "同じ図形の記録 " +
            prior.length +
            "件 ・ " +
            (type === 3
              ? "時間や手助けを要した傾向"
              : "少ない負担で解けた傾向");
        } else reason = "一般候補 ・ " + grade(a);
      }
      if (type === 5 && personal && likes.has(id)) {
        score += 100;
        reason = "お気に入り・高評価と同じ図形";
      }
      if (type === 0 && personal && likes.has(id)) score += 4;
      if (type === 6 && a.number) score += 60;
      if (type === 6) reason = seen ? "未クリアの図形" : "未発見の図形";
      if (type === 7) reason = "プレイ記録のない問題";
      return { a, score, reason, seen };
    })
    .filter(({ a, seen }) =>
      type === 6
        ? seen < 2
        : type === 7
          ? !a.plays && !a.clears && !history.some((r) => r.id === a.id)
          : true,
    )
    .sort((a, b) => b.score - a.score);
  const picks: typeof scores = [];
  while (scores.length && picks.length < 5) {
    const i = scores.findIndex(
      (s) =>
        !picks.some((p) => shapeId(p.a) === shapeId(s.a)) &&
        s.score >= scores[0].score - 10,
    );
    picks.push(...scores.splice(Math.max(0, i), 1));
  }
  return { picks, personal, n: logs.length, target };
}
function beauty(a: Entry) {
  const cells = new Set(a.cells);
  return (
    a.metrics.density +
    1 / a.metrics.ratio +
    Math.max(
      ...[true, false].map(
        (v) => flip(a.cells, v).filter((c) => cells.has(c)).length / cells.size,
      ),
    )
  );
}
export function challenge(bank: Entry[], mode: number, h: Log[], level = 2) {
  const pool = [
    ...new Map(
      bank
        .filter((a) => !a.dual || [0, 1, 5, 6].includes(mode))
        .map((a) => [a.id, a]),
    ).values(),
  ].sort(
    (a, b) =>
      Number(!!a.clears) - Number(!!b.clears) ||
      b.quality.score - a.quality.score,
  );
  const size = mode === 1 ? 10 : 5;
  let rows = pool;
  if (mode === 0)
    rows = pool.sort(
      (a, b) =>
        effort(a) - effort(b) + 12 * (Number(!!a.clears) - Number(!!b.clears)),
    );
  if (mode === 1) {
    const order = pool.sort((a, b) => effort(a) - effort(b));
    rows = Array.from(
      { length: Math.min(size, order.length) },
      (_, i) =>
        order[
          Math.floor(
            (i * (order.length - 1)) /
              Math.max(1, Math.min(size, order.length) - 1),
          )
        ],
    );
  }
  if (mode === 2) {
    const groups = new Map<number, Entry[]>();
    for (const a of pool) {
      const k = shapeId(a),
        arr = groups.get(k) ?? [];
      if (!arr.some((b) => key(b.cells) === key(a.cells))) arr.push(a);
      groups.set(k, arr);
    }
    rows =
      [...groups.values()].sort(
        (a, b) => Math.min(size, b.length) - Math.min(size, a.length),
      )[0] ?? [];
  }
  if (mode === 3) {
    const states = collection(pool, h);
    const unused = pool
      .filter((a) => (states.get(key(a.shape)) ?? 0) < 2)
      .sort((a, b) => Number(!a.number) - Number(!b.number));
    rows = [
      ...new Map(unused.reverse().map((a) => [shapeId(a), a])).values(),
    ].reverse();
  }
  if (mode === 4)
    rows = pool.filter(
      (a) => a.uses[level - 1] > 0 && a.checks.logic === "SOLVED_LOGICALLY",
    );
  if (mode === 5) rows = pool.sort((a, b) => beauty(b) - beauty(a));
  return rows.slice(0, size);
}
export type Trial = {
  id: string;
  mode: number;
  level: number;
  ids: string[];
  normal: boolean;
  results: {
    id: string;
    ms: number;
    hints: number;
    answer: boolean;
    at: number;
  }[];
};
export function advance(t: Trial, result: Trial["results"][number]) {
  if (t.ids[t.results.length] !== result.id) return t;
  return { ...t, results: [...t.results, result] };
}
