import {
  worlds,
  foes,
  climates,
  times,
  islands,
  beasts,
  festivals,
  songs,
  event,
  change,
  startAt,
  beast,
  spawnEnemy,
  islandRow,
  gateRow,
  trail,
  paths,
} from "./world.ts";
import { items, techs, pairs, populate } from "./action.ts";
import { book, kinds, stars, type Kind } from "./catalog.ts";
import { rendering, preview } from "./scenery.ts";
import { platform, type Game } from "./stage.ts";
import { listen } from "./sound.ts";
import type { SoundEvent } from "./action.ts";
const $ = (id: string) => document.getElementById(id)!;
function read(k: string) {
  try {
    return JSON.parse(localStorage.getItem("ji4." + k) || "null");
  } catch {
    return null;
  }
}
function put(k: string, x: unknown) {
  try {
    localStorage.setItem("ji4." + k, JSON.stringify(x));
  } catch {}
}
export const options = { bgm: 24, quality: 3, ...read("options") };
rendering.quality = options.quality;
const lists: Record<string, string[]> = {
  world: worlds.map((v) => v.name),
  platform: kinds.slice(1).map((k) => book[k][0]),
  island: islands,
  actor: beasts,
  enemy: foes,
  weather: climates,
  event: festivals,
  star: stars,
  tech: techs,
  fusion: pairs.map((v) => v[2]),
  song: songs,
  title: ["彗星リレー", "無限の旅人"],
};
const groups = [
  "世界",
  "足場",
  "浮島",
  "巨大生物",
  "敵",
  "天候",
  "イベント",
  "星座",
  "必殺技",
  "合体",
  "音楽",
  "称号",
];
const descriptions = [
  "訪れた空",
  "初めて踏んだ特殊島",
  "寄り道して獲得",
  "旅の途中で遭遇",
  "危険区域で目撃",
  "空の変化を観察",
  "期間限定の空の変化",
  "星を順に結んだ",
  "条件を満たして発動",
  "二つの能力が共鳴",
  "世界のテーマ",
  "同じ磁石で二度の発射",
];
const catalog = Object.entries(lists).flatMap(([type, names], j) =>
  names.map((name, i) => {
    const k = kinds[i + 1];
    return {
      id:
        type +
        "/" +
        (type === "platform"
          ? k
          : type === "title"
            ? i
              ? "infinity"
              : "relay"
            : i),
      name,
      group: groups[j],
      desc:
        type === "world"
          ? worlds[i].desc
          : type === "platform"
            ? book[k][4]
            : descriptions[j],
      icon:
        type === "platform"
          ? book[k][1]
          : ["◆", "■", "♣", "♒", "⚡", "☀", "✦", "★", "✧", "♢", "♪", "♛"][j],
    };
  }),
);
type RecordEntry = {
  id: string;
  name: string;
  desc: string;
  image: number;
  at: string;
  height: number;
  count: number;
  seed: number;
  version: string;
  highlight: string;
  notes: SoundEvent[];
};
const collection: Record<string, RecordEntry> = read("museum") || {};
let active: Game | undefined,
  cursor = 0;
