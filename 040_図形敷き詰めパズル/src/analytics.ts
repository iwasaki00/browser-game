import { read, type Session } from "./metrics.ts";
export const modes = ["ドラッグ", "タップ", "図形配置", "境界線"];
export const extras = (size: number, count: number, auto = false) => ({
  auto,
  size,
  count,
  hints: [0, 0, 0],
  assists: 0,
  contradictions: 0,
  memos: 0,
  ops: [0, 0, 0, 0],
  errors: [0, 0, 0, 0],
  switches: 0,
  replays: 0,
  firstPlacement: -1,
  lessons: [] as number[],
});
type Log = Session & { usability?: number } & Partial<
    ReturnType<typeof extras>
  >;
export const humans = (a: Log[]) =>
  a.filter((s) => !s.auto && !s.debug && s.end);
export function summary(a: Log[]) {
  const logs = humans(a);
  const mean = (v: number[]) =>
    v.length
      ? (v.reduce((s, n) => s + n, 0) / v.length).toFixed(1) +
        " (n=" +
        v.length +
        ")"
      : "データ不足";
  function group(key: "grade" | "size" | "count") {
    return [...new Set(logs.map((r) => r[key]))]
      .filter((v) => v != null)
      .map((v) => {
        const rows = logs.filter((r) => r[key] === v),
          clears = rows.filter((s) => s.clear),
          known = rows.filter((s) => s.hints);
        const ratings = (k: "difficulty" | "fun" | "reward" | "usability") =>
          mean(rows.map((r) => r[k] ?? 0).filter((n) => n > 0));
        return (
          v +
          "　n=" +
          rows.length +
          (rows.length < 5 ? "　データ不足" : "") +
          "\nクリア " +
          clears.length +
          "/" +
          rows.length +
          " (" +
          Math.round((100 * clears.length) / rows.length) +
          "%)　平均秒 " +
          mean(clears.map((s) => s.active / 1000)) +
          "\n初確定秒 " +
          mean(
            rows
              .map((s) => s.firstPlacement ?? s.first)
              .filter((n) => n >= 0)
              .map((n) => n / 1000),
          ) +
          "　ヒント使用％ " +
          mean(known.map((s) => (s.hints!.some(Boolean) ? 100 : 0))) +
          "\n体感 " +
          ratings("difficulty") +
          "　面白さ " +
          ratings("fun") +
          "\n達成感 " +
          ratings("reward") +
          "　操作性 " +
          ratings("usability")
        );
      })
      .join("\n\n");
  }
  return (
    "評価件数 " +
    logs.filter((s) => s.fun || s.difficulty || s.reward || s.usability)
      .length +
    "　" +
    (logs.filter((s) => s.difficulty).length < 5
      ? "体感評価のデータ不足"
      : "") +
    "\n端末の終了記録　n=" +
    logs.length +
    (logs.length < 5 ? "　データ不足" : "") +
    "\n評価は各5段階。括弧内は標本数。\n\n自動難易度別\n" +
    group("grade") +
    "\n\n図形の面積別\n" +
    group("size") +
    "\n\n図形の個数別\n" +
    group("count") +
    "\n\n誤操作率（無効な配置 / 入力）\n" +
    modes
      .map((m, i) => {
        const n = logs.reduce((v, s) => v + (s.ops?.[i] ?? 0), 0),
          e = logs.reduce((v, s) => v + (s.errors?.[i] ?? 0), 0);
        return (
          m +
          "　" +
          (n
            ? ((100 * e) / n).toFixed(1) + "% (" + e + "/" + n + ")"
            : "データ不足")
        );
      })
      .join("\n")
  );
}
export const history5 = () => humans(read<Log[]>("sb4-history", []));
