import { blankLife } from "./chronicle.ts";
import type { SoundEvent } from "./action.ts";
import type { Game } from "./stage.ts";
import { diff, wrap } from "./physics.ts";
export const foxes = [
  ["traveler", "旅人", "冒険好き", "散歩", "標準性能", "なし", "最初から"],
  [
    "leaf",
    "森",
    "のんびり",
    "水やり",
    "ツタ・成長で初速+3%",
    "乾燥",
    "草原・巨大樹で救出",
  ],
  [
    "bloom",
    "花",
    "芸術家",
    "花の観察",
    "上昇気流で初速+3%",
    "雪",
    "花園で救出",
  ],
  ["cloud", "雲", "活発", "遊び", "落下中の重力−3%", "嵐", "雲で救出"],
  [
    "snow",
    "雪",
    "恥ずかしがり屋",
    "会話",
    "氷上の制動+12%",
    "熱気",
    "氷晶で救出",
  ],
  [
    "reef",
    "海",
    "好奇心旺盛",
    "水族館",
    "泡で初速+3%",
    "乾燥",
    "天空の海で救出",
  ],
  [
    "bard",
    "音楽家",
    "芸術家",
    "楽器演奏",
    "音符で+5点",
    "強風",
    "音楽の島を攻略",
  ],
  [
    "nova",
    "星",
    "好奇心旺盛",
    "施設訪問",
    "星の足場で+5点",
    "曇り",
    "星座を完成",
  ],
] as const;
export const names = foxes.map((f) => f[1] + "キツネ");
export const equipment = [
  ["帽子", "若葉帽", "赤ベレー", "航海帽", "魔法帽"],
  ["マフラー", "夕焼け", "若草", "氷河", "夜空"],
  ["メガネ", "丸めがね", "サングラス", "水中ゴーグル"],
  ["リュック", "革かばん", "花かご", "星の鞄"],
  ["翼", "白い羽", "蝶の羽", "竜の翼"],
  ["王冠", "銀冠", "金冠", "宝石冠"],
  ["軌跡", "流星", "花びら", "泡", "虹"],
  ["着地", "光の輪", "雪片", "若葉"],
  ["効果音", "鈴", "木の実", "水滴"],
];
export const outfit = () => equipment.map(() => 0);
export const adventurer = () => ({
  id: 0,
  personal: false,
  gear: outfit(),
  known: [] as number[],
  saved: [] as number[],
  next: 60,
  lost: null as null | { id: number; x: number; y: number },
  at: -10,
  fish: -1,
  fishAt: -10,
  observed: [] as number[],
});
export function equip(g: Game, v: Town) {
  Object.assign(g.fox, {
    id: v.id,
    personal: v.personal,
    gear: v.gear.slice(),
    known: v.rescued.slice(),
  });
}
// The balloon is a sensor, never a solid surface. Keep the generator and RNG untouched.
export function encounter(g: Game) {
  const f = g.fox,
    b = g.b;
  if (g.sky.id === 5 && g.time - f.fishAt > 5) {
    const seq = [0, 1, 2, 3, 4, 7];
    f.fish = seq[(g.a.seed + Math.floor(g.score / 80)) % 6];
    f.fishAt = g.time;
    if (!f.observed.includes(f.fish)) f.observed.push(f.fish);
  }
  if (f.lost && (f.lost.y < g.cam - 80 || g.score > f.lost.y / 10 + 42))
    f.lost = null;
  if (!f.lost && g.score >= f.next) {
    const id = [1, 1, 2, 3, 4, 5, 2, 1, 3, 4, 5, 2][g.sky.id] ?? 1;
    const p = g.stage.ps.find((p) => p.route && p.y > g.peak + 155);
    if (p) {
      f.next = g.score + 125;
      if (!f.known.includes(id) && !f.saved.includes(id))
        f.lost = { id, x: wrap(p.x + (g.a.seed % 2 ? 68 : -68)), y: p.y + 20 };
    }
  }
  const l = f.lost;
  if (l && Math.hypot(diff(l.x - b.x), l.y - b.y) < 30) {
    f.saved.push(l.id);
    f.lost = null;
    f.at = g.time;
    g.say("♥ " + names[l.id] + " を救出！");
  }
}
export const tiers = ["始まりの浮島", "小さな集落", "天空の村", "天空都市"];
export const buildings = [
  "キツネの家",
  "村役場",
  "天空博物館",
  "天空庭園",
  "天空水族館",
  "音楽堂",
  "天文台",
  "洋服店",
  "郵便局",
  "記念広場",
];
export const rewards: Record<string, string> = {
  "world/1": "シンボルツリー",
  "world/2": "花壇",
  "world/4": "氷の彫刻",
  "world/5": "天空水族館",
  "actor/0": "クジラ飛行船",
  "actor/1": "クラゲ街灯",
  "island/2": "音楽堂",
  "island/0": "宝石飾り",
  "title/relay": "双子の彗星",
};
export type Route = {
  seed: number;
  at: string;
  version: string;
  height?: number;
  hero?: number;
  personal?: boolean;
  steps: {
    world: string;
    h: number;
    key: string;
    date: string;
    gate: boolean;
    finds?: string[];
  }[];
};
export type Letter = { id: string; text: string; read: boolean; fav: boolean };
export function fresh() {
  return {
    version: 5,
    infinity: "",
    relics: 0,
    surveyed: 0,
    life: blankLife(),
    seen: {} as Record<string, string>,
    rescued: [] as number[],
    joined: foxes.map((_, i) => (i ? "" : new Date().toISOString())),
    coins: 0,
    best: 0,
    runs: 0,
    id: 0,
    personal: false,
    gear: outfit(),
    sets: [] as number[][],
    clock: 0,
    stats: foxes.map(() => ({ runs: 0, best: [0, 0], coins: 0 })),
    mail: [] as Letter[],
    routes: [] as Route[],
    plants: Array<number>(11).fill(0),
    pollen: Array<number>(3).fill(-1),
    tank: Array<string>(8).fill(""),
    songs: [] as SoundEvent[][],
    growth: [] as string[],
    photos: [] as string[],
    dna: [] as number[],
    minutes: 0,
    friend: foxes.map(() => foxes.map(() => 0)),
  };
}
export type Town = ReturnType<typeof fresh>;
export function points(v: Town) {
  return (
    Object.keys(v.seen).filter((k) =>
      /^(world|actor|star|island|tech|fusion)\//.test(k),
    ).length *
      3 +
    v.rescued.length * 4 +
    Math.min(12, v.runs) +
    Math.min(15, Math.floor(v.best / 100)) +
    Math.min(12, Math.floor(v.coins / 20))
  );
}
export const rank = (v: Town) =>
  [0, 5, 20, 45].filter((p) => points(v) >= p).length;
