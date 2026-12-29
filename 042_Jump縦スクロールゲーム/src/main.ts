import { archivePanel } from "./archive.ts";
import { beginFrame, mark, probe } from "./probe.ts";
import {
  simulateRecords,
  performancePanel,
  bindPerformance,
  stopProbe,
  finishFrame,
  beforeStep,
  afterStep,
  repeat,
  stressTick,
} from "./diagnostics.ts";
import { village } from "./village.ts";
import { equip, rank } from "./fox.ts";
import { startAt, worlds } from "./world.ts";
import { populate } from "./action.ts";
import { journey, loadTown, readVillage, saveTown } from "./village-save.ts";
import { discoveries } from "./world-lab.ts";
import { adapt, rendering } from "./scenery.ts";
import { music, silence } from "./sound.ts";
import {
  worldPanel,
  bindWorld,
  volume,
  register,
  museum,
  restore,
  preferences,
  worldMeter,
  quality,
} from "./world-lab.ts";
import {
  actionLab,
  album,
  bindAlbum,
  bindAction,
  meter,
  timing,
  highlights,
  finish,
  data,
  save,
} from "./lab.ts";
import { Recorder } from "./replay.ts";
import type { Clip } from "./replay.ts";
import { fx, standard } from "./art.ts";
import { listen, stopPlayback } from "./sound.ts";
let rec = new Recorder(),
  playback: { game: Game; clip: Clip; i: number } | null = null,
  lastEnd = 0,
  inputAt = 0;
function watch(clip?: Clip) {
  if (!clip) {
    if (lab) $("report").textContent = "再生できる記録がありません";
    return;
  }
  paused = true;
  overlay.hidden = true;
  stopPlayback();
  stopProbe();
  playback = { game: Game.restore(clip.state), clip, i: 0 };
  acc = 0;
  last = performance.now();
  $("hint").textContent = "▶ REPLAY";
  $("pause").hidden = true;
}
function sounds(game: Game, index: number) {
  const n = game.a.audioIndex - index;
  if (n > 0)
    for (const e of game.a.music.slice(-n))
      tone(e.hz * fx.pitch, muted ? 0 : c.volume, e.d);
}
for (const name of ["keydown", "pointerdown", "pointermove"])
  window.addEventListener(name, () => {
    if (!paused && !auto && !inputAt) inputAt = performance.now();
  });
import { defaults, dt, apex } from "./physics.ts";
import type { Config, Kind } from "./physics.ts";
import { Game, audit } from "./stage.ts";
import { Controls, modes } from "./input.ts";
import type { Mode } from "./input.ts";
import { draw } from "./art.ts";
import { book, patterns, kinds, scale, stars } from "./catalog.ts";
import { unlock, sound, tone } from "./sound.ts";

const $ = (id: string) => document.getElementById(id)!;
const home = $("home"),
  hud = $("hud"),
  overlay = $("overlay"),
  card = $("card"),
  panel = document.querySelector("aside")!;
const control = new Controls(hud);
const normal = { ...defaults };
let c = normal,
  g = new Game(c, 1),
  lab = false,
  paused = true,
  muted = false,
  auto = false,
  slow = false,
  mistakes = 0;
let savedMode = control.mode,
  savedReverse = false,
  savedZero = 0,
  savedMute = false;
let best = 0;
const key = "jump-infinity.best.1";
try {
  best = Number(localStorage.getItem(key)) || 0;
} catch {}
let special = false,
  preview = 0,
  next = 0,
  failure = "",
  history: string[] = [];
const saveKey = "jump-infinity.v2";
const recordData = {
  version: 2,
  display: 1,
  records: {} as Record<string, number>,
  previous: 0,
  maxCombo: 0,
  bonus: 0,
  saves: 0,
  rise: 0,
  stars: {} as Record<string, string>,
  settings: {} as Partial<Config>,
  mode: control.mode,
  reverse: false,
  mute: false,
  zero: 0,
};
try {
  const data = JSON.parse(localStorage.getItem(saveKey) || "null");
  if (data?.version === 2) {
    Object.assign(recordData, data);
    if (
      !recordData.records ||
      typeof recordData.records !== "object" ||
      Array.isArray(recordData.records)
    )
      recordData.records = {};
    const prefs = data.settings || {};
    for (const k of ["volume", "sensitivity", "dead", "smooth"] as const)
      if (Number.isFinite(prefs[k])) normal[k] = prefs[k];
    muted = recordData.mute;
    control.reverse = recordData.reverse;
    control.zero = Number.isFinite(data.zero) ? data.zero : 0;
    recordData.stars ??= {};
    if (data.mode in modes && data.mode !== "tilt") control.mode = data.mode;
  }
} catch {}
import { quests, bringHome } from "./adventure.ts";
import { postcardSky } from "./scenery.ts";
import {
  challenges,
  dayJST,
  dailySeed,
  rules,
  scoreOf,
  statusOf,
  strategies,
  view,
  displayNames,
  displaySelect,
} from "./modes.ts";
import { policies } from "./replay.ts";
import { record as recordVillage } from "./chronicle.ts";
import { found } from "./world.ts";
import { mark as announce } from "./action.ts";
let mode = 0,
  day = "",
  watching = false,
  watchBest = 0,
  watchSeed = 42,
  originWorld = 0,
  strategy = 0,
  policy = 0,
  restarts = 0,
  looping = true,
  celebrated = false;
