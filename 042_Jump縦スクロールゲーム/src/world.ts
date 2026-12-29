import { skyQuest, skyLand, skyTick, enterSky, crest } from "./adventure.ts";
import {
  dt,
  diff,
  wrap,
  apex,
  type Config,
  type Kind,
  type Platform,
} from "./physics.ts";
import { platform, type Game } from "./stage.ts";
import { mark, playEvent, award, techs, pairs } from "./action.ts";
import { scale } from "./catalog.ts";
export const times = ["早朝", "昼", "夕焼け", "夜"];
export const climates = ["晴れ", "曇り", "風", "雪", "嵐", "オーロラ"];
export const festivals = [
  "追い風",
  "上昇気流",
  "コイン雨",
  "花吹雪",
  "雲の大移動",
  "バネ祭り",
  "音楽の嵐",
];
export const beasts = ["天空クジラ", "巨大クラゲ"];
export const islands = ["宝石の島", "永遠の花園", "音楽の島"];
export const foes = ["ハチ", "鳥", "いたずら雲"];
export const songs = [
  "若草の朝",
  "木の実の拍子",
  "花びら便り",
  "白い航路",
  "雪のプリズム",
  "潮のゆりかご",
  "茜の風見鶏",
  "石の記憶",
  "七色の輪",
  "稲妻の鼓動",
  "真鍮の翼",
  "雲上の凱旋",
  "雲海鉄道",
  "翠のカノン",
  "地球の夜明け",
  "軌道信号",
  "衛星の庭",
  "光の淵",
  "流星の糸",
  "めぐる空",
];
export const gates = [3, 4, 5];
export const paths: Kind[][] = [
  ["ice", "rocket"],
  ["spring", "rebound"],
  ["vanish", "secret", "warp"],
  Array(5).fill("note"),
  ["grow", "split", "copy"],
  ["normal", "rebound"],
];
type World = {
  id: string;
  name: string;
  m: number;
  desc: string;
  gravity: number;
  wind: number;
  accel: number;
  brake: number;
  move: number;
  lift: number;
  pull: number;
  kinds: Kind[];
  item: number;
  enemy: number;
  every: number;
  events: number[];
  days: number[];
  weather: number[];
  animal: number[];
  palette: string[];
  notes: number[];
  beat: number;
  density: number;
};
export const worlds: World[] = [
  {
    id: "field",
    name: "草原",
    m: 0,
    desc: "風の穏やかな旅立ちの丘",
    gravity: 1,
    wind: 0,
    accel: 1,
    brake: 1,
    move: 1,
    lift: 0,
    pull: 0,
    kinds: ["spring", "petal"],
    item: 4,
    enemy: 0,
    every: 15,
    events: [0, 2, 5],
    days: [1, 0, 2],
    weather: [0, 1, 2],
    animal: [],
    palette: ["#3887ed", "#7edcfc", "#fff0b1", "#74b691", "#295c69"],
    notes: [0, 2, 4, 1, 3, 2, 1, 4],
    beat: 0.39,
    density: 14,
  },
  {
    id: "tree",
    name: "巨大樹",
    m: 500,
    desc: "枝を渡り、揺れるツタへ",
    gravity: 0.98,
    wind: 5,
    accel: 1.03,
    brake: 1,
    move: 0.9,
    lift: 0,
    pull: 0,
    kinds: ["vine", "grow"],
    item: 4,
    enemy: 0,
    every: 11,
    events: [0, 3, 5],
    days: [0, 1, 2],
    weather: [1, 0, 2],
    animal: [],
    palette: ["#155759", "#69c995", "#ffea91", "#358971", "#164957"],
    notes: [0, 3, 1, 2, 0, 4, 2, 1],
    beat: 0.47,
    density: 18,
  },
  {
    id: "garden",
    name: "空中花園",
    m: 700,
    desc: "花吹雪と一度きりの花びら",
    gravity: 0.95,
    wind: -9,
    accel: 1.04,
    brake: 0.96,
    move: 0.96,
    lift: 10,
    pull: 0,
    kinds: ["petal", "vine"],
    item: 3,
    enemy: 0,
    every: 12,
    events: [3, 2, 6],
    days: [2, 0, 1],
    weather: [0, 2, 1],
    animal: [],
    palette: ["#966bd8", "#f9a8bb", "#fff3b9", "#be72a5", "#5b468b"],
    notes: [2, 4, 3, 5, 2, 3, 1, 0],
    beat: 0.31,
    density: 22,
  },
  {
    id: "cloud",
    name: "雲",
    m: 1000,
    desc: "雲の楽譜と軽い上昇気流",
    gravity: 0.93,
    wind: 12,
    accel: 1.08,
    brake: 0.98,
    move: 1.12,
    lift: 30,
    pull: 0,
    kinds: ["mist", "draft", "note"],
    item: 4,
    enemy: 1,
    every: 12,
    events: [4, 1, 6],
    days: [1, 2, 3],
    weather: [1, 2, 4],
    animal: [],
    palette: ["#3f6ed2", "#85d6fc", "#fff5ee", "#a9baf7", "#7499dc"],
    notes: [0, 4, 2, 5, 3, 1, 4, 2],
    beat: 0.56,
    density: 16,
  },
  {
    id: "frost",
    name: "氷晶",
    m: 1200,
    desc: "雪の中で横の慣性が残る",
    gravity: 0.99,
    wind: -8,
    accel: 0.97,
    brake: 0.75,
    move: 0.85,
    lift: 0,
    pull: 0,
    kinds: ["icicle", "ice"],
    item: 4,
    enemy: 2,
    every: 10,
    events: [0, 5, 6],
    days: [3, 0, 1],
    weather: [3, 5, 4],
    animal: [],
    palette: ["#232362", "#4864b6", "#a2fafa", "#557ec0", "#24418b"],
    notes: [5, 2, 4, 1, 3, 0, 2, 4],
    beat: 0.51,
    density: 28,
  },
  {
    id: "sea",
    name: "天空の海",
    m: 3000,
    desc: "潮の引力と雲を泳ぐ巨影",
    gravity: 0.91,
    wind: 4,
    accel: 1,
    brake: 0.92,
    move: 0.94,
    lift: 14,
    pull: 6,
    kinds: ["foam", "shoal"],
    item: 3,
    enemy: 2,
    every: 14,
    events: [1, 2, 6],
    days: [1, 3, 0],
    weather: [0, 5, 1],
    animal: [0, 1],
    palette: ["#113c98", "#218dc7", "#5ee5ce", "#2481aa", "#0b4e85"],
    notes: [0, 2, 1, 4, 3, 0, 5, 2],
    beat: 0.62,
    density: 22,
  },
  upper(
    "sunset",
    "夕焼けの世界",
    1600,
    "影をたどって進もう",
    ["ember", "spring"],
    ["#552767", "#f56861", "#ffdc76", "#d25b53", "#642e58"],
    0.97,
    7,
    [2],
    [0, 2],
    [2, 4, 3, 1, 0, 2, 1, 3],
  ),
  upper(
    "ruins",
    "天空遺跡",
    2000,
    "石碑を渡り光の橋へ",
    ["rune", "bridge"],
    ["#14285d", "#478eaf", "#ffdd96", "#70bbaf", "#324470"],
    0.95,
    -3,
    [0, 1],
    [0, 1],
    [0, 4, 1, 3, 2, 1, 4, 0],
  ),
  upper(
    "rainbow",
    "虹の世界",
    4000,
    "赤・黄・青の順につなごう",
    ["prism", "petal"],
    ["#4b4bc9", "#49d5fe", "#fff2a5", "#cf9df2", "#614a99"],
    0.93,
    4,
    [1],
    [0],
    [1, 2, 4, 3, 2, 4, 5, 3],
  ),
  upper(
    "storm",
    "雷雲地帯",
    5000,
    "光る帯を避けて避雷針へ",
    ["rod", "draft"],
    ["#19153b", "#544983", "#df76b1", "#424675", "#292954"],
    0.98,
    -8,
    [3],
    [4, 2],
    [3, 1, 0, 2, 0, 4, 1, 0],
  ),
  upper(
    "brass",
    "天空機械都市",
    6500,
    "電磁足場で巨神に反撃",
    ["coil", "moving"],
    ["#103351", "#297f91", "#f8ad68", "#336175", "#162e4e"],
    0.99,
    2,
    [1, 2],
    [0, 1],
    [4, 1, 3, 0, 1, 4, 2, 0],
  ),
  upper(
    "castle",
    "浮遊城",
    8000,
    "跳ね橋で王冠を取り戻そう",
    ["drawbridge", "note"],
    ["#36358a", "#9675dc", "#ffceb2", "#86549d", "#413575"],
    0.94,
    6,
    [0, 1],
    [0, 5],
    [2, 0, 3, 4, 5, 4, 1, 3],
  ),
  {
    ...upper(
      "strato",
      "成層圏",
      10000,
      "列車を追って風に乗ろう",
      ["balloon", "draft", "vine"],
      ["#154186", "#51b6ed", "#ffecc4", "#436390", "#375576"],
      0.92,
      17,
      [1],
      [0],
      [1, 4, 2, 3, 2, 4, 1, 5],
    ),
    pull: 0,
    events: [0, 1, 2, 6],
    enemy: 2,
    every: 19,
  },
  {
    ...upper(
      "aurora",
      "オーロラ",
      15000,
      "光と旋律をつなごう",
      ["bridge", "note", "mist"],
      ["#121748", "#264478", "#55cabb", "#207577", "#132965"],
      0.95,
      -4,
      [1],
      [0],
      [0, 4, 1, 3, 2, 5, 4, 2],
    ),
    pull: 0,
    events: [0, 1, 2, 6],
    enemy: 2,
    every: 19,
  },
  {
    ...upper(
      "space",
      "宇宙空間",
      20000,
      "低重力で大きく跳ぼう",
      ["orbit", "foam", "rebound"],
      ["#050d27", "#10205d", "#515992", "#262653", "#283358"],
      0.72,
      1,
      [1],
      [0],
      [0, 2, 4, 5, 1, 3, 2, 0],
    ),
    pull: 0,
    events: [0, 1, 2, 6],
    enemy: 2,
    every: 19,
  },
  {
    ...upper(
      "station",
      "宇宙ステーション",
      25000,
      "回転する衛星軌道へ",
      ["orbit", "moving", "coil"],
      ["#10193b", "#1c4770", "#52778d", "#335377", "#282956"],
      0.88,
      3,
      [1],
      [0],
      [3, 0, 2, 1, 5, 4, 1, 2],
    ),
    pull: 0,
    events: [0, 1, 2, 6],
    enemy: 2,
    every: 19,
  },
  {
    ...upper(
      "planets",
      "惑星群",
      35000,
      "惑星の引力に乗ろう",
      ["balloon", "orbit", "trampoline"],
      ["#24145a", "#7e4595", "#ed8660", "#874c82", "#3f2649"],
      0.82,
      0,
      [1],
      [0],
      [2, 1, 5, 0, 4, 1, 3, 2],
    ),
    pull: -24,
    events: [0, 1, 2, 6],
    enemy: 2,
    every: 19,
  },
  {
    ...upper(
      "hole",
      "ブラックホール",
      50000,
      "中心に引き寄せられる",
      ["bridge", "vanish", "draft"],
      ["#070820", "#261549", "#421a50", "#4d1953", "#121530"],
      0.94,
      0,
      [1],
      [0],
      [0, 1, 4, 0, 3, 2, 1, 0],
    ),
    pull: 32,
    events: [0, 1, 2, 6],
    enemy: 2,
    every: 19,
  },
  {
    ...upper(
      "galaxy",
      "銀河",
      75000,
      "流星と星座を結ぼう",
      ["note", "bridge", "copy"],
      ["#170d45", "#412372", "#202c75", "#482a60", "#19133d"],
      0.86,
      6,
      [1],
      [0],
      [4, 1, 3, 2, 0, 5, 2, 4],
    ),
    pull: 0,
    events: [0, 1, 2, 6],
    enemy: 2,
    every: 19,
  },
  {
    ...upper(
      "infinity",
      "無限次元",
      100000,
      "いくつもの空が重なる",
      ["draft", "note", "grow", "bridge", "petal", "shoal"],
      ["#092661", "#8751a8", "#ffab82", "#341257", "#235178"],
      0.9,
      4,
      [1],
      [0],
      [5, 0, 2, 3, 4, 1, 3, 2],
    ),
    pull: 6,
    events: [0, 1, 2, 6],
    enemy: 2,
    every: 19,
  },
];
function upper(
  id: string,
  name: string,
  m: number,
  desc: string,
  kinds: Kind[],
  palette: string[],
  gravity: number,
  wind: number,
  days: number[],
  weather: number[],
  notes: number[],
): World {
  return {
    id,
    name,
    m,
    desc,
    kinds,
    palette,
    gravity,
    wind,
    days,
    weather,
    notes,
    accel: 1,
    brake: 1,
    move: 1,
    lift: 0,
    pull: 0,
    item: 4,
    enemy: 1,
    every: 13,
    events: [0, 1, 2, 5],
    animal: [],
    beat: 0.32 + 0.025 * notes[0],
    density: 16,
  };
}
const altitudeOrder = worlds
  .map((_, i) => i)
  .sort((a, b) => worlds[a].m - worlds[b].m);