export function openLots(v: Town) {
  const n = rank(v),
    s = v.seen;
  return [
    true,
    n >= 2,
    n >= 2,
    !!s["world/2"],
    !!s["world/5"],
    !!s["island/2"],
    !!v.joined[7],
    n >= 2,
    n >= 2,
    v.best > 0,
  ];
}
export function requirement(i: number, j: number) {
  const tasks = [
    "最初から",
    "コイン10枚",
    "巨大樹",
    "空中花園",
    "氷晶",
    "天空の海",
    "星座",
    "必殺技",
    "コイン50枚",
    "救出",
  ];
  return tasks[!j || (j === 1 && i < 4) ? 0 : 1 + ((i * 3 + j - 1) % 9)];
}
export function available(v: Town, i: number, j: number) {
  const r = requirement(i, j);
  return !!(
    {
      最初から: true,
      コイン10枚: v.coins >= 10,
      コイン50枚: v.coins >= 50,
      巨大樹: v.seen["world/1"],
      空中花園: v.seen["world/2"],
      氷晶: v.seen["world/4"],
      天空の海: v.seen["world/5"],
      星座: v.joined[7],
      必殺技: Object.keys(v.seen).some((k) => k.startsWith("tech/")),
      救出: v.rescued.length,
    } as Record<string, unknown>
  )[r];
}
export function inherit(
  v: Town,
  entries: Record<string, string>,
  rescued: number[] = [],
  now = new Date().toISOString(),
) {
  const changes: string[] = [];
  function join(i: number, date: string) {
    if (!v.joined[i]) {
      v.joined[i] = date;
      changes.push(names[i] + " 移住");
    }
  }
  for (const [k, d] of Object.entries(entries)) {
    if (v.seen[k] || !/^(world|actor|island|tech|fusion|star|title)\//.test(k))
      continue;
    v.seen[k] = d || now;
    if (rewards[k]) changes.push(rewards[k]);
    if (k.startsWith("star/")) {
      join(7, d || now);
      changes.push("星座登録");
    }
    if (k === "island/2") join(6, d || now);
    if (k.startsWith("tech/")) changes.push("技のトロフィー");
  }
  for (const id of rescued)
    if (!v.rescued.includes(id)) {
      v.rescued.push(id);
      join(id, now);
    }
  return changes;
}
export function complete(
  v: Town,
  g: Game,
  entries: Record<string, string> = Object.fromEntries(
    g.sky.log.map((e) => [e.key, ""]),
  ),
) {
  const prev = rank(v),
    lots = openLots(v),
    st = v.stats[g.fox.id],
    mode = Number(g.fox.personal);
  const changes = inherit(v, entries, g.fox.saved);
  v.runs++;
  v.coins += g.a.coins;
  st.runs++;
  st.coins += g.a.coins;
  st.best[mode] = Math.max(st.best[mode], g.score);
  if (g.score > v.best) {
    v.best = g.score;
    changes.push("記念碑 " + v.best + "m");
  }
  if (rank(v) > prev)
    changes.unshift("Lv." + rank(v) + " " + tiers[rank(v) - 1]);
  openLots(v).forEach((ok, i) => {
    if (ok && !lots[i] && !changes.includes(buildings[i]))
      changes.push(buildings[i]);
  });
  return changes;
}
