import {
  fevers,
  items,
  keys,
  pairs,
  techs,
  hints,
  take,
  ignite,
  grades,
} from "./action.ts";
import type { SoundEvent } from "./action.ts";
import { discover, policies } from "./replay.ts";
import type { Clip } from "./replay.ts";
import { fx, preset } from "./art.ts";
import { maxVoices, listen } from "./sound.ts";
import { stars } from "./catalog.ts";
import type { Game } from "./stage.ts";
const $ = (id: string) => document.getElementById(id)!;
export function save(key: string, value: unknown) {
  try {
    localStorage.setItem("ji3." + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
function read<T>(key: string, def: T): T {
  try {
    return JSON.parse(localStorage.getItem("ji3." + key) || "null") ?? def;
  } catch {
    return def;
  }
}
type Discovery = { count: number; at: string; seed: number };
const profile = {
  version: 3,
  coins: 0,
  perfect: 0,
  edge: 0,
  link: 0,
  pure: 0,
  records: {} as Record<string, Discovery>,
  echoes: {} as Record<string, SoundEvent[]>,
  labels: true,
  shake: 0,
  history: [] as { name: string; at: number }[],
  lastMusic: [] as SoundEvent[],
  accuracy: [0, 0, 0, 0, 0],
  items: {} as Record<string, number>,
};
export const data = {
  ...profile,
  ...read("profile", {} as Partial<typeof profile>),
};
fx.labels = data.labels;
fx.shake = data.shake;
export let highlights = read<Clip[]>("highlights4", []);
export function finish(g: Game, clips: Clip[]) {
  const a = g.a;
  data.coins += a.coins;
  data.perfect = Math.max(data.perfect, a.perfect);
  data.link = Math.max(data.link, a.maxLink);
  data.edge += a.counts[3];
  a.counts.forEach((n, i) => (data.accuracy[i] += n));
  for (const k of keys) data.items[k] = (data.items[k] || 0) + (a.used[k] || 0);
  data.lastMusic = a.music;
  data.history = a.uses;
  if (!a.assisted) data.pure = Math.max(data.pure, g.score);
  for (const [id, m] of Object.entries(a.echoes)) data.echoes[id] ??= m;
  const names: string[] = [];
  [...techs, ...pairs.map((x) => x[2])].forEach((name, i) => {
    const n = i < 6 ? a.techniques[i] : a.fusions[i - 6];
    if (n) {
      names.push(name);
      const record = (data.records[name] ??= {
        count: 0,
        at: new Date().toISOString(),
        seed: a.seed,
      });
      record.count += n;
    }
  });
  highlights = clips;
  const ok = save("profile", data) && save("highlights4", clips);
  const medals = [
    ["連鎖の達人", g.maxCombo],
    ["精密ジャンパー", a.perfect * 1.2],
    ["収集家", a.complete * 3],
    ["奇跡の生還", g.saves * 6],
    ["開拓者", names.length * 9],
    ["星を結ぶ者", g.found.length * 5],
  ] as [string, number][];
  const award = medals.sort((a, b) => b[1] - a[1])[0];
  return (
    "<p>🏆 " +
    (award[1] ? award[0] : "空への第一歩") +
    "</p><p>● " +
    a.coins +
    "　+" +
    g.bonus +
    " pt　FEVER " +
    a.activations +
    "回<br>最大 PERFECT " +
    a.perfect +
    "　EDGE " +
    a.counts[3] +
    "<br>" +
    (a.assisted ? "能力使用" : "能力未使用") +
    "　" +
    (names.join(" / ") || "技・合体なし") +
    "<br>星座 " +
    (g.found.map((i) => stars[i]).join(" / ") || "なし") +
    '</p><button id="music">♪ PLAY MUSIC</button>' +
    clips
      .map((x, i) => '<button data-clip="' + i + '">▶ ' + x.name + "</button>")
      .join("") +
    (ok ? "" : "保存容量を確認してください")
  );
}
export function album() {
  return (
    '<details><summary>図鑑・星の残響・演出設定</summary><label>着地評価<input id="labels" type="checkbox" ' +
    (fx.labels ? "checked" : "") +
    '></label><label>振動<input id="shake" type="checkbox" ' +
    (fx.shake ? "checked" : "") +
    "></label><p>累計 ● " +
    data.coins +
    "　AIR LINK " +
    data.link +
    "<br>能力未使用 " +
    data.pure +
    " m　連続PERFECT " +
    data.perfect +
    "</p>" +
    [...techs, ...pairs.map((p) => p[2])]
      .map((name, i) => {
        const r = data.records[name];
        return (
          "<p>" +
          (r
            ? name +
              " ×" +
              r.count +
              "<br>" +
              new Date(r.at).toLocaleDateString() +
              " #" +
              r.seed
            : "??? " + (hints[i] || "合体 " + (i - 5))) +
          "</p>"
        );
      })
      .join("") +
    stars
      .map((name, i) =>
        data.echoes[i]
          ? '<button data-echo="' + i + '">♪ ' + name + "</button>"
          : "",
      )
      .join("") +
    "</details>"
  );
}
export function bindAlbum(volume: () => number) {
  $("labels").onchange = () => {
    fx.labels = data.labels = !fx.labels;
    save("profile", data);
  };
  $("shake").onchange = () => {
    fx.shake = data.shake = fx.shake ? 0 : 3;
    save("profile", data);
  };
  document
    .querySelectorAll<HTMLButtonElement>("[data-echo]")
    .forEach(
      (el) =>
        (el.onclick = () => listen(data.echoes[el.dataset.echo!], volume())),
    );
}
export const timing = { draw: 0, frame: 0, delay: 0, retry: 0 };
const settings: [string, string, number, number, number][] = [
  ["landing", "着地粒子", 0, 24, 1],
  ["squash", "伸縮", 0, 2, 0.1],
  ["sink", "沈み", 0, 14, 1],
  ["trail", "残像", 0, 12, 1],
  ["sparks", "粒子", 0, 80, 1],
  ["shake", "振動", 0, 5, 1],
  ["pitch", "音程", 0.5, 2, 0.05],
  ["fever", "FEVER演出", 0, 2, 0.1],
  ["combo", "コンボ演出", 0, 2, 0.1],
  ["perfect", "PERFECT %", 5, 29, 1],
  ["great", "GREAT %", 30, 65, 1],
  ["edge", "EDGE %", 66, 99, 1],
  ["threshold", "満タン", 30, 200, 5],
  ["duration", "効果時間", 2, 16, 0.5],
  ["power", "強化倍率", 1.05, 1.5, 0.05],
];
function options(list: string[]) {
  return list
    .map((v, i) => '<option value="' + i + '">' + v + "</option>")
    .join("");
}
export function actionLab() {
  return (
    '<details id="action"><summary>ACTION LAB / DISCOVERY</summary><pre id="meter"></pre><select id="preset">' +
    options(["LIGHT", "STANDARD", "EXCITING"]) +
    '</select><button id="compare">直近を再生</button><button id="past">通常ハイライト</button><label>旧版比較（能力・コインなし）<input type="checkbox" id="legacy"></label><label>爽快感 1〜5<select id="rating">' +
    options(["未評価", "1", "2", "3", "4", "5"]) +
    '</select></label><select id="fevers">' +
    options(fevers) +
    '</select><button id="ignite">発動</button><select id="item">' +
    options(keys.map((k) => items[k][0])) +
    '</select><button id="take">取得</button><button id="hazard">障害物</button><select id="pair">' +
    options(pairs.map((p) => p[2])) +
    '</select><button id="fuse">合体試験</button><p>DISCOVERY LAB</p><select id="policy">' +
    options(policies) +
    '</select><button id="search">13方式を探索</button><button id="watch">上位再生</button><output id="report"></output><details><summary>演出・評価・FEVER調整</summary><div id="tuning"></div></details></details>'
  );
}
export let winner = read<ReturnType<typeof discover> | null>("winner4", null);
export function bindAction(
  get: () => Game,
  start: () => void,
  watch: (clip?: Clip) => void,
  recent: () => Clip | undefined,
) {
  const val = (id: string) => Number(($(id) as HTMLSelectElement).value);
  function tune() {
    $("tuning").innerHTML = settings
      .map(([k, name, min, max, step]) => {
        const obj = (k in fx ? fx : get().c) as unknown as Record<
          string,
          number
        >;
        return (
          "<label>" +
          name +
          "<b>" +
          obj[k] +
          '</b><input type="range" data-tune="' +
          k +
          '" min="' +
          min +
          '" max="' +
          max +
          '" step="' +
          step +
          '" value="' +
          obj[k] +
          '"></label>'
        );
      })
      .join("");
    $("tuning")
      .querySelectorAll<HTMLInputElement>("input")
      .forEach(
        (el) =>
          (el.oninput = () => {
            const k = el.dataset.tune!,
              obj = (k in fx ? fx : get().c) as unknown as Record<
                string,
                number
              >;
            obj[k] = Number(el.value);
            el.previousElementSibling!.textContent = el.value;
          }),
      );
  }
  tune();
  ($("preset") as HTMLSelectElement).value = "1";
  $("legacy").onchange = () => {
    get().c.actions = ($("legacy") as HTMLInputElement).checked ? 0 : 1;
    start();
  };
  $("preset").onchange = () => {
    preset(val("preset"));
    tune();
  };
  $("rating").onchange = () =>
    save(
      "ratings",
      [
        ...read<unknown[]>("ratings", []),
        {
          score: val("rating"),
          seed: get().a.seed,
          preset: val("preset"),
          time: get().time,
        },
      ].slice(-50),
    );
  $("ignite").onclick = () => {
    start();
    ignite(get(), val("fevers"));
  };
  $("take").onclick = () => {
    const id = keys[val("item")];
    if (!take(get(), id))
      $("report").textContent = "同一・排他効果のため取得不可";
  };
  $("hazard").onclick = () => {
    const g = get();
    if (g.a.hazards.length >= 16) return;
    g.a.hazards.push({ x: g.b.x, y: g.b.y + 10 });
  };
  $("fuse").onclick = () => {
    start();
    const [x, y] = pairs[val("pair")];
    take(get(), x);
    take(get(), y);
  };
  $("compare").onclick = () => watch(recent());
  $("past").onclick = () => watch(highlights[0]);
  $("watch").onclick = () => watch(winner?.clip);
  $("search").onclick = async () => {
    const seed = val("seed"),
      c = { ...get().c },
      r = $("report");
    const list = [],
      startingZone = get().sky.fixed,
      startingHeight =
        Number((document.getElementById("alt") as HTMLInputElement).value) || 0;
    for (let i = 0; i < policies.length; i++) {
      r.textContent = "探索 " + (i + 1) + "/" + policies.length;
      await new Promise((res) => setTimeout(res, 10));
      if (!r.isConnected) return;
      list.push(discover(c, seed, i, 20, startingZone, startingHeight));
    }
    winner = list.sort((a, b) => b.score - a.score)[0];
    save("winner4", winner);
    r.textContent =
      list.map((v) => policies[v.policy] + " " + v.score).join(" / ") +
      "\n#" +
      seed +
      " " +
      winner.reason +
      "\n" +
      (winner.clip?.name || "記録なし");
  };
}
export function meter(g: Game) {
  const a = g.a;
  $("meter").textContent =
    "入力待ち " +
    timing.delay.toFixed(1) +
    "ms　平均精度 " +
    ((100 * a.accuracy) / (g.landings || 1)).toFixed() +
    "%\n間隔 " +
    a.interval.toFixed(2) +
    "s　最高 " +
    a.peakSpeed.toFixed() +
    "px/s\n最大連鎖 " +
    g.maxCombo +
    "　FEVER " +
    a.activations +
    " / 取得 " +
    Object.values(a.used).reduce((x, y) => x + y, 0) +
    "回 / " +
    g.time.toFixed() +
    "s\n描画 " +
    timing.draw.toFixed(2) +
    "ms　間隔 " +
    timing.frame.toFixed(1) +
    "ms\n最大 " +
    maxVoices +
    "声　再挑戦 " +
    timing.retry.toFixed(0) +
    "ms\n" +
    grades.map((v, i) => v + ":" + a.counts[i]).join(" ");
}