let recent: Clip[] = [];
view.level = [0, 1, 2].includes(recordData.display) ? recordData.display : 1;
function bindView() {
  const input = $("display") as HTMLSelectElement;
  input.onchange = () => {
    recordData.display = view.level = input.selectedIndex;
    try {
      localStorage.setItem(saveKey, JSON.stringify(recordData));
    } catch {}
  };
}
function entry(id: string, label: string) {
  return '<button id="' + id + '">' + label + "</button>";
}
function menuTrials() {
  title();
  dialog(
    "<h2>チャレンジ</h2><p>記録はモードごとに保存。通常の記録・図鑑・村には反映されません。</p>" +
      challenges
        .map(
          ([name, , unit], i) =>
            '<button class="trial" data-rule="' +
            (i + 1) +
            '">' +
            name +
            "<small>BEST " +
            (Number(recordData.records[i === 5 ? dayJST() : String(i + 1)]) ||
              0) +
            " " +
            unit +
            "</small></button>",
        )
        .join("") +
      entry("homeBtn", "タイトルへ"),
  );
  $("homeBtn").onclick = title;
  card.querySelectorAll<HTMLButtonElement>("[data-rule]").forEach(
    (el, i) =>
      (el.onclick = () => {
        const [name, desc] = challenges[i];
        dialog(
          "<h2>" +
            name +
            "</h2><p>" +
            desc +
            "</p>" +
            (i === 5
              ? "<p>" + dayJST() + "　#" + dailySeed(dayJST()) + "</p>"
              : "") +
            '<button id="goTrial" class="gold">スタート</button>' +
            entry("backBtn", "一覧へ"),
        );
        $("goTrial").onclick = () => {
          mode = i + 1;
          start();
        };
        $("backBtn").onclick = menuTrials;
      }),
  );
}
function trialResult() {
  const key = mode === 6 ? day : String(mode),
    points = scoreOf(g, mode),
    [name, , unit] = challenges[mode - 1],
    scores = recordData.records;
  scores[key] = Math.max(Number(scores[key]) || 0, points);
  for (const d of Object.keys(scores)
    .filter((k) => k.includes("-"))
    .sort()
    .slice(0, -31))
    delete scores[d];
  let msg = "";
  try {
    localStorage.setItem(saveKey, JSON.stringify(recordData));
  } catch {
    msg = " 保存できません";
  }
  dialog(
    "<h2>" +
      name +
      "</h2><p>" +
      (mode === 1 && g.a.tick >= 7200 ? "タイムアップ" : "落下で終了") +
      "　" +
      g.score +
      " m</p><h2>" +
      points +
      " " +
      unit +
      "</h2><p>BEST " +
      scores[key] +
      " " +
      unit +
      msg +
      "</p>" +
      '<button class="gold" id="again">もう一度</button>' +
      (mode === 4 ? entry("music", "♪ PLAY MUSIC") : "") +
      entry("backBtn", "一覧へ") +
      entry("exit", "タイトルへ"),
  );
  $("again").onclick = () => start();
  $("backBtn").onclick = menuTrials;
  $("exit").onclick = title;
  if (mode === 4)
    $("music").onclick = () => listen(g.a.music, muted ? 0 : c.volume);
}
function clean(on: boolean) {
  view.clean = on;
  hud.classList.toggle("watchClean", on);
}
hud.addEventListener("click", () => {
  if (watching && view.clean) clean(false);
});
function autoMenu() {
  title();
  dialog(
    '<h2>AUTO PLAY</h2><p>CPUの旅を観戦。通常記録や報酬は更新されません。</p><label>CPU方式<select id="strategy">' +
      strategies
        .map(
          (p, i) =>
            '<option value="' +
            p +
            '">' +
            [
              "安全優先",
              "高度優先",
              "特殊足場優先",
              "コンボ優先",
              "コイン優先",
              "必殺技探索",
              "世界探索",
              "ランダム選択",
            ][i] +
            "</option>",
        )
        .join("") +
      '</select></label><label>開始世界<select id="origin">' +
      worlds.map((w) => "<option>" + w.name + "</option>").join("") +
      '</select></label><label>シード <input id="watchSeed" type="number" min="0" max="4294967295" value="42"></label><label><input id="looping" type="checkbox" checked> 落下後に自動再スタート</label><p>Ⅱ で出来事とリプレイを確認。表示を隠した後は画面タップで戻ります。</p><button class="gold" id="goAuto">観戦開始</button>' +
      entry("homeBtn", "戻る"),
  );
  $("homeBtn").onclick = title;
  $("goAuto").onclick = () => {
    strategy = Number(($("strategy") as HTMLSelectElement).value);
    originWorld = ($("origin") as HTMLSelectElement).selectedIndex;
    watchSeed = Number(($("watchSeed") as HTMLInputElement).value) >>> 0;
    looping = ($("looping") as HTMLInputElement).checked;
    watching = auto = true;
    watchBest = restarts = 0;
    recent = [];
    start();
  };
}
function autoPause() {
  clean(false);
  rec.flush(g);
  const clips = [...rec.clips, ...recent].slice(0, 5);
  dialog(
    "<h2>AUTO PLAY</h2><p>" +
      policies[policy] +
      "　#" +
      watchSeed +
      "　再開 " +
      restarts +
      "回<br>最高 " +
      watchBest +
      " m　" +
      worlds[g.sky.id].name +
      "</p>" +
      entry("resume", g.over ? "再スタート" : "観戦を続ける") +
      entry("hide", "UIを隠して観戦") +
      entry("exit", "観戦終了") +
      displaySelect() +
      "<h3>ハイライト</h3>" +
      (clips.map((clip, i) => entry("clip" + i, "▶ " + clip.name)).join("") ||
        "記録待ち") +
      "<p>" +
      g.a.events
        .slice(-6)
        .reverse()
        .map((e) => Math.floor(e.time) + "秒　" + e.name)
        .join("<br>") +
      "</p>",
  );
  bindView();
  const go = () => (g.over ? start() : resume());
  $("resume").onclick = go;
  $("hide").onclick = () => {
    go();
    clean(true);
  };
  $("exit").onclick = title;
  clips.forEach((clip, i) => ($("clip" + i).onclick = () => watch(clip)));
}
function trophy() {
  const canvas = $("souvenir") as HTMLCanvasElement,
    ctx = canvas.getContext("2d")!;
  postcardSky(ctx, 19);
  ctx.fillStyle = "#0d1135d9";
  ctx.fillRect(12, 184, 336, 257);
  ctx.textAlign = "center";
  for (const [text, y, size] of [
    ["JUMP INFINITY", 228, 18],
    ["∞", 304, 78],
    ["100,000 m", 363, 42],
    ["無限の旅人", 408, 24],
  ] as const) {
    ctx.fillStyle = y === 363 ? "#fff" : "#ffdf6d";
    ctx.font = "900 " + size + "px system-ui";
    ctx.fillText(text, 180, y);
  }
  const a = $("downloadSky") as HTMLAnchorElement;
  a.href = canvas.toDataURL();
  a.download = "jump-infinity-100000.png";
}
const trophyHtml =
  '<canvas id="souvenir" width="360" height="680"></canvas><a id="downloadSky">記念画像を保存</a>';
