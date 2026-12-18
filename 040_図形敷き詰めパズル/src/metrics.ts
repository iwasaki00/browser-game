import type { Problem } from "./generator.ts";
import type { Cells } from "./geometry.ts";
export function session(
  p: Pick<Problem, "id">,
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
function issue(message: string) {
  if (typeof document === "undefined") return;
  const banner =
    document.getElementById("saveAlert") ?? document.createElement("div");
  banner.id = "saveAlert";
  banner.setAttribute("role", "alert");
  banner.textContent = message;
  document.body.prepend(banner);
}
// Reject malformed local snapshots without overwriting the original value.
function decode(key: string, raw: string) {
  const obj = JSON.parse(raw);
  if (obj == null) return null;
  let valid = true;
  if (["sb4-current", "sb6-daily", "sb7-board"].includes(key)) {
    valid =
      !!obj.a &&
      Array.isArray(obj.a.shape) &&
      Array.isArray(obj.a.cells) &&
      Array.isArray(obj.a.parts) &&
      Array.isArray(obj.parts) &&
      Array.isArray(obj.past) &&
      Array.isArray(obj.future) &&
      Number.isFinite(obj.s?.start);
  } else if (key === "sb4-history")
    valid =
      Array.isArray(obj) &&
      obj.every(
        (r: any) =>
          typeof r?.id === "string" && (!r.hints || Array.isArray(r.hints)),
      );
  else if (key === "sb5-school") valid = Array.isArray(obj.done);
  else if (key === "sb4-mode")
    valid = Number.isInteger(obj) && obj >= 0 && obj <= 3;
  else if (key === "sb7-trial")
    valid =
      Array.isArray(obj.ids) &&
      Array.isArray(obj.results) &&
      typeof obj.id === "string" &&
      Number.isInteger(obj.mode) &&
      obj.mode >= 0 &&
      obj.mode < 7 &&
      obj.results.every((r: any, i: number) => r && r.id === obj.ids[i]);
  else if (key === "sb7-seen" || key === "sb7-recent")
    valid = Array.isArray(obj) && obj.every(Number.isSafeInteger);
  else if (key === "sb6-style" || key === "sb5-settings")
    valid = typeof obj === "object" && !Array.isArray(obj);
  if (!valid) throw Error("保存形式が不正です");
  return obj;
}
export function read<T>(key: string, def: T): T {
  try {
    return decode(key, localStorage.getItem(key) ?? "null") ?? def;
  } catch {
    issue("保存データを読み込めません。元データを保護します。");
    return def;
  }
}
export function save(key: string, data: unknown) {
  try {
    const previous = localStorage.getItem(key);
    if (previous !== null) decode(key, previous);
    if (data === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(data));
    return true;
  } catch {
    issue("保存できませんでした。容量と保存データをご確認ください。");
    return false;
  }
}
