import type { Game } from "./stage.ts";
import type { Config } from "./physics.ts";
export const challenges = [
  [
    "TIME ATTACK",
    "60秒または落下までの最高高度を競う。停止中は時間が進みません。",
    "m",
  ],
  ["FEVER RUSH", "特殊足場とアイテムが多い空で、FEVERの発動回数を競う。", "回"],
  ["TREASURE", "コインを集めよう。秘宝の発見は1個につき100点。", "点"],
  [
    "MUSIC JUMP",
    "音符足場への着地を重ねよう。終了後に旅の音を再生できます。",
    "音",
  ],
  ["RELAX", "敵のいない広い足場で気楽に登ろう。落ちたらもう一度。", "m"],
  [
    "DAILY CHALLENGE",
    "日本時間の午前0時に切り替わる共通の空。最高高度を競う。",
    "m",
  ],
];
export const dayJST = (now = Date.now()) =>
  new Date(now + 9 * 3600000).toISOString().slice(0, 10);
export const dailySeed = (day: string) =>
  Number(day.replaceAll("-", "")) + 700000000;
export function rules(c: Config, mode: number): Config {
  const cfg = { ...c, mode };
  if (mode === 2) Object.assign(cfg, { frequency: 100, threshold: 55 });
  if (mode === 5) Object.assign(cfg, { width: 112, gap: 102, frequency: 35 });
  return cfg;
}
export function scoreOf(g: Game, mode: number) {
  if (mode === 2) return g.a.activations;
  if (mode === 3)
    return (
      g.a.coins + 100 * g.sky.quest.won.toString(2).split("1").length - 100
    );
  if (mode === 4) return g.stage.stats.note.hits;
  return g.score;
}
export function statusOf(g: Game, mode: number) {
  if (mode === 1) return "残り " + Math.ceil((7200 - g.a.tick) / 120) + " 秒";
  return (
    challenges[mode - 1][0] +
    "　" +
    scoreOf(g, mode) +
    " " +
    challenges[mode - 1][2]
  );
}
export const strategies = [0, 2, 1, 3, 4, 11, 8, -1];
export const view = { level: 1, clean: false };
export const displayNames = ["SIMPLE", "STANDARD", "DETAIL"];
export function displaySelect() {
  return (
    '<label>画面表示 <select id="display">' +
    displayNames
      .map(
        (x, i) =>
          '<option value="' +
          i +
          '" ' +
          (i === view.level ? "selected" : "") +
          ">" +
          x +
          "</option>",
      )
      .join("") +
    "</select></label>"
  );
}
