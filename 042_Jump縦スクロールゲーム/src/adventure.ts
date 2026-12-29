import type { Game } from "./stage.ts";
import type { Town } from "./fox.ts";
import { diff, type Kind, type Platform } from "./physics.ts";
import { award, mark, playEvent } from "./action.ts";

export const quests = [
  ["茜の風車", "夕陽の足場を3つ灯す。光の道が次の島を示す。"],
  ["月読の石板", "碑文の左半分は月、右半分は太陽。月→日→月の順に刻む。"],
  ["虹の万華鏡", "赤→黄→青の順で着地。違う色は飛び越すか次の周期を待つ。"],
  ["雷鳥の羽", "予告の帯から逃げるか、避雷針で吸収。3回成功で達成。"],
  ["巨神の心臓", "電磁足場を踏んで5回反撃。照準の中にいると敵が1回復。"],
  ["雲の王冠", "跳ね橋を4回開く。開いた先の広い足場に移ろう。"],
  ["雲の切符", "風に乗り主経路の島に8回着地"],
  ["光の織布", "光の橋を利用して主経路に9回着地"],
  ["蒼い雫", "浮遊しながら主経路に7回着地"],
  ["星港の鍵", "回転装置を横切り主経路に10回着地"],
  ["環のかけら", "引力を読み主経路に9回着地"],
  ["事象の砂", "引力の中で主経路に10回着地"],
  ["星図の針", "光の橋を巡り主経路に11回着地"],
  ["無限の環", "変化する空で主経路に16回着地"],
];
export const goals = [3, 3, 3, 3, 5, 4, 8, 9, 7, 10, 9, 10, 11, 16];
export const crestKinds: Kind[] = [
  "ember",
  "rune",
  "prism",
  "rod",
  "coil",
  "drawbridge",
];
export function skyQuest() {
  return {
    progress: 0,
    won: 0,
    restored: 0,
    next: 0,
    x: 0,
    shield: false,
    flash: -1,
    shot: -1,
    lit: -1,
  };
}
export function enterSky(g: Game, id: number) {
  const q = g.sky.quest;
  Object.assign(q, skyQuest(), {
    won: q.won,
    restored: q.restored,
    next: g.time + (id === 10 ? 4 : 3),
  });
}
export function crest(g: Game, p: Platform, n: number) {
  const i = g.sky.id - 6;
  if (i < 0 || i >= 6 || p.kind !== "normal" || n % (i === 2 ? 2 : 3) !== 0)
    return;
  g.stage.stats.normal.seen--;
  p.kind = crestKinds[i];
  g.stage.stats[p.kind].seen++;
  p.crest = Math.floor(n / 2) % 3;
}
function note(g: Game, text: string) {
  g.sky.notice = text;
  g.sky.noticeUntil = g.time + 1.45;
}
function advance(g: Game) {
  const q = g.sky.quest,
    i = g.sky.id - 6,
    mask = 1 << i;
  if (q.won & mask) return;
  q.progress++;
  playEvent(g, 392 + q.progress * 66, 0.16);
  if (q.progress >= goals[i]) {
    q.won |= mask;
    award(g, 750);
    mark(g, quests[i][0], 5);
    note(g, (i === 4 ? "巨神撃破！ " : "秘宝発見！ ") + quests[i][0]);
  } else
    note(
      g,
      (i === 4 ? "装甲破壊" : "達成") + "　" + q.progress + " / " + goals[i],
    );
}
function extend(g: Game, p: Platform) {
  const next = g.stage.ps.find((a) => a.route && a.y > p.y + 10);
  if (next) {
    next.w = Math.max(next.w, 134);
    next.wave = g.time;
  }
}
export function skyLand(g: Game, p: Platform) {
  const i = g.sky.id - 6,
    q = g.sky.quest;
  if (i >= 6 && p.route) advance(g);
  if (p.kind === "bridge") {
    extend(g, p);
    return;
  }
  if (p.kind !== crestKinds[i]) return;
  if (i === 0) q.lit = g.time + 2.3;
  if (i === 3) {
    q.shield = true;
    note(g, "避雷針　次の雷を吸収");
    return;
  }
  if (i === 5) extend(g, p);
  if (q.won & (1 << i)) return;
  if (i === 1) {
    const moon = g.b.contact < 0;
    if (moon !== (q.progress !== 1)) {
      q.progress = moon ? 1 : 0;
      note(g, moon ? "月を刻んだ　次は日" : "石碑がリセットされた");
      return;
    }
    extend(g, p);
  }
  if (i === 2 && q.progress !== (p.crest ?? 0)) {
    note(g, "次は " + ["赤", "黄", "青"][q.progress]);
    return;
  }
  if (i === 4) q.shot = g.time + 0.34;
  advance(g);
}
export function skyTick(g: Game) {
  const q = g.sky.quest,
    boss = g.sky.id === 10;
  if ((!boss && g.sky.id !== 9) || q.won & (1 << (g.sky.id - 6))) return;
  const left = q.next - g.time;
  if (q.flash > g.time) return;
  if (left > 1.4) {
    q.x = g.b.x;
    return;
  }
  if (left > 0) return;
  q.flash = g.time + 0.23;
  const hit = Math.abs(diff(g.b.x - q.x)) < 36;
  if (boss) {
    if (hit) {
      q.progress = Math.max(0, q.progress - 1);
      note(g, "照射！ 巨神が自己修復");
    } else note(g, "回避成功！ ⊕で反撃");
  } else {
    if (hit && !q.shield) {
      q.progress = Math.max(0, q.progress - 1);
      note(g, "落雷！ 達成数 −1");
    } else advance(g);
    q.shield = false;
  }
  q.next = g.time + (boss ? 4.2 - q.progress * 0.36 : 3.3);
}
export function bringHome(v: Town, g: Game) {
  const changes: string[] = [];
  quests.forEach(([name], i) => {
    const bit = 1 << i;
    if (g.sky.quest.won & bit && !(v.relics & bit)) {
      v.relics |= bit;
      changes.push("秘宝「" + name + "」を寄贈");
      if (v.surveyed & bit) changes.push("世界を復元！");
    }
  });
  return changes;
}
export function objective(g: Game) {
  const i = g.sky.id - 6,
    q = g.sky.quest,
    bit = 1 << i;
  if (q.won & bit) return "◆ " + quests[i][0] + " 獲得";
  const n = q.progress;
  if (i >= 6) return "主経路の島に着地　" + n + " / " + goals[i];
  return (
    [
      "☀ を灯す",
      "月 日 月　次は" + (n === 1 ? "右・日" : "左・月"),
      "次は " + ["赤", "黄", "青"][n],
      q.shield ? "ϟ 吸収準備" : "雷を回避",
      "巨神 HP " + (5 - n) + "　⊕で攻撃",
      "♜ 跳ね橋",
    ][i] + (i === 4 ? "" : "　" + n + "/" + goals[i])
  );
}