export function zone(m: number) {
  return altitudeOrder.findLast((i) => worlds[i].m <= m) ?? 0;
}
export type Enemy = {
  id: number;
  x: number;
  y: number;
  ox: number;
  oy: number;
  age: number;
  warn: number;
  seen?: boolean;
};
export function atmosphere() {
  return {
    quest: skyQuest(),
    id: 0,
    from: 0,
    mix: 1,
    fixed: -1,
    until: 0,
    branch: -1,
    visits: 0,
    wind: 0,
    gravity: 1,
    day: 1,
    weather: 0,
    weatherWas: 0,
    dayWas: 1,
    climateAt: -8,
    dayLock: -1,
    weatherLock: -1,
    event: -1,
    forecast: -1,
    start: 0,
    end: 0,
    next: 18,
    cycles: 0,
    hurt: -5,
    enemies: [] as Enemy[],
    ride: 0,
    carrier: 0,
    offset: 0,
    landedActor: 0,
    log: [] as { key: string; at: number; h: number; n: number }[],
    serial: 0,
    history: [] as { at: number; id: number }[],
    portalAt: 0,
    notice: "",
    noticeUntil: 0,
    trip: -1,
    progress: 0,
    lastIsland: -1,
    relay: 0,
    relayDone: 0,
    jetID: -1,
    magnetAt: -1,
    stageTime: 0,
    gateCount: 0,
    mixTime: 2.4,
    weatherTime: 26,
    forceWind: 0,
    nextHint: 0,
  };
}
export function found(g: Game, key: string) {
  const s = g.sky;
  s.log.push({ key, at: g.time, h: g.score, n: ++s.serial });
  if (s.log.length > 48) s.log.shift();
}
function message(g: Game, text: string, d = 2) {
  g.sky.notice = text;
  g.sky.noticeUntil = g.time + d;
}
function climate(g: Game) {
  const s = g.sky,
    w = worlds[s.id],
    n = (g.a.seed + Math.floor(g.time / 26)) >>> 0;
  s.dayWas = s.day;
  s.weatherWas = s.weather;
  s.climateAt = g.time;
  s.day = s.dayLock >= 0 ? s.dayLock : w.days[n % w.days.length];
  s.weather =
    s.weatherLock >= 0 ? s.weatherLock : w.weather[n % w.weather.length];
  s.weatherTime = g.time + 26;
  found(g, "weather/" + s.weather);
}
export function change(g: Game, id: number, instant = false) {
  const s = g.sky;
  s.from = instant ? id : s.id;
  if (s.id !== id || instant) enterSky(g, id);
  s.id = id;
  s.mix = instant ? 1 : 0;
  s.stageTime = g.time;
  s.visits++;
  climate(g);
  if (instant) {
    s.dayWas = s.day;
    s.weatherWas = s.weather;
  }
  found(g, "world/" + id);
  found(g, "song/" + id);
  if (!instant) {
    message(g, worlds[id].name + "　" + worlds[id].desc, 2.8);
    mark(g, worlds[id].name, 5);
    playEvent(g, scale[id % scale.length], 0.5);
  }
}
export function nowWorld(g: Game) {
  const s = g.sky;
  return s.fixed >= 0
    ? s.fixed
    : g.score >= 100000 && g.score < 100040
      ? 19
      : g.score < s.until
        ? s.branch
        : zone(g.score);
}
export function event(g: Game, id: number) {
  const s = g.sky;
  if (s.event >= 0 || s.forecast >= 0 || (g.time < s.end + 12 && s.end > 0))
    return false;
  s.start = g.time + 2;
  s.forecast = id;
  s.cycles++;
  message(g, "予告　" + festivals[id]);
  return true;
}
export function physics(g: Game): Config {
  const c = g.c,
    s = g.sky;
  if (!c.worlds || !c.actions || g.fixtures) return c;
  const a = worlds[s.from],
    b = worlds[s.id],
    k = s.mix,
    lerp = (x: number, y: number) => x + (y - x) * k;
  const ramp =
    s.event < 0
      ? 0
      : Math.max(0, Math.min(1, g.time - s.start, s.end - g.time));
  const climateWind = (w: number) =>
    w === 4 ? 7 * Math.sin(g.time * 1.5) : w === 2 ? 5 : 0;
  const weatherMix = Math.max(0, Math.min(1, (g.time - s.climateAt) / 2));
  const wind =
    c.wind +
    s.forceWind +
    lerp(a.wind, b.wind) +
    lerp(a.pull, b.pull) * Math.sin((g.b.x * Math.PI) / 180) +
    climateWind(s.weatherWas) * (1 - weatherMix) +
    climateWind(s.weather) * weatherMix +
    (s.event === 0 ? 15 * ramp : 0);
  return {
    ...c,
    wind,
    gravity:
      c.gravity * lerp(a.gravity, b.gravity) -
      lerp(a.lift, b.lift) -
      (s.event === 1 ? 85 * ramp : 0),
    accel: c.accel * lerp(a.accel, b.accel),
    brake: c.brake * lerp(a.brake, b.brake),
    move: c.move * lerp(a.move, b.move),
  };
}
export function spawnEnemy(g: Game, id: number, x: number, y: number) {
  const s = g.sky;
  if (s.enemies.length >= 2) return;
  s.enemies.push({ id, x, y, ox: x, oy: y, age: 0, warn: 1.35 });
  message(g, "！ " + foes[id] + " 接近", 1.2);
}
export function gateRow(g: Game, p: Platform) {
  const st = g.stage;
  st.ps = st.ps.filter((q) => q.route || Math.abs(q.base - p.y) > 30);
  gates.forEach((v, i) => {
    const q = st.add(
      platform(wrap(p.x + 90 * (i + 1)), p.y, 60, "portal", false),
    );
    q.gate = v;
  });
  g.sky.gateCount++;
}
export function beast(g: Game, id: number, x: number, y: number) {
  if (g.stage.ps.some((p) => p.actor !== undefined)) return;
  const p = g.stage.add(platform(x, y, id ? 86 : 120, "normal", false));
  p.actor = id;
  message(g, "✦ " + beasts[id] + " 出現");
  mark(g, beasts[id], 5);
  found(g, "actor/" + id);
}
export function islandRow(
  g: Game,
  p: Platform,
  id: number,
  order = 0,
  x = wrap(p.x + 165),
) {
  const q = g.stage.add(
    platform(
      x,
      p.y,
      id === 2 ? 65 : 105,
      id === 2 ? "note" : id === 1 ? "petal" : "normal",
      false,
    ),
  );
  q.isle = id;
  q.order = order;
  q.tone = order;
  return q;
}
export function trail(
  g: Game,
  p: Platform,
  id: number,
  i: number,
  x = wrap(p.x + 164),
) {
  const q = g.stage.add(platform(x, p.y, 68, paths[id][i], false));
  q.path = id;
  q.order = i;
  q.tone = i;
  if (q.kind === "warp") {
    q.exit = { x: wrap(x + 80), y: p.y + 100 };
    g.stage.add(platform(q.exit.x, q.exit.y, 70, "normal", false));
  }
  if (q.kind === "vanish") q.clock = 0;
  return q;
}
export function decorate(g: Game) {
  if (!g.c.worlds || !g.c.actions || g.fixtures) return;
  const s = g.sky,
    st = g.stage,
    w = worlds[s.id];
  for (const p of st.ps.slice()) {
    if (!p.route || p.placed) continue;
    p.placed = true;
    const n = p.row ?? 0;
    if (!n) continue;
    crest(g, p, n);
    const block = Math.floor(n / 37),
      r = n % 37,
      path = (block + g.a.seed) % 6,
      isle = (block + g.a.seed) % 3;
    const old = st.ps.filter(
      (q) =>
        !q.route &&
        q.base === p.base &&
        q.isle === undefined &&
        q.actor === undefined,
    );
    function clear() {
      st.ps = st.ps.filter((q) => !old.includes(q));
    }
    if (g.c.mode === 5) {
      clear();
      if (n % 3 === 0)
        st.add(platform(wrap(p.x + 155), p.y, 95, "note", false));
      continue;
    }
    if (g.c.mode === 4 && n % 6 < 5) {
      g.stage.stats[p.kind].seen--;
      p.kind = "note";
      p.tone = (n + g.a.seed) % scale.length;
      st.stats.note.seen++;
    }
    if (p.y >= s.portalAt && p.y >= 9200 && s.fixed < 0) {
      clear();
      gateRow(g, p);
      s.portalAt = p.y + 4050;
      continue;
    }
    if (r >= 9 && r < 9 + paths[path].length) {
      clear();
      trail(g, p, path, r - 9);
    } else if (r >= 22 && r < 22 + (isle === 2 ? 3 : 1)) {
      clear();
      islandRow(g, p, isle, r - 22);
    } else if (w.animal.length && n % 13 === 4) {
      clear();
      beast(
        g,
        w.animal[(Math.floor(n / 13) + g.a.seed) % w.animal.length],
        wrap(p.x + 180),
        p.y,
      );
    } else if (s.event === 5 || (n % 4 === 1 && n > 4)) {
      clear();
      const kind =
        s.event === 5
          ? "spring"
          : s.id === 19
            ? worlds[
                (Math.imul(g.a.seed + Math.floor(n / 8), 2654435761) >>> 0) % 19
              ].kinds[0]
            : w.kinds[Math.floor(n / 4) % w.kinds.length];
      const extra = platform(wrap(p.x + 156), p.y, 68, kind, false);
      if (kind === "orbit") st.special(extra, g.c);
      else st.add(extra);
    }
    if (
      n % w.every === 6 &&
      p.y >= 1500 &&
      !st.ps.some((q) => q.base === p.base && q.gate !== undefined)
    ) {
      const x = wrap(p.x + 135);
      if (
        st.ps
          .filter((q) => q.route && Math.abs(q.y - p.y) < 155)
          .every((q) => Math.abs(diff(q.x - x)) > 72)
      )
        spawnEnemy(g, w.enemy, x, p.y + 38);
    }
  }
}
export function startAt(g: Game, id: number, m: number, fixed = true) {
  const st = g.stage,
    s = g.sky,
    base = m * 10;
  g.cam = g.peak = g.b.y = g.launch = base;
  g.b.x = 180;
  g.b.vy = g.c.jump;
  g.a.checkpoint = { ...g.b };
  g.fixtures = false;
  s.fixed = fixed ? id : -1;
  s.log = [];
  s.enemies = [];
  s.portalAt = base > 9200 ? base + 1500 : 9200;
  g.a.groups = [];
  g.a.drops = [];
  st.top = platform(180, base, 106);
  st.ps = [st.top];
  st.rows = Math.floor(base / 125);
  st.count = 1;
  change(g, id, true);
  st.fill(g.c, g.cam);
  decorate(g);
}
import { mark as phase } from "./probe.ts";
export function updateWorld(g: Game) {
  const s = g.sky,
    b = g.b,
    t = g.time;
  const id = nowWorld(g);
  if (id !== s.id) change(g, id);
  if (s.id >= 6 && g.c.mode !== 5) skyTick(g);
  s.mix = Math.min(1, s.mix + dt / s.mixTime);
  if (
    s.fixed < 0 &&
    s.branch < 0 &&
    zone(g.score + 38) !== s.id &&
    g.score >= s.nextHint
  ) {
    message(
      g,
      "まもなく " + worlds[zone(g.score + 38)].name + "　重力・風が変化",
    );
    s.nextHint = g.score + 39;
  }
  if (s.branch >= 0 && g.score >= s.until) s.branch = -1;
  if (t >= s.weatherTime) climate(g);
  const w = worlds[s.id];
  if (t >= s.next && s.forecast < 0 && s.event < 0)
    event(
      g,
      g.c.mode === 4
        ? 6
        : g.c.mode === 3
          ? 2
          : w.events[(s.cycles + g.a.seed) % w.events.length],
    );
  if (s.forecast >= 0 && t >= s.start) {
    s.event = s.forecast;
    s.forecast = -1;
    s.end = t + 9;
    s.next = s.end + 24;
    found(g, "event/" + s.event);
    mark(g, festivals[s.event], 4);
  }
  if (s.event >= 0) {
    if (t >= s.end) s.event = -1;
    else {
      if (s.end - t <= 2 && s.end - t > 2 - dt)
        message(g, festivals[s.event] + " まもなく終了");
      if (s.event === 2 && g.a.tick % 40 === 0)
        g.a.groups.push({
          type: 0,
          id: -g.a.tick,
          coins: [{ x: wrap(g.a.tick * 13), y: g.cam + 565 }],
        });
      if (s.event === 2)
        for (const q of g.a.groups)
          if (q.id < 0) for (const p of q.coins) p.y -= 95 * dt;
      if (s.event === 6 && g.a.tick % 40 === 0)
        playEvent(g, scale[Math.floor(g.a.tick / 40) % 6], 0.28);
    }
  }
  const e = g.a.effects;
  phase("enemies");
  for (const enemy of s.enemies) {
    if (!e.stop) enemy.age += dt;
    const i = enemy.id,
      u = enemy.age;
    enemy.x = wrap(
      enemy.ox +
        [22 * Math.sin(u * 3), 34 * Math.sin(u * 1.4), 14 * Math.cos(u)][i],
    );
    enemy.y =
      enemy.oy +
      [12 * Math.sin(u * 5), 9 * Math.cos(u * 3), 26 * Math.sin(u * 1.3)][i];
    if (
      g.a.fusion === 1 &&
      Math.hypot(diff(enemy.x - b.x), enemy.y - b.y - 20) < 150
    ) {
      enemy.oy = -1e8;
      continue;
    }
    if (u < enemy.warn) continue;
    if (!enemy.seen) {
      enemy.seen = true;
      found(g, "enemy/" + i);
    }
    const d = Math.hypot(diff(enemy.x - b.x), enemy.y - b.y - 20);

    if (d < 23 && !e.ghost && t - s.hurt >= 1.6) {
      if (e.shield) {
        delete e.shield;
        message(g, "シールド防御");
      } else {
        b.vy = -320;
        message(g, "接触！ 落下");
        playEvent(g, 147, 0.35);
      }
      s.hurt = t;
      enemy.oy = -1e8;
    }
  }
  s.enemies = s.enemies.filter((v) => v.oy > g.cam - 130);
}
export function touch(g: Game, p: Platform) {
  const s = g.sky;
  if (s.id >= 6 && g.c.mode !== 5 && p.uses === 1) skyLand(g, p);
  if (p.kind !== "normal") found(g, "platform/" + p.kind);
  if (p.gate !== undefined && !s.history.some((v) => v.at === p.base)) {
    s.fixed = -1;
    s.branch = p.gate;
    s.until = g.score + 325;
    s.history.push({ at: p.base, id: p.gate });
    if (s.history.length > 12) s.history.shift();
    change(g, p.gate);
    message(g, "◇ " + worlds[p.gate].name + " へ　風と重力が変化");
  }
  if (p.actor === 0 && p.uses === 1) {
    s.ride = 1.5;
    s.carrier = p.base;
    s.offset = diff(g.b.x - p.x);
    g.b.vy = 0;
    message(g, "天空クジラに乗った！");
  }
  if (p.actor === 1) {
    g.b.vy = g.c.jump * 1.36;
    message(g, "クラゲの泡で浮上");
  }
  if (p.isle !== undefined && p.uses === 1) {
    const id = p.isle;
    if (id !== 2 || p.order === 0) s.progress = 0;
    if (id !== 2 || p.order === s.progress) {
      s.progress++;
      if (id !== 2 || s.progress === 3) {
        found(g, "island/" + id);
        award(g, id === 0 ? 300 : 180);
        mark(g, islands[id], 5);
        message(g, islands[id] + " 発見！");
        s.progress = 0;
        s.lastIsland = id;
      }
    }
  }
}
export function carry(g: Game, input: number) {
  const s = g.sky,
    p = g.stage.ps.find((o) => o.actor === 0 && o.base === s.carrier);
  if (!p) {
    s.ride = 0;
    g.b.vy = g.c.jump;
    return;
  }
  if (!g.a.effects.stop) p.y += dt * 110;
  s.offset += input * dt * 120;
  g.b.x = wrap(p.x + s.offset);
  g.b.y = p.y;
  s.ride -= dt;
  if (s.ride <= 0 || Math.abs(s.offset) > p.w / 2 + 11) {
    s.ride = 0;
    g.b.vy = g.c.jump;
    g.stage.add(platform(g.b.x, g.b.y + apex(g.c) * 0.6, 94, "normal", false));
  }
}
