import { key, type Cells } from "./geometry.ts";
import type { Entry } from "./bank.ts";
import { typed } from "./dualPlay.ts";
import { complete } from "./dual.ts";
import { verify as singleVerify } from "./solver.ts";
const verify = (a: Entry, parts: Cells[]) =>
  a.dual ? complete(a.dual, typed(a.dual, parts)) : singleVerify(a, parts);
export const themes = ["STAINED GLASS", "WOOD CRAFT", "PASTEL", "NEON"];
export type Run = {
  at: number;
  ms: number;
  hints: number;
  theme: number;
  day: string;
  answer: boolean;
};
export type Art = {
  parts: Cells[];
  last: Run;
  runs: Run[];
  clean: boolean;
  days: string[];
};
export const dayJST = (ms = Date.now()) =>
  new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
export function daily(day: string) {
  let seed = 2166136261;
  for (const ch of "SB-D1:" + day)
    seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
  return { seed: seed >>> 0, index: (seed >>> 0) % 130 };
}
export function streak(days: string[], today: string) {
  const seen = new Set(days);
  let t = Date.parse(today + "T00:00:00Z"),
    n = 0;
  if (!seen.has(today)) t -= 86400000;
  while (seen.has(new Date(t).toISOString().slice(0, 10))) {
    n++;
    t -= 86400000;
  }
  return n;
}
export function completed(
  a: Entry,
  parts: Cells[],
  r: Run,
  keep = true,
): Entry {
  if (a.art?.last.at === r.at || a.art?.runs.some((x) => x.at === r.at))
    return a;
  if (!verify(a, parts)) throw Error("完成領域を確認できません");
  return {
    ...a,
    clears: a.clears + 1,
    art: {
      parts,
      last: r,
      clean: !!a.art?.clean || (!r.hints && !r.answer),
      runs: keep ? [...(a.art?.runs ?? []), r].slice(-50) : (a.art?.runs ?? []),
      days: [...new Set([...(a.art?.days ?? []), ...(r.day ? [r.day] : [])])],
    },
  };
}
function validDay(day: string) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(day) &&
    Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().slice(0, 10) === day
  );
}
function validRun(r: Run) {
  return (
    r &&
    Number.isSafeInteger(r.at) &&
    r.at > 0 &&
    r.at < 8e15 &&
    Number.isFinite(r.ms) &&
    r.ms >= 0 &&
    r.hints >= 0 &&
    Number.isSafeInteger(r.hints) &&
    Number.isInteger(r.theme) &&
    !!themes[r.theme] &&
    typeof r.answer === "boolean" &&
    typeof r.day === "string" &&
    (!r.day || validDay(r.day))
  );
}
export function loadArt(a: Entry, art?: Art) {
  if (
    art &&
    validRun(art.last) &&
    Array.isArray(art.parts) &&
    verify(a, art.parts)
  ) {
    a.art = {
      parts: art.parts,
      last: art.last,
      clean: art.clean === true,
      runs: art.runs.filter(validRun).slice(-50),
      days: art.days.filter((d) => typeof d === "string" && validDay(d)),
    };
  }
}
export function merge(a: Entry, b: Entry) {
  const x = a.art,
    y = b.art;
  const art =
    x && y
      ? {
          ...(x.last.at >= y.last.at ? x : y),
          clean: x.clean || y.clean,
          days: [...new Set([...x.days, ...y.days])],
          runs: [
            ...new Map([...x.runs, ...y.runs].map((r) => [r.at, r])).values(),
          ]
            .sort((u, v) => u.at - v.at)
            .slice(-50),
        }
      : (x ?? y);
  return {
    ...a,
    art,
    plays: Math.max(a.plays, b.plays),
    clears: Math.max(a.clears, b.clears, art?.runs.length ?? 0),
    favorite: a.favorite || b.favorite,
    sets: [...new Set([...a.sets, ...b.sets])],
    human: [
      ...new Map(
        [...a.human, ...b.human].map((h) => [JSON.stringify(h), h]),
      ).values(),
    ].slice(-100),
  };
}
type Legacy = {
  id: string;
  clear: boolean;
  answer: boolean;
  hints?: number[];
  debug?: boolean;
};
export function collection(items: Entry[], history: Legacy[]) {
  const states = new Map<string, number>();
  for (const a of items) {
    const k = key(a.shape),
      records = history.filter((s) => s.id === a.id && !s.debug);
    const clean =
      a.art?.clean ||
      records.some(
        (s) => s.clear && !s.answer && s.hints && !s.hints.some(Boolean),
      );
    const state = clean
      ? 3
      : a.clears || records.some((s) => s.clear)
        ? 2
        : a.plays || records.length
          ? 1
          : 0;
    for (const id of a.dual?.pieces.map((t) => key(t.shape)) ?? [k])
      states.set(id, Math.max(state, states.get(id) ?? 0));
  }
  return states;
}
