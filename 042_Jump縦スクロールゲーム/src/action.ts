import { worlds, found } from "./world.ts";
import type { Game } from "./stage.ts";
import { advance, body, dt, diff, wrap, clamp, flight } from "./physics.ts";
import type { Platform, Config } from "./physics.ts";
import { scale } from "./catalog.ts";
export const grades = ["PERFECT", "GREAT", "GOOD", "EDGE SAVE", "MISS"];
export const fevers = [
  "RAINBOW",
  "PERFECT",
  "ROCKET",
  "MUSIC",
  "MIRACLE",
  "GOLD",
  "GALAXY",
];
export const colors = [
  "#ff93dc",
  "#a8ffec",
  "#ff8468",
  "#ffda5c",
  "#72dfff",
  "#ffe068",
  "#d7baff",
];
export const routes = [
  "直線",
  "放物線",
  "円弧",
  "波形",
  "ジグザグ",
  "螺旋",
  "特殊島リンク",
];
export const techs = [
  "AURORA SLING",
  "METEOR REBOUND",
  "PHANTOM JUMP",
  "SKY SYMPHONY",
  "INFINITE BLOOM",
  "LAST SECOND",
];
export const hints = [
  "氷の勢いで発射台の中心へ",
  "急降下を大きな上昇へ",
  "消えて隠れて瞬間移動",
  "異なる音符を5枚",
  "育って分かれて増える",
  "下端でぎりぎり着地",
];
export const items = {
  jet: ["ジェットパック", "⇧", 1.2, 60],
  magnet: ["マグネット", "U", 8, 0],
  chute: ["パラシュート", "☂", 5, 10],
  shield: ["シールド", "盾", 8, -1],
  wing: ["ウイング", "W", 7, 20],
  stop: ["タイムストップ", "Ⅱ", 5, 50],
  rainbow: ["レインボーブースト", "虹", 2, 40],
  ghost: ["ゴースト", "幽", 7, -1],
  bubble: ["バブル", "○", 2, 80],
  thunder: ["サンダー", "ϟ", 3, -1],
  double: ["ダブルスコア", "×2", 9, 30],
  rewind: ["リワインド", "↶", 25, 100],
} as const;
export type Item = keyof typeof items;
export const keys = Object.keys(items) as Item[];
export const pairs: [Item, Item, string][] = [
  ["jet", "magnet", "コメットロケット"],
  ["bubble", "thunder", "雷雲バブル"],
  ["wing", "rainbow", "レインボーウイング"],
  ["chute", "magnet", "トレジャーパラソル"],
  ["stop", "double", "ゴールデンタイム"],
];
export type SoundEvent = { at: number; hz: number; d: number };
type Point = { x: number; y: number };
export function action(seed: number) {
  return {
    seed: seed >>> 0,
    grade: -1,
    counts: [0, 0, 0, 0, 0],
    streak: 0,
    perfect: 0,
    accuracy: 0,
    interval: 0,
    peakSpeed: 0,
    charge: 0,
    fever: -1,
    finish: 0,
    cool: 0,
    revive: false,
    activations: 0,
    recent: [] as { at: number; id: number }[],
    coins: 0,
    link: 0,
    maxLink: 0,
    linkGroup: -1,
    complete: 0,
    coinAt: -5,
    coinPoint: { x: 0, y: 0 },
    groups: [] as { id: number; type: number; coins: Point[] }[],
    drops: [] as (Point & { id: Item })[],
    effects: {} as Partial<Record<Item, number>>,
    used: {} as Partial<Record<Item, number>>,
    uses: [] as { at: number; name: string }[],
    hazards: [] as Point[],
    fusion: -1,
    fusions: [0, 0, 0, 0, 0],
    techniques: [0, 0, 0, 0, 0, 0],
    series: [] as string[],
    iceSign: 0,
    meteor: false,
    music: [] as SoundEvent[],
    echoes: {} as Record<string, SoundEvent[]>,
    audioIndex: 0,
    events: [] as { name: string; time: number; weight: number; id: number }[],
    serial: 0,
    best: 0,
    assisted: false,
    checkpoint: body(),
    rewindPath: [] as ReturnType<typeof body>[],
    fast: false,
    undo: 0,
    glow: "",
    glowAt: -5,
    trail: [] as Point[],
    tick: 0,
  };
}
export function grade(distance: number, w: number, c: Config) {
  const v = (Math.abs(distance) / (w / 2 + 11)) * 100;
  return v > 100
    ? 4
    : v >= c.edge
      ? 3
      : v <= c.perfect
        ? 0
        : v <= c.great
          ? 1
          : 2;
}
export function route(c: Config, p: Point, q: Point, type: number) {
  const t = flight(c, q.y - p.y),
    steps = Math.floor((Number.isFinite(t) ? t : 1) / dt);
  const sim = { ...body(), x: p.x, y: p.y, vy: c.jump },
    coins: Point[] = [],
    controls: number[] = [];
  const dx = diff(q.x - p.x);
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    const dest = [
      0,
      dx * u,
      Math.sin(Math.PI * u) * 70,
      42 * Math.sin(u * 9),
      60 * (1 - 4 * Math.abs(u - 0.5)),
      Math.cos(12 * u) * (15 + 50 * u),
      dx * u,
    ][type];
    const input = clamp((diff(p.x + dest - sim.x) * 12 - sim.vx) / 50);
    controls.push(input);
    advance(sim, [], input, c);
    if (
      coins.length < 5 &&
      i ===
        Math.round(
          steps *
            (type === 0
              ? 0.06 + 0.085 * coins.length
              : 0.1 + 0.19 * coins.length),
        )
    )
      coins.push({ x: sim.x, y: sim.y + 20 });
  }
  return { coins, controls };
}
export function populate(g: Game) {
  const a = g.a,
    ps = g.stage.ps;
  for (const p of ps) {
    if (!p.route || p.decorated) continue;
    const q = ps.find((o) => o.route && o.y > p.y);
    if (!q) continue;
    p.decorated = true;
    const n = p.row ?? 0;
    if (g.c.mode === 3 || n % 2 === 0) {
      let type = (Math.floor(n / 2) + a.seed) % 7;
      const from = ps.find(
        (o) => !o.route && o.kind !== "normal" && o.base === p.base,
      );
      const special = ps.find(
        (o) => !o.route && o.kind !== "normal" && o.base === q.base,
      );
      if (type === 6 && (!special || !from)) type = 1;
      a.groups.push({
        id: n,
        type,
        coins: route(
          g.c,
          type === 6 ? from! : p,
          type === 6 ? special! : q,
          type,
        ).coins,
      });
    }
    if (
      g.c.mode === 2
        ? n % 2 === 0
        : n % (g.live ? worlds[g.sky.id].item : 4) === 2
    ) {
      const pool = keys.filter((k) =>
        items[k][3] < 0 ? g.live && p.y >= 1500 : items[k][3] * 10 <= p.y,
      );
      const id =
        pool[((Math.imul(n + 1, 2654435761) ^ a.seed) >>> 0) % pool.length];
      a.drops.push({ id, x: p.x, y: p.y + 58 });
    }
  }
}
export function playEvent(g: Game, hz: number, d = 0.2) {
  const a = g.a;
  a.music.push({ at: g.time, hz, d });
  if (a.music.length > 96) a.music.shift();
  a.audioIndex++;
}
export function mark(g: Game, name: string, weight = 1) {
  const a = g.a;
  a.events.push({ name, weight, time: g.time, id: ++a.serial });
  if (a.events.length > 20) a.events.shift();
  if (weight >= 3) {
    a.glow = name;
    a.glowAt = g.time;
  }
}
export function assist(g: Game, name: string) {
  const a = g.a;
  a.assisted = true;
  a.uses.push({ name, at: g.time });
  if (a.uses.length > 48) a.uses.shift();
}
export function ignite(g: Game, id: number) {
  const a = g.a;
  if (a.fever >= 0 || g.time < a.cool) return;
  a.fever = id;
  a.charge = 0;
  a.finish = g.time + g.c.duration;
  a.revive = id === 4;
  a.activations++;
  a.recent = [];
  assist(g, fevers[id]);
  mark(g, fevers[id] + " FEVER", 4);
  playEvent(g, 1046, 0.55);
}
export function earn(g: Game, id: number, value: number) {
  const a = g.a;
  if (a.fever >= 0 || g.time < a.cool) return;
  a.recent = a.recent.filter((e) => g.time - e.at <= 10);
  if (id) a.recent.push({ id, at: g.time });
  a.charge += value;
  if (a.charge < g.c.threshold) return;
  const score = [0.99, 0, 0, 0, 0, 0, 0];
  for (const e of a.recent)
    score[e.id] += [0, 0.34, 0.38, 0.74, 2, 0.09, 1.7][e.id];
  ignite(g, score.indexOf(Math.max(...score)));
}
export function award(g: Game, n: number) {
  const a = g.a;
  g.bonus += Math.round(
    n *
      (a.effects.double ? 2 : 1) *
      (a.fusion === 4 ? 1.5 : 1) *
      (a.fever === 1 ? g.c.power : 1),
  );
}
export function take(g: Game, id: Item, uid = -1) {
  const a = g.a,
    e = a.effects;
  if (
    e[id] ||
    (["jet", "bubble", "chute"].includes(id) && (e.jet || e.bubble || e.chute))
  )
    return false;
  if (id === "rewind") a.rewindPath = [];
  e[id] = g.time + items[id][2];
  a.used[id] = (a.used[id] || 0) + 1;
  assist(g, id);
  mark(g, items[id][0], 3);
  playEvent(g, 330 + keys.indexOf(id) * 48, 0.35);
  if (id === "rainbow" && !g.rocketLeft)
    g.b.vy = Math.max(g.b.vy, g.c.jump * 1.5);
  if (id === "magnet") {
    g.sky.relay = 0;
    g.sky.jetID = -1;
  }
  if (id === "thunder")
    g.sky.enemies = g.sky.enemies.filter(
      (q) => Math.hypot(diff(q.x - g.b.x), q.y - g.b.y) > 240,
    );
  if (id === "thunder")
    a.hazards = a.hazards.filter(
      (p) => Math.hypot(diff(p.x - g.b.x), p.y - g.b.y) > 240,
    );
  if (a.fusion < 0) {
    const i = pairs.findIndex(([x, y]) => e[x] && e[y]);
    if (i >= 0) {
      a.fusion = i;
      a.fusions[i]++;
      found(g, "fusion/" + i);
      mark(g, pairs[i][2], 6);
      if (i === 0 && id === "jet" && uid >= 0 && uid !== g.sky.jetID) {
        g.sky.jetID = uid;
        if (++g.sky.relay === 2) {
          g.sky.relayDone++;
          found(g, "title/relay");
          mark(g, "彗星リレー", 10);
        }
      }
      playEvent(g, 1318, 0.5);
    }
  }
  return true;
}
function unlockTech(g: Game, i: number) {
  g.a.techniques[i]++;
  found(g, "tech/" + i);
  mark(g, techs[i], 8);
  playEvent(g, 784 + 110 * i, 0.72);
  earn(g, 0, 20);
}
export function landing(g: Game, p: Platform, danger: boolean, prior: number) {
  const a = g.a,
    b = g.b,
    k = p.kind,
    first = p.uses === 1;
  a.interval = prior < 0 ? g.time : g.time - prior;
  const r = (a.grade = grade(b.contact, p.w, g.c));
  a.counts[r]++;
  a.accuracy += 1 - Math.abs(b.contact) / (p.w / 2 + 11);
  a.streak = r === 0 ? a.streak + 1 : 0;
  a.perfect = Math.max(a.perfect, a.streak);
  playEvent(g, scale[[4, 3, 1, 0, 0][r]], 0.16);
  if (g.melody) playEvent(g, g.notes.at(-1)!.hz, 0.65);
  if (a.fever === 3) playEvent(g, scale[g.landings % 6] * 1.5, 0.45);
  if (a.fever === 6 && p.star !== undefined && first) award(g, 65);
  if (r === 3) {
    mark(g, "EDGE SAVE", 2);
    if (danger && first) unlockTech(g, 5);
  }
  if (first) {
    award(g, [40, 18, 5, 30, 0][r]);
    earn(g, r === 0 ? 1 : 0, [12 + Math.min(10, a.streak * 2), 7, 3, 9, 0][r]);
    if (g.combo > 1) earn(g, 2, 6);
    if (k === "note") earn(g, 3, 8);
    if (g.combo >= 5 && g.combo % 5 === 0) mark(g, g.combo + " CHAIN", 4);
    a.series.push(k);
    if (a.series.length > 5) a.series.shift();
    const seq = a.series.slice(-3).join("/");
    if (seq === "vanish/secret/warp") unlockTech(g, 2);
    if (seq === "grow/split/copy") unlockTech(g, 4);
    if (a.series.length === 5 && a.series.every((v) => v === "note"))
      unlockTech(g, 3);
    if (
      a.series.at(-2) === "ice" &&
      k === "rocket" &&
      r === 0 &&
      a.iceSign * b.vx >= 35
    )
      unlockTech(g, 0);
    if (new Set(a.series).size === 5) mark(g, seq, 2);
  } else a.series = [];
  a.iceSign = k === "ice" && Math.abs(b.vx) > 55 ? Math.sign(b.vx) : 0;
  a.meteor = first && k === "rebound" && b.impact > g.c.jump * 1.1;
  if (g.starAt === g.time) {
    found(g, "star/" + (g.group % 5));
    a.echoes[g.group % 5] ??= a.music.slice(-12);
    award(g, a.fever === 6 ? 350 : 100);
    earn(g, 6, 21);
    mark(g, "星座完成", 5);
  }
  if (b.vy > 0 && (a.fever === 0 || a.fever === 2 || a.effects.rainbow)) {
    b.vy = Math.min(
      g.c.jump * 2.15,
      b.vy *
        Math.max(
          a.effects.rainbow ? 1.22 : 1,
          a.fever === 2 ? g.c.power + 0.12 : a.fever === 0 ? g.c.power : 1,
        ),
    );
  }
  if (!g.rocketLeft) a.checkpoint = { ...b };
}
export function collect(g: Game) {
  const a = g.a,
    b = g.b,
    e = a.effects;
  for (const group of a.groups) {
    const coins = group.coins;
    for (let j = coins.length - 1; j >= 0; j--) {
      const p = coins[j],
        d = Math.hypot(diff(p.x - b.x), p.y - b.y - 20);
      if (
        d >
        (a.fusion === 0 || a.fusion === 3
          ? 230
          : e.magnet || a.fever === 5
            ? 135
            : 22)
      )
        continue;
      coins.splice(j, 1);
      a.coins += a.fever === 5 ? 2 : 1;
      a.coinPoint = p;
      a.coinAt = g.time;
      a.link = group.id === a.linkGroup ? a.link + 1 : 1;
      a.linkGroup = group.id;
      a.maxLink = Math.max(a.maxLink, a.link);
      playEvent(
        g,
        scale[Math.min(5, a.link - 1)] * (a.fever === 3 ? 2 : 1),
        0.14,
      );
      award(g, a.fusion === 3 ? 20 : 10);
      earn(g, 5, a.link > 1 ? 3 : 1);
      if (!coins.length && a.link === 5) {
        a.complete++;
        award(g, 80);
        mark(g, "AIR LINK ×5", 2);
      }
    }
  }
  for (let i = a.drops.length - 1; i >= 0; i--) {
    const p = a.drops[i];
    if (Math.hypot(diff(p.x - b.x), p.y - b.y - 20) <= 28 && take(g, p.id, p.y))
      a.drops.splice(i, 1);
  }
}
export function before(g: Game) {
  const a = g.a,
    b = g.b,
    e = a.effects;
  if (a.fever >= 0 && g.time >= a.finish) {
    a.fever = -1;
    a.cool = g.time + 2;
    a.revive = false;
  }
  for (const k of keys) if (e[k] && g.time >= e[k]!) delete e[k];
  if (a.fusion >= 0 && pairs[a.fusion].some((k, i) => i < 2 && !e[k as Item]))
    a.fusion = -1;
  if (a.iceSign && a.iceSign * b.vx < 35) a.iceSign = 0;
  if (!g.rocketLeft) {
    if (e.jet || e.bubble) b.vy = e.jet ? (a.fusion === 0 ? 1050 : 820) : 270;
    else if (e.chute) b.vy = Math.max(-170, b.vy);
  }
  if (a.fusion === 1)
    a.hazards = a.hazards.filter(
      (p) => Math.hypot(diff(p.x - b.x), p.y - b.y) > 150,
    );
  for (const p of a.hazards) {
    if (!e.stop) p.x = wrap(p.x + 40 * dt);
    if (Math.hypot(diff(p.x - b.x), p.y - b.y) < 25 && !e.ghost) {
      if (e.shield) delete e.shield;
      else b.vy = -500;
      p.y = -1e6;
    }
  }
}
import { mark as phase } from "./probe.ts";
export function after(g: Game) {
  const a = g.a,
    b = g.b;
  phase("items");
  collect(g);
  phase("physics");
  if (g.saveAt === g.time) {
    mark(g, "MIRACLE SAVE", 6);
    earn(g, 4, 26);
  }
  if (a.meteor && b.y - g.launch >= 350) {
    unlockTech(g, 1);
    a.meteor = false;
  }
  if (a.best && g.score > a.best) {
    mark(g, "NEW BEST", 5);
    a.best = 0;
  }
  const speed = g.rocketLeft ? 900 : b.vy;
  if (speed > 1020 && !a.fast) mark(g, "急上昇", 2);
  a.fast = speed > 1020;
  a.peakSpeed = Math.max(a.peakSpeed, speed);
  if (
    a.effects.rewind &&
    !g.rocketLeft &&
    a.tick % 12 === 0 &&
    b.y > g.cam + 10
  ) {
    a.rewindPath.push({ ...b });
    if (a.rewindPath.length > 10) a.rewindPath.shift();
  }
  if (++a.tick % 4 === 0) {
    a.trail.push({ x: b.x, y: b.y });
    if (a.trail.length > 12) a.trail.shift();
    a.groups = a.groups.filter((v) => v.coins.some((p) => p.y > g.cam - 120));
    a.drops = a.drops.filter((p) => p.y > g.cam - 120);
    a.hazards = a.hazards.filter((p) => p.y > g.cam - 120);
  }
  if (g.over) {
    if (a.revive) {
      a.revive = false;
      b.vy = g.c.jump * 1.65;
      g.over = false;
      assist(g, "復活");
      mark(g, "MIRACLE 復活", 6);
    } else if (a.effects.rewind) {
      delete a.effects.rewind;
      g.b = {
        ...(a.rewindPath.find((point) => point.y > g.cam + 10) ?? a.checkpoint),
      };
      a.rewindPath = [];
      g.over = false;
      a.undo++;
      assist(g, "復帰");
      mark(g, "REWIND", 6);
    } else {
      mark(g, "MISS", 1);
      a.grade = 4;
      a.streak = 0;
      a.counts[4]++;
      playEvent(g, 196, 0.4);
    }
  }
}