function celebrate() {
  celebrated = true;
  town.infinity ||= new Date().toISOString();
  if (!town.mail.some((m) => m.id === "infinity")) {
    town.mail.unshift({
      id: "infinity",
      text: "100,000 m 到達おめでとう！ 村のみんなで無限の旅人をお祝いします。",
      read: false,
      fav: false,
    });
    town.mail.splice(32);
  }
  if (!town.life.events.some((e) => e.cause === "infinity"))
    recordVillage(
      town,
      "祝賀",
      [town.id],
      0,
      "infinity",
      "100,000 m 達成！ 村のみんなで無限の旅人を祝った",
      5,
    );
  const saved = saveTown(town);
  rec.flush(g);
  save("highlights4", rec.clips);
  dialog(
    '<h2>無限次元に到達！</h2><button class="gold" id="continueSky">演出をスキップして続行</button>' +
      trophyHtml +
      "<p>称号「無限の旅人」" +
      (saved ? "" : "　村の保存に失敗") +
      "</p>",
  );
  trophy();
  $("continueSky").onclick = resume;
}
$("trials").onclick = menuTrials;
$("spectate").onclick = autoMenu;
$("records").onclick = () => {
  dialog('<h2>記録の管理</h2><div id="archive"></div>' + entry("homeBtn", "タイトルへ"));
  archivePanel(town, $("archive"));
  $("homeBtn").onclick = title;
};
$("help").onclick = () => {
  dialog(
    '<h2>遊び方</h2><div class="guide"><p><b>まずは「ゲーム開始」</b><br>自動でジャンプするキツネを草の島へ。画面の端から反対側に回り込めます。</p><p><b>左右に移動</b><br>スマホ　画面の左側・右側を長押し<br>PC　← → キー または A / D<br>Ⅱ で一時停止。設定で表示や音量を調整。</p><p><b>次の目標</b><br>特殊足場やコインで FEVER を狙おう。空の冒険で秘宝を手に入れたら、村の「くらし」から冒険隊を送ろう。</p><p><b>記録を残す</b><br>自動観戦は記録対象外。端末やブラウザを変える前に「記録の管理」で保存してください。</p></div><p class="edition">v0.8.0　FINAL POLISH</p>' +
      entry("homeBtn", "戻る"),
  );
  $("homeBtn").onclick = title;
};

let challenge = false;
let training = -1;
function expeditionMenu() {
  title();
  const count = (n: number) => quests.filter((_, i) => n & (1 << i)).length;
  dialog(
    `<h2>✦ 空の冒険</h2><div class="skyProgress">秘宝 ${count(town.relics)} / ${quests.length}　復元 ${count(town.relics & town.surveyed)} / ${quests.length}</div><div id="skyMap">${quests
      .map(([name], i) => {
        const w = worlds[6 + i],
          bit = 1 << i;
        return `<button data-sky="${i + 6}"><canvas width="120" height="55"></canvas><b>${w.name}</b><small>${town.relics & bit ? (town.surveyed & bit ? "✦ 復元済み" : "◆ " + name) : w.m.toLocaleString("ja-JP") + " m"}</small></button>`;
      })
      .join(
        "",
      )}</div><p>秘宝を手に入れたら、村の「くらし」からキツネの冒険隊を送り、世界を復元しよう。</p><button id="skyVillage">村へ</button><button id="skyBack">戻る</button>`,
  );
  $("skyBack").onclick = title;
  $("skyVillage").onclick = enterVillage;
  card
    .querySelectorAll<HTMLButtonElement>("[data-sky]")
    .forEach((button, i) => {
      const ctx = button.querySelector("canvas")!.getContext("2d")!;
      ctx.setTransform(
        1 / 3,
        0,
        0,
        1 / 3,
        0,
        [-37, -5, -3, -8, -15, -4][i] ?? -23,
      );
      postcardSky(ctx, i + 6);
      button.onclick = () => {
        const w = worlds[i + 6];
        dialog(
          `<h2>${w.name}</h2><h3>◆ ${quests[i][0]}</h3><p>${quests[i][1]}</p><p>ジャンプは自動。左右に移動して着地。<br>この旅は最高高度・通常記録の対象外です。</p><button id="fly" class="gold">出発</button><button id="returnMap">地図へ</button>`,
        );
        $("returnMap").onclick = expeditionMenu;
        $("fly").onclick = () => {
          challenge = true;
          training = i + 6;
          start();
        };
      };
    });
}
$("adventure").onclick = expeditionMenu;
const rawTown = readVillage();
const town = loadTown(
  rawTown,
  discoveries(),
  best,
  data.coins,
  recordData.stars,
  data.records,
);
const villageScreen = village(
  town,
  title,
  () => start(),
  () => (muted ? 0 : c.volume),
  (id: number) => {
    training = id;
    start();
  },
  () => ({
    combo: recordData.maxCombo,
    saves: recordData.saves,
    perfect: data.perfect,
    echoes: data.echoes,
  }),
  () => (muted ? 0 : volume),
);
let trip = journey(g);
function enterVillage() {
  title();
  home.hidden = true;
  villageScreen.open();
}
$("village").onclick = enterVillage;
function persist() {
  if (lab || training >= 0 || watching || mode) return;
  const { volume, sensitivity, dead, smooth } = normal;
  Object.assign(recordData, {
    settings: { volume, sensitivity, dead, smooth },
    mode: control.mode,
    reverse: control.reverse,
    mute: muted,
    zero: control.zero,
  });
  try {
    localStorage.setItem(saveKey, JSON.stringify(recordData));
  } catch {}
}
let flags: string[] = [],
  acc = 0,
  last = performance.now(),
  frame = 0,
  physics = 0,
  fps = 60;