export function discoveries() {
  return Object.fromEntries(
    Object.entries(collection).map(([k, d]) => [k, d.at]),
  );
}
export function register(g: Game, log?: (key: string, h: number) => void) {
  if (active !== g) {
    active = g;
    cursor = 0;
  }
  if (cursor === g.sky.serial) return;
  collectEntries(g, cursor, collection, log);
  cursor = g.sky.serial;
  put("museum", collection);
  if (g.sky.history.length)
    put("branches", { seed: g.a.seed, list: g.sky.history });
}
export function collectEntries(
  g: Game,
  cursor: number,
  collection: Record<string, RecordEntry>,
  log?: (key: string, h: number) => void,
) {
  for (const e of g.sky.log)
    if (e.n > cursor) {
      const d = catalog.find((o) => o.id === e.key);
      if (!d) continue;
      log?.(e.key, e.h);
      const m = (collection[e.key] ??= {
        id: d.id,
        name: d.name,
        desc: d.desc,
        image: g.sky.id,
        at: new Date().toISOString(),
        height: e.h,
        count: 0,
        seed: g.a.seed,
        version: "0.7.0",
        highlight:
          e.key === "title/relay" ? d.name : g.a.events.at(-1)?.name || d.name,
        notes: g.a.music.slice(-8),
      });
      m.count++;
    }
}
export function museum(
  root: HTMLElement,
  exit: () => void,
  v: number,
  back = "タイトルへ",
) {
  root.innerHTML =
    '<h2>SKY MUSEUM</h2><button id="back">' +
    back +
    "</button><p>" +
    catalog.filter((d) => collection[d.id]).length +
    " / " +
    catalog.length +
    " 発見</p>" +
    groups
      .map(
        (group, i) =>
          "<details " +
          (!i ? "open" : "") +
          "><summary>" +
          group +
          "</summary>" +
          catalog
            .filter((d) => d.group === group)
            .map((d) => {
              const m = collection[d.id];
              if (!m) return '<span class="unknown">◆ ？</span>';
              return (
                '<section class="entry"><img src="' +
                preview(m.image) +
                '"><b>' +
                d.icon +
                " " +
                d.name +
                " ×" +
                m.count +
                "</b><br>" +
                d.desc +
                "<br>" +
                m.height +
                "m · #" +
                m.seed +
                " · " +
                m.at.slice(0, 10) +
                "<br>" +
                m.highlight +
                (m.notes.length
                  ? '<button data-tuneid="' + m.id + '">♪ 残響</button>'
                  : "") +
                "</section>"
              );
            })
            .join("") +
          "</details>",
      )
      .join("");
  $("back").onclick = exit;
  root
    .querySelectorAll<HTMLButtonElement>("[data-tuneid]")
    .forEach(
      (b) => (b.onclick = () => listen(collection[b.dataset.tuneid!].notes, v)),
    );
}
function sel(id: string, label: string, values: string[], i = 0) {
  return (
    "<label>" +
    label +
    '<select id="' +
    id +
    '">' +
    values
      .map(
        (name, n) =>
          '<option value="' +
          n +
          '" ' +
          (n === i ? "selected" : "") +
          ">" +
          name +
          "</option>",
      )
      .join("") +
    "</select></label>"
  );
}
const value = (id: string) => Number(($(id) as HTMLInputElement).value);
export function quality() {
  return (
    sel(
      "quality",
      "画質",
      ["ECO", "STANDARD", "HIGH", "AUTO"],
      rendering.quality,
    ) +
    '<label>BGM<input id="bgm" type="range" min="0" max="80" value="' +
    options.bgm +
    '"></label>'
  );
}
export let volume = options.bgm;
export function restore() {
  volume = options.bgm;
  rendering.quality = options.quality;
}
export function preferences(lab: boolean) {
  $("quality").onchange = () => {
    rendering.quality = value("quality");
    if (!lab) {
      options.quality = rendering.quality;
      put("options", options);
    }
  };
  $("bgm").oninput = () => {
    volume = value("bgm");
    if (!lab) {
      options.bgm = volume;
      put("options", options);
    }
  };
}
const trials = [
  "通常",
  "世界境界",
  "分岐ゲート",
  ...beasts,
  ...islands,
  ...foes,
  ...festivals,
  ...techs,
];
export function worldPanel() {
  return (
    '<details id="world"><summary>WORLD LAB</summary>' +
    sel("zone", "世界", ["高度に従う", ...worlds.map((w) => w.name)]) +
    '<label>開始高度 m<input id="alt" type="number" min="0" max="999999" value="0"></label>' +
    sel("day", "時間", ["自動", ...times]) +
    sel("weather", "天候", ["自動", ...climates]) +
    '<label>風加算 px/s<input id="wind" type="range" min="-35" max="35" value="0"></label><label>遷移時間 s<input type="range" id="fade" min=".5" max="6" step=".1" value="2.4"></label>' +
    sel("trial", "試験", trials) +
    '<button id="travel">ここから開始</button><button id="transition">選択世界へ遷移</button>' +
    quality() +
    '<pre id="worldStats"></pre></details>'
  );
}
import { zone } from "./world.ts";
export function bindWorld(get: () => Game, start: () => void) {
  preferences(true);
  $("zone").onchange = () => {
    ($("alt") as HTMLInputElement).value = String(
      worlds[value("zone") - 1]?.m || 0,
    );
  };
  $("wind").oninput = () => (get().sky.forceWind = value("wind"));
  $("transition").onclick = () => {
    const g = get(),
      id = value("zone") - 1;
    g.sky.fixed = id;
    g.sky.mixTime = value("fade");
    change(g, id < 0 ? zone(g.score) : id);
  };
  $("travel").onclick = () => {
    start();
    const g = get();
    g.c.actions = 1;
    ($("legacy") as HTMLInputElement).checked = false;
    const s = g.sky,
      i = value("trial"),
      id = value("zone") - 1,
      w = id < 0 ? zone(value("alt")) : id;
    s.forceWind = value("wind");
    s.mixTime = value("fade");
    s.dayLock = value("day") - 1;
    s.weatherLock = value("weather") - 1;
    const m =
      i === 1
        ? Math.max(0, worlds[w || 1].m - 26)
        : Math.max(0, Math.min(999999, value("alt")));
    startAt(g, i === 1 || id < 0 ? zone(m) : w, m, i !== 1 && id >= 0);
    const st = g.stage,
      b = g.b;
    if ((i >= 2 && i <= 10) || i >= 18) {
      st.ps = [st.ps[0]];
      st.top = st.ps[0];
      s.enemies = [];
      const row = (x: number, y: number) => {
        const p = st.add(platform(x, y, 78));
        p.placed = true;
        st.top = p;
        return p;
      };
      if (i === 2) gateRow(g, row(45, b.y + 135));
      if (i === 3 || i === 4) {
        beast(g, i - 3, i === 3 ? 146 : 180, b.y + 110);
        row(45, b.y + 253);
      }
      if (i >= 5 && i <= 7)
        for (let n = 0; n < (i === 7 ? 3 : 1); n++)
          islandRow(g, row(40, b.y + 130 * (n + 1)), i - 5, n, 180);
      if (i >= 8 && i <= 10) spawnEnemy(g, i - 8, 180, b.y + 160);
      if (i >= 18) {
        const id = i - 18;
        let y = b.y;
        paths[id].forEach((kind, n) => {
          y += id === 1 && n ? 235 : 130;
          const q = trail(
            g,
            row(id === 0 ? 180 : 42, y),
            id,
            n,
            id === 0 ? (n ? 310 : 56) : 180,
          );
          if (kind === "vanish") q.clock = 0.1;
        });
        if (id === 1) {
          b.y += 535;
          g.cam += 240;
          b.vy = -750;
          st.ps = st.ps.filter((p) => p.order !== 0);
        }
        if (id === 5) {
          g.cam += 205;
          b.y += 310;
          b.vy = -760;
          st.ps = st.ps.filter((p) => p.order !== 1);
          b.x += 42;
        }
      }
      st.fill(g.c, g.cam);
    }
    if (i >= 11 && i <= 17) event(g, i - 11);
    populate(g);
  };
}
export function worldMeter(g: Game, fps: number) {
  $("worldStats").textContent =
    worlds[g.sky.id].name +
    " " +
    fps.toFixed() +
    " FPS / 重力 " +
    g.sky.gravity.toFixed(2) +
    " 風 " +
    g.sky.wind.toFixed(1) +
    "\n遠 中 近 物体 ms " +
    [...rendering.layers, rendering.objects]
      .map((v) => v.toFixed(2))
      .join(" ") +
    "\nDPR " +
    devicePixelRatio +
    " / 360×680";
}
