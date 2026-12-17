import type { Problem } from "./generator.ts";
import type { Cells } from "./geometry.ts";
export function session(
  p: Pick<Problem,"id">,
  grade: string,
  debug: boolean,
  now = Date.now(),
) {
  return {
    id: p.id,
    grade,
    debug,
    start: now,
    end: 0,
    active: 0,
    paused: 0,
    last: now,
    away: false,
    confirmed: 0,
    invalid: 0,
    deleted: 0,
    undo: 0,
    redo: 0,
    reset: 0,
    first: -1,
    answer: false,
    clear: false,
    difficulty: 0,
    fun: 0,
    reward: 0,
    comment: "",
  };
}
export type Session = ReturnType<typeof session>;
export function tick(s: Session, away: boolean, now = Date.now()) {
  if (s.end) return;
  s[s.away ? "paused" : "active"] += Math.max(0, now - s.last);
  s.last = now;
  s.away = away;
}
export const normal = (s: Session) => !s.debug && !s.answer;
export function csv(s: Session[]) {
  if (!s.length) return "";
  const quote = (a: unknown) =>
    '"' +
    String(a)
      .replace(/^[=+@\-\t\r]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  return [
    Object.keys(s[0]).join(","),
    ...s.map((a) => Object.values(a).map(quote).join(",")),
  ].join("\n");
}
export type Snapshot = { s: Session; p: Problem; parts: Cells[] };
export const activeKey = "sb03-session",
  historyKey = "sb03-history";
export function read<T>(key: string, def: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? def;
  } catch {
    return def;
  }
}
export function save(key: string, data: unknown) {
  try {
    if (data === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}