$("game").oncontextmenu = (e) => e.preventDefault();
function title() {
  stopProbe(true);
  Reflect.deleteProperty(window, "perfTest");
  Reflect.deleteProperty(window, "perfRead");
  training = -1;
  watching = false;
  mode = 0;
  clean(false);
  recent = [];
  challenge = false;
  silence();
  restore();
  playback = null;
  stopPlayback();
  Object.assign(fx, standard, { labels: data.labels, shake: data.shake });
  card.replaceChildren();
  panel.replaceChildren();
  if (lab) {
    control.reverse = savedReverse;
    control.zero = savedZero;
    muted = savedMute;
    if (savedMode !== control.mode) void control.choose(savedMode);
  }
  c = normal;
  paused = true;
  lab = auto = slow = false;
  flags = [];
  panel.hidden = hud.hidden = overlay.hidden = true;
  home.hidden = false;
  equip(g, town);
  $("best").textContent = String(best);
  control.clear();
}
function start(fixture?: Kind | Kind[]) {
  stopProbe();
  unlock();
  stopPlayback();
  rec = new Recorder();
  playback = null;
  inputAt = 0;
  if (lastEnd && !lab) timing.retry = performance.now() - lastEnd;
  control.clear();
  celebrated = false;
  if (mode) {
    c = rules(normal, mode);
    day = dayJST();
  }
  if (watching)
    policy =
      strategy < 0 ? strategies[Math.floor(Math.random() * 7)] : strategy;
  g = new Game(
    c,
    lab
      ? Number(($("seed") as HTMLInputElement).value)
      : watching
        ? watchSeed
        : mode === 6
          ? dailySeed(day)
          : Math.random() * 2 ** 32,
    fixture,
  );
  if (!lab) {
    equip(g, town);
    if (watching || mode) g.fox.personal = false;
    if (watching && originWorld) {
      startAt(g, originWorld, worlds[originWorld].m, false);
      populate(g);
    }
    g.sky.quest.restored = town.relics & town.surveyed;
    if (training >= 0) {
      startAt(g, training, worlds[training].m);
      populate(g);
    }
    trip = journey(g);
    history = [];
    next = 0;
    g.previous = training >= 0 || watching || mode ? 0 : recordData.previous;
    g.a.best = best;
    persist();
  }
  paused = false;
  acc = 0;
  last = performance.now();
  home.hidden = overlay.hidden = true;
  hud.hidden = false;
  $("pause").hidden = lab;
  $("hint").textContent = "";
}
function dialog(html: string) {
  paused = true;
  control.clear();
  overlay.hidden = false;
  card.innerHTML = html;
  card.scrollTop = 0;
}
function resume() {
  paused = false;
  overlay.hidden = true;
  control.clear();
  last = performance.now();
}
function pause() {
  if (watching) {
    autoPause();
    return;
  }
  if (lab) {
    if (!g.over) paused = !paused;
    control.clear();
    return;
  }
  dialog(
    '<h2>一時停止</h2><button class="gold" id="resume">続ける</button><button id="edit">操作・サウンド設定</button><button id="exit">タイトルへ</button>',
  );
  card.insertAdjacentHTML("afterbegin", displaySelect());
  bindView();
  if (mode) {
    $("resume").onclick = resume;
    $("exit").onclick = menuTrials;
    $("edit").hidden = true;
    return;
  }
  if (training >= 0) {
    $("exit").textContent = challenge ? "空の地図へ" : "村へ戻る";
    $("exit").onclick = challenge ? expeditionMenu : enterVillage;
    $("resume").onclick = resume;
    $("edit").hidden = true;
    return;
  }
  $("resume").onclick = resume;
  $("exit").onclick = title;
  $("edit").onclick = () => settings(true);
}
function tick() {
  if (!lab && !watching && !mode && g.time >= next) {
    history.push(g.snapshot());
    if (history.length > 13) history.shift();
    next += 0.25;
  }
  if (inputAt) {
    timing.delay = performance.now() - inputAt;
    inputAt = 0;
  }
  const t0 = performance.now();
  g.policy = watching
    ? policy
    : lab
      ? Number(($("policy") as HTMLSelectElement).value) || Number(special)
      : 0;
  if (probe.enabled) {
    probe.steps++;
    if (probe.mode === "stress") stressTick(g);
  }
  const capture = probe.mode !== "no-snapshot";
  mark("highlight");
  if (capture) rec.begin(g);
  mark(auto ? "cpu" : "input");
  const command = probe.enabled
    ? beforeStep(g, auto, () => (auto ? g.cpu() : control.read(g.b.x, c)))
    : undefined;
  const input = command?.u ?? (auto ? g.cpu() : control.read(g.b.x, c)),
    index = g.a.audioIndex;
  mark("physics");
  const hit = g.step(input, command?.cpu ?? auto);
  mark("discovery");
  const regular = !lab && !mode && !watching && training < 0;
  const reached = regular && !celebrated && g.score >= 100000;
  if (reached) {
    found(g, "title/infinity");
    announce(g, "無限の旅人", 100);
  }
  if (regular) register(g, trip.log);
  else if (probe.enabled) simulateRecords(g);
  mark("highlight");
  if (capture && probe.mode !== "no-highlight") rec.end(g, input);
  mark("audio");
  if (probe.mode !== "no-audio") sounds(g, index);
  if (lab) g.stage.stats[g.kind].ms += performance.now() - t0;
  const v = muted || probe.mode === "no-audio" ? 0 : c.volume;
  if (hit) sound(g, v, fx.pitch);
  if (g.sky.stageTime === g.time)
    tone(330 + g.sky.id * 70, v, 0.54, 840 + g.sky.id * 95);
  if (g.saveAt === g.time) tone(290, v, 0.55, 1500);
  if (reached) {
    celebrate();
    return;
  }
  if (watching) {
    watchBest = Math.max(watchBest, g.score);
    if (g.over) {
      if (looping) {
        recent = [...rec.clips, ...recent].slice(0, 4);
        restarts++;
        start();
      } else autoPause();
    }
    return;
  }
  if (mode && g.over) {
    trialResult();
    return;
  }
  if (g.starAt === g.time && regular) {
    for (const [id, m] of Object.entries(g.a.echoes)) data.echoes[id] ??= m;
    save("profile", data);
    for (const id of g.found) recordData.stars[id] ??= new Date().toISOString();
    persist();
  }
  mark("ui");
  if (lab && hit && probe.mode !== "no-ui") {
    const position = (x: number, y: number) =>
      Math.round(x) + "," + Math.round(y);
    $("info").textContent =
      book[hit.kind][0] +
      " " +
      position(hit.x, hit.y) +
      (hit.exit
        ? " → " + position(hit.exit.x, hit.exit.y)
        : hit.kind === "rocket"
          ? " → " + position(g.b.x, g.b.y + c.rocket)
          : "") +
      " / " +
      book[hit.kind][4];
  }
  if (!lab && g.time >= g.until) {
    const p = g.stage.ps.find(
      (p) =>
        p.kind !== "normal" &&
        p.y < g.cam + 560 &&
        p.y > g.cam - 90 &&
        !g.intro.includes(p.kind),
    );
    if (p) {
      g.intro.push(p.kind);
      g.say(book[p.kind][0] + "　" + book[p.kind][4]);
    }
  }
  if (probe.enabled) {
    if (afterStep(g)) {
      paused = true;
      return;
    }
    const reset = repeat(g);
    if (reset) {
      g = reset;
      rec = new Recorder();
      return;
    }
  }
  if (challenge && (g.over || g.sky.quest.won)) {
    const won = !!g.sky.quest.won;
    const drops = bringHome(town, g);
    const saved = !won || saveTown(town);
    dialog(
      `<h2>${won ? "◆ 秘宝獲得！" : "もう一歩！"}</h2><h3>${worlds[training].name}</h3><p>${won ? drops.join(" ・ ") || quests[training - 6][0] + " は寄贈済み" : quests[training - 6][1]}</p><p>${saved ? "" : "保存できません。"} 上昇 ${g.score - worlds[training].m} m</p><button class="gold" id="nextSky">${won ? "空の地図へ" : "再挑戦"}</button><button id="skyExit">${won ? "村へ" : "地図へ"}</button>`,
    );
    $("nextSky").onclick = won ? expeditionMenu : () => start();
    $("skyExit").onclick = won ? enterVillage : expeditionMenu;
    return;
  }
  if (!g.over) return;
  paused = true;
  tone(360, v, 0.42, 70);
  if (lab) {
    if (!auto) mistakes++;
    $("hint").textContent = auto ? "CPU 落下" : "手動で落下";
    return;
  }
  if (training >= 0) {
    dialog(
      "<h2>練習旅行　" +
        worlds[training].name +
        "</h2><p>" +
        g.score +
        ' m　記録・報酬の対象外</p><button id="trainAgain">もう一度</button><button id="trainExit">村に戻る</button>',
    );
    $("trainAgain").onclick = () => start();
    $("trainExit").onclick = enterVillage;
    return;
  }
  lastEnd = performance.now();
  const previous = Math.floor(recordData.previous / 10),
    oldBest = best,
    summary = finish(g, rec.clips);
  const changes = trip.finish(town, discoveries());
  const saved = saveTown(town);
  failure = history[0];
  history = [];
  try {
    sessionStorage.setItem("practice.4", failure);
  } catch {}
  Object.assign(recordData, {
    previous: g.peak,
    maxCombo: Math.max(recordData.maxCombo, g.maxCombo),
    bonus: Math.max(recordData.bonus, g.bonus),
    rise: Math.max(recordData.rise, g.rise),
    saves: recordData.saves + g.saves,
  });
  persist();
  const record = g.score > best;
  best = Math.max(best, g.score);
  let note = saved ? "" : "村の記録を保存できません";
  try {
    localStorage.setItem(key, String(best));
  } catch {
    note = "端末への保存不可";
  }
  dialog(
    `<h2>${record ? "新記録！" : "GAME OVER"}</h2><button id="again" class="gold">もう一度</button><h1>${g.score} m</h1><p>前回差 ${g.score - previous} m　BEST差 ${g.score - oldBest} m<br>★ BEST ${best} m ${note}<br>最大 ${g.maxCombo} CHAIN　生還 ${g.saves} 回</p><button id="visit">村へ　Lv.${rank(town)}</button><p>${changes.join(" ・ ")}</p>${summary}<button id="exit">タイトルへ</button>`,
  );
  $("music").onclick = () => listen(g.a.music, muted ? 0 : c.volume);
  card
    .querySelectorAll<HTMLButtonElement>("[data-clip]")
    .forEach(
      (el) => (el.onclick = () => watch(highlights[Number(el.dataset.clip)])),
    );
  $("visit").onclick = enterVillage;
  $("again").onclick = () => start();
  $("exit").onclick = title;
}
type Range = [keyof typeof defaults, string, number, number, number];
const ranges: Range[] = [
  ["sensitivity", "感度", 0.2, 3, 0.1],
  ["dead", "遊び角 °", 0, 15, 1],
  ["smooth", "平滑化係数", 2, 40, 1],
  ["volume", "音量 %", 0, 100, 1],
  ["gravity", "重力", 800, 1700, 10],
  ["jump", "初速", 540, 870, 10],
  ["speed", "横速度", 160, 340, 5],
  ["accel", "加速", 900, 3000, 50],
  ["brake", "減速", 1000, 3200, 50],
  ["width", "足場幅", 50, 116, 2],
  ["gap", "間隔", 60, 185, 1],
  ["move", "移動速度", 0, 140, 5],
  ["line", "開始位置 %", 32, 65, 1],
  ["follow", "カメラ追従", 4, 20, 1],
  ["period", "消滅周期 s", 1, 6, 0.1],
  ["iceTime", "氷 s", 0.1, 2, 0.1],
  ["boost", "中央倍率", 1.1, 2, 0.01],
  ["rocket", "ロケット px", 240, 660, 10],
  ["spin", "回転 rad/s", 0.5, 4, 0.1],
  ["growth", "成長 px/s", 5, 40, 1],
  ["frequency", "特殊島 %", 0, 100, 1],
];
function sliders(list: Range[]) {
  return list
    .map(
      ([k, name, min, max, step]) =>
        `<label>${name}<b id="v${k}">${c[k]}</b><input data-key="${k}" type="range" min="${min}" max="${max}" step="${step}" value="${c[k]}"></label>`,
    )
    .join("");
}
function options() {
  return `<select id="mode">${Object.entries(modes)
    .map(
      ([k, v]) =>
        `<option value="${k}" ${control.mode === k ? "selected" : ""}>${v}</option>`,
    )
    .join("")}</select>
 <button id="allow">傾きセンサーを許可・再試行</button>
 <button id="cal">今の傾きを基準にする</button><output id="sensor"></output>
 <label>傾き左右反転<input type="checkbox" id="rev" ${control.reverse ? "checked" : ""}></label>
 ${sliders(ranges.slice(0, 4))}<label>ミュート<input type="checkbox" id="mute" ${muted ? "checked" : ""}></label>`;
}
function bind(root: HTMLElement) {
  root.querySelectorAll<HTMLInputElement>("[data-key]").forEach(
    (el) =>
      (el.oninput = () => {
        const k = el.dataset.key as keyof typeof defaults;
        c[k] = Number(el.value);
        $("v" + k).textContent = el.value;
        if (k === "width")
          for (const p of g.stage.ps) p.w = c.width * (p.route ? 1 : 0.78);
      }),
  );
  const select = $("mode") as HTMLSelectElement;
  select.onchange = () => void control.choose(select.value as Mode);
  $("allow").onclick = () => void control.choose("tilt");
  $("cal").onclick = () => {
    control.zero = control.gamma || 0;
    control.filtered = 0;
  };
  $("rev").onchange = () => (control.reverse = !control.reverse);
  $("mute").onchange = () => (muted = !muted);
}
function settings(inGame = false) {
  dialog(
    "<h2>設定</h2>" +
      displaySelect() +
      quality() +
      options() +
      album() +
      "<details><summary>記録・星座 " +
      Object.keys(recordData.stars).length +
      "/5</summary><p>生還 " +
      recordData.saves +
      " 回　最大上昇 " +
      (recordData.rise / 10).toFixed(1) +
      " m<br>最高 " +
      recordData.maxCombo +
      " CHAIN　+" +
      recordData.bonus +
      " pt</p>" +
      stars
        .map(
          (name, i) =>
            "<p>" +
            name +
            "　" +
            (recordData.stars[i]
              ? new Date(recordData.stars[i]).toLocaleDateString()
              : "未発見") +
            "</p>",
        )
        .join("") +
      "</details>" +
      '<button class="gold" id="done">戻る</button>',
  );
  bind(card);
  bindView();
  preferences(false);
  bindAlbum(() => (muted ? 0 : c.volume));
  $("done").onclick = () => {
    persist();
    inGame ? pause() : title();
  };
}
function labScreen() {
  stopProbe(true);
  special = false;
  panel.hidden = false;
  panel.innerHTML = `<h2>DEBUG LAB</h2>
 <button id="stop">停止</button><button id="step">1 コマ</button><button id="slow">×1</button><button id="cpu">CPU OFF</button>
 <pre id="stats"></pre>${performancePanel}
 <input id="seed" type="number" value="42" aria-label="シード"><button id="reset">シード再生成</button>
 <button id="exit">終了</button><output hidden id="bench"></output>${worldPanel()}${actionLab()}
 <details><summary>物理・生成（間隔は新規生成分）</summary>
 <label>跳躍高 px<input type="range" id="height" step="any"></label>${sliders(ranges.slice(4, 13))}</details>
 <details><summary>操作・センサー・音</summary>${options()}</details>
 <label>接触枠<input type="checkbox" value="hit" class="flag"></label>
 <label>無入力予測<input type="checkbox" value="path" class="flag"></label>
 <label>静止からの移動範囲<input type="checkbox" value="area" class="flag"></label>
 <label>通常ルート<input type="checkbox" value="route" class="flag"></label>
 <details open><summary>PLATFORM LAB　28種類</summary>
 <button id="practice">落下前から練習</button><button id="save">生還テスト</button>
 <button id="stars">星座テスト</button><button id="listen">♪ 試聴</button>
 <label>特殊島を狙うCPU<input id="special" type="checkbox"></label>
 ${[0, 1, 2].map((i) => '<select aria-label="連鎖 ' + (i + 1) + '" id="slot' + i + '">' + kinds.map((k) => '<option value="' + k + '" ' + (k === ["spring", "trampoline", "rocket"][i] ? "selected" : "") + ">" + book[k][0] + "</option>").join("") + "</select>").join("")}
 <button id="sequence">3連配置</button>
 <output id="info">足場を選ぶと個別テストを開始します</output>
 ${kinds.map((k) => '<button data-kind="' + k + '">' + book[k][1] + " " + book[k][0] + "</button>").join("")}
 ${sliders(ranges.slice(13))}
 </details>
 <details><summary>足場統計・演奏履歴</summary><pre id="metrics"></pre></details><p><button id="audit">生成検証 10 × 60段</button><button id="restore">初期値復元</button></p>
 <output id="result"></output>`;
  bind(panel);
  const height = $("height") as HTMLInputElement;
  function syncHeight() {
    height.min = String(540 ** 2 / (2 * c.gravity));
    height.max = String(870 ** 2 / (2 * c.gravity));
    height.value = String(apex(c));
  }
  height.oninput = () => {
    c.jump =
      Math.round(Math.sqrt(2 * c.gravity * Number(height.value)) / 10) * 10;
    panel.querySelector<HTMLInputElement>("[data-key=jump]")!.value = String(
      c.jump,
    );
    $("vjump").textContent = String(c.jump);
  };
  panel.oninput = (e) => {
    syncHeight();
    if (
      (e.target as HTMLInputElement).dataset.key ||
      ["threshold", "duration", "power", "perfect", "great", "edge"].includes(
        (e.target as HTMLInputElement).dataset.tune || "",
      )
    ) {
      rec = new Recorder();
      rec.serial = g.a.serial;
    }
  };
  syncHeight();
  $("exit").onclick = title;
  $("restore").onclick = () => {
    Object.assign(fx, standard);
    c = { ...defaults };
    control.reverse = muted = auto = slow = false;
    control.zero = mistakes = 0;
    flags = [];
    void control.choose(
      matchMedia("(pointer:coarse)").matches ? "touch" : "keys",
    );
    labScreen();
  };
  $("stop").onclick = pause;
  $("step").onclick = () => {
    paused = true;
    if (!g.over) tick();
  };
  $("slow").onclick = () => {
    slow = !slow;
    $("slow").textContent = slow ? "×0.25" : "×1";
  };
  $("cpu").onclick = () => {
    auto = !auto;
    $("cpu").textContent = auto ? "CPU ON" : "CPU OFF";
  };
  const select = (id: string) => $(id) as HTMLInputElement;
  $("special").onchange = () => (special = select("special").checked);
  $("sequence").onclick = () =>
    start([0, 1, 2].map((i) => select("slot" + i).value as Kind));
  $("listen").onclick = () => {
    unlock();
    tone(scale[preview++ % scale.length], muted ? 0 : c.volume, 0.65);
  };
  $("practice").onclick = () => {
    try {
      failure ||= sessionStorage.getItem("practice.4") || "";
    } catch {}
    if (!failure) {
      $("info").textContent = "通常プレイで一度落下してください";
      return;
    }
    start();
    g = Game.restore(failure);
    Object.assign(c, g.c);
    g.c = c;
    paused = true;
    panel.querySelectorAll<HTMLInputElement>("[data-key]").forEach((el) => {
      const k = el.dataset.key as keyof typeof defaults;
      el.value = String(c[k]);
      $("v" + k).textContent = el.value;
    });
    syncHeight();
    $("info").textContent = "復元済み・再開で練習";
  };
  $("save").onclick = () => {
    start("rebound");
    g.cam = g.stage.ps[1].y + 82;
    g.b.y = g.cam + 100;
    g.b.vy = -780;
    g.stage.ps = g.stage.ps.filter((p) => p.kind === "rebound" || p.y > g.b.y);
  };
  $("stars").onclick = () => {
    start(["note", "note", "note"]);
    const id = Math.abs(Math.trunc(Number(select("seed").value))) % 5;
    for (const p of g.stage.ps) delete p.star;
    g.stage.ps.slice(1, 4).forEach((p, i) => {
      p.star = id * 3 + i;
      p.origin = p.x = 180 + patterns[id][i];
    });
  };
  $("reset").onclick = () => start();
  panel.querySelectorAll<HTMLButtonElement>("[data-kind]").forEach(
    (b) =>
      (b.onclick = () => {
        const k = b.dataset.kind as Kind;
        start(k);
        $("info").textContent =
          book[k][4] + " / " + book[k][5] + " / 解放 " + book[k][3] + " 段";
      }),
  );
  panel.onchange = () =>
    (flags = Array.from(
      panel.querySelectorAll<HTMLInputElement>(".flag:checked"),
      (e) => e.value,
    ));
  $("audit").onclick = () => {
    paused = true;
    const a = audit(
      c,
      Number(($("seed") as HTMLInputElement).value),
      10,
      60,
      special,
    );
    $("result").textContent =
      `検査 ${a.checked}段　到達不能 ${a.unreachable}　生成失敗 ${a.failed}\nCPU成功 ${a.success}　CPU失敗 ${a.cpuFail}\n手動落下（別集計） ${mistakes}`;
  };
  start();
  panel.onclick = (e) => {
    if (["take", "hazard"].includes((e.target as HTMLElement).id)) {
      rec = new Recorder();
      rec.serial = g.a.serial;
    }
  };
  bindPerformance(
    () => g,
    (copy) => {
      g = copy;
      rec = new Recorder();
      rec.serial = g.a.serial;
      paused = false;
      acc = 0;
      last = performance.now();
    },
    start,
  );
  bindWorld(() => g, start);
  bindAction(
    () => g,
    start,
    watch,
    () => {
      const f = rec.frames[0];
      if (!f) return undefined;
      return {
        state: f.state,
        inputs: f.inputs.slice(),
        at: g.time,
        name: "比較",
        seed: g.a.seed,
        weight: 1,
        policy: auto ? "CPU" : "手動",
        version: 4,
        end: "",
      };
    },
  );
}
$("lab").onclick = () => {
  savedMode = control.mode;
  savedReverse = control.reverse;
  savedZero = control.zero;
  savedMute = muted;
  lab = true;
  c = { ...normal };
  mistakes = 0;
  labScreen();
};
$("museum").onclick = () => {
  dialog("");
  museum(card, title, muted ? 0 : c.volume);
  if (town.infinity) {
    card.insertAdjacentHTML(
      "afterbegin",
      "<details><summary>∞ 無限の旅人</summary>" + trophyHtml + "</details>",
    );
    trophy();
  }
};
$("play").onclick = () => start();
$("settings").onclick = () => settings();
$("pause").onclick = pause;
document.addEventListener("visibilitychange", () => {
  last = performance.now();
  acc = 0;
  control.clear();
  if (document.hidden && !paused) pause();
});
window.addEventListener("blur", () => control.clear());
window.addEventListener("keydown", (e) => {
  if (e.code === "Escape" && !e.repeat && villageScreen.active) {
    villageScreen.back();
    return;
  }
  if (
    e.code === "Escape" &&
    !e.repeat &&
    home.hidden &&
    !playback &&
    !$("continueSky") &&
    !g.over &&
    !(challenge && g.sky.quest.won)
  )
    paused ? resume() : pause();
});
function loop(now: number) {
  if (probe.enabled) beginFrame();
  const startTime = performance.now(),
    elapsed = Math.max(0, now - last);
  last = now;
  fps = 0.94 * fps + 0.06 * (1000 / Math.max(elapsed, 1));
  mark("input");
  control.watch();
  mark("ui");
  if (villageScreen.active) {
    if (!document.hidden) villageScreen.draw(Math.min(0.1, elapsed / 1000));
    requestAnimationFrame(loop);
    return;
  }
  if (
    (!overlay.hidden || lab) &&
    Math.floor(now / 100) !== Math.floor((now - elapsed) / 100)
  ) {
    const root = lab ? panel : card,
      sel = root.querySelector<HTMLSelectElement>("#mode");
    if (sel) {
      if (sel.value !== control.mode) sel.value = control.mode;
      root.querySelector("#sensor")!.textContent =
        `γ ${Number.isFinite(control.gamma) ? control.gamma.toFixed(1) : "—"}°　基準 ${control.zero.toFixed(1)}°　${control.status}`;
    }
  }
  if (playback) {
    const player = playback;
    acc += Math.min(0.08, elapsed / 1000);
    while (acc >= dt && player.i < player.clip.inputs.length) {
      const index = player.game.a.audioIndex;
      const h = player.game.step(
        player.clip.inputs[player.i++],
        player.clip.policy !== "手動",
      );
      if (h) sound(player.game, muted ? 0 : c.volume, fx.pitch);
      sounds(player.game, index);
      acc -= dt;
    }
    if (!muted) music(player.game, volume);
    draw(player.game, player.game.time, false, flags);
    $("score").textContent = player.game.score + " m";
    if (player.i >= player.clip.inputs.length) {
      playback = null;
      overlay.hidden = lab;
      $("hint").textContent = "";
      $("pause").hidden = lab;
      acc = 0;
    }
    requestAnimationFrame(loop);
    return;
  }
  if (!paused) {
    acc += Math.min(0.08, elapsed / 1000) * (slow ? 0.25 : 1);
    while (acc >= dt && !paused) {
      tick();
      acc -= dt;
    }
    physics = performance.now() - startTime;
  }
  const drawAt = performance.now();
  adapt(elapsed, now);
  mark("audio");
  if (!paused && !muted && probe.mode !== "no-audio") music(g, volume);
  mark("background");
  draw(g, home.hidden ? g.time : now / 1000, !home.hidden, flags);
  mark("ui");
  timing.draw = performance.now() - drawAt;
  timing.frame = elapsed;
  if ($("score").textContent !== g.score + " m")
    $("score").textContent = g.score + " m";
  if (!lab && home.hidden) {
    const hint = watching
      ? "AUTO " + policies[policy] + "　最高 " + watchBest + " m"
      : mode
        ? statusOf(g, mode)
        : training >= 0
          ? challenge
            ? ""
            : "練習旅行・記録対象外"
          : control.status.includes("不可")
            ? "傾き取得不可・左右タッチ"
            : g.time < 3
              ? {
                  keys: "← → または A / D で移動",
                  mouse: "マウスで左右に移動",
                  drag: "押した位置から左右にドラッグ",
                  touch: "画面の左・右を長押し",
                  tilt: "端末を左右に傾ける",
                }[control.mode]
              : "";
    if ($("hint").textContent !== hint) $("hint").textContent = hint;
  }
  if (lab && probe.mode !== "no-ui") {
    if ($("stop").textContent !== (paused ? "再開" : "停止"))
      $("stop").textContent = paused ? "再開" : "停止";
    if (Math.floor(now / 200) !== Math.floor((now - elapsed) / 200)) {
      worldMeter(g, fps);
      meter(g);
      $("metrics").textContent =
        "出現 着地 CPU 平均/最大px 連鎖 落下 却下 ms\n" +
        kinds
          .map((k) => {
            const m = g.stage.stats[k];
            return (
              book[k][0] +
              " " +
              [
                m.seen,
                m.hits,
                m.cpu,
                Math.round(m.total / (m.hits || 1)) + "/" + Math.round(m.max),
                m.combos,
                m.falls,
                m.reject,
                m.ms.toFixed(1),
              ].join(" ")
            );
          })
          .join("\n") +
        "\n♪ " +
        g.notes
          .slice(-8)
          .map((n) => n.hz)
          .join(" ");
    }
    const b = g.b;
    if (paused || Math.floor(now / 80) !== Math.floor((now - elapsed) / 80))
      $("stats").textContent =
        `${fps.toFixed()} FPS　処理 ${frame.toFixed(2)} ms　物理 ${physics.toFixed(2)} ms\nXY ${b.x.toFixed()}, ${b.y.toFixed()}　速度 ${b.vx.toFixed()}, ${b.vy.toFixed()}\n最高跳躍 ${apex(c).toFixed(1)} px　生成 ${g.stage.count}　着地 ${g.landings}\n${g.combo} CHAIN　+${g.bonus} pt　生還 ${g.saves}　★ ${g.found.length}`;
  }
  frame = performance.now() - startTime;
  if (lab && $("bench")?.dataset.active === "1")
    $("bench").dataset.sample = [
      frame,
      physics,
      timing.draw,
      g.time,
      g.a.fever,
      g.a.audioIndex,
      ...rendering.layers,
      rendering.objects,
      g.sky.id,
      rendering.level,
      g.score,
    ].join(",");
  if (probe.enabled) finishFrame(g, rec, elapsed, acc, town.routes.length);
  requestAnimationFrame(loop);
}
title();
requestAnimationFrame(loop);
