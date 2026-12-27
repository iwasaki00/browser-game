import { foxes, openLots, rank, type Town } from "./fox.ts";
import { names } from "./fox.ts";
import { dna, plants, species } from "./ecology.ts";
import { record, festival, publish, changes, state } from "./chronicle.ts";
export const bonds = [
  "一緒に散歩した",
  "おしゃべりした",
  "食事を分けた",
  "花の世話をした",
  "水槽を眺めた",
  "合奏した",
  "追いかけっこをした",
  "冒険の話をした",
  "贈り物を交換した",
];
export const moods = [
  "ごきげん",
  "好奇心いっぱい",
  "ほっと一息",
  "おなかすいた",
];
export const phases = ["早朝", "昼", "夕方", "夜"];
export function period(
  clock: number,
  elapsed: number,
  hour = new Date().getHours(),
) {
  return clock === 0
    ? (1 + Math.floor(elapsed / 50)) % 4
    : clock > 1
      ? clock - 2
      : hour < 5 || hour >= 20
        ? 3
        : hour < 9
          ? 0
          : hour < 17
            ? 1
            : 2;
}
export const sites = [
  [180, 291],
  [86, 376],
  [274, 376],
  [86, 286],
  [274, 286],
  [180, 467],
  [180, 199],
  [86, 463],
  [274, 463],
  [180, 377],
];
export const temper = [
  "活発",
  "のんびり",
  "好奇心旺盛",
  "恥ずかしがり屋",
  "芸術家",
  "冒険好き",
];
export const jobs = [
  "散歩",
  "帰宅",
  "睡眠",
  "食事",
  "水やり",
  "花の観察",
  "水族館",
  "楽器演奏",
  "会話",
  "遊び",
  "施設訪問",
];
export function person(id: number, i: number) {
  return {
    id,
    x: 158 + (i % 4) * 16,
    y: 326 + Math.floor((i % 8) / 4) * 17,
    dx: 180,
    dy: 320,
    dir: 1,
    wait: i * 0.27,
    moving: false,
    action: 0,
    trait: temper.indexOf(foxes[id][2]),
    hobby: jobs.indexOf(foxes[id][3]),
    active: [1, 0, 1, 1, 2, 0, 2, 3][id],
    site: [0, 3, 3, 1, 8, 4, 5, 6][id],
    history: [] as number[],
    cycles: 0,
    travel: 0,
    peer: -1,
    speech: "",
    chat: 0,
    energy: 80,
    mood: id % 4,
    reason: "自由時間",
    lastPeer: -1,
    lastBond: -1,
    fest: -1,
    away: false,
    siteNow: 0,
  };
}
export type Citizen = ReturnType<typeof person>;
export function residents(v: Town, count = 0) {
  const ids = v.joined.flatMap((d, i) => (d ? [i] : []));
  const spots = [
    [144, 336],
    [215, 332],
    [92, 331],
    [281, 332],
    [127, 427],
    [228, 435],
    [179, 511],
    [176, 242],
  ];
  return Array.from({ length: count || ids.length }, (_, i) => {
    const p = person(ids[i % ids.length], i);
    const [x, y] = spots[i % spots.length];
    return { ...p, x, y, dx: x, dy: y };
  });
}
export function simulate(
  v: Town,
  people: Citizen[],
  phase: number,
  delta: number,
  level = rank(v),
  lots = openLots(v),
) {
  const l = v.life;
  l.time += delta;
  l.day = phase;
  festival(v);
  publish(v);
  const radius = [0, 53, 95, 108, 114][level];
  for (const [i, p] of people.entries()) {
    if (p.away) continue;
    if (l.festival >= 0 && p.fest !== l.festival) {
      p.fest = l.festival;
      p.peer = -1;
      p.moving = true;
      p.action = p.action === 9 ? 7 : 9;
      p.reason = "広場のお祭り";
      p.travel = 0;
      const a = (6.28 * i) / people.length;
      p.dx = 180 + Math.cos(a) * 61;
      p.dy = 387 + Math.sin(a) * 42;
    }
    if (l.festival < 0) p.fest = -1;
    p.chat = Math.max(0, p.chat - delta);
    if (p.moving) {
      const x = p.dx - p.x,
        y = p.dy - p.y,
        d = Math.hypot(x, y),
        step = delta * (p.action === 9 ? 53 : p.trait === 1 ? 19 : 29);
      p.travel += delta;
      if (Math.abs(x) > 1) p.dir = Math.sign(x);
      if (d > step) {
        p.x += (x / d) * step;
        p.y += (y / d) * step;
        continue;
      }
      p.x = p.dx;
      p.y = p.dy;
      p.moving = false;
      p.wait = p.action === 2 ? 11 : 3 + ((i + p.cycles) % 4);
      if (p.fest >= 0) {
        p.wait = 3;
        p.chat = 2;
        p.speech = "お祝い！";
      }
      if (p.action === 4 && lots[3]) {
        const k = v.plants.findIndex((n) => n > 0 && n < 5);
        if (k >= 0) {
          record(
            v,
            "水やり",
            [p.id],
            3,
            "water/" + l.serial,
            names[p.id] + "が" + plants[k] + "に水をあげた",
          );
          if (++l.water % 3 === 0) {
            const old = state(v);
            v.plants[k]++;
            changes(v, old, p.id);
          }
        }
      }
      if (p.action === 6 && lots[4]) {
        const ids = v.tank.flatMap((d, j) => (d ? [j] : []));
        if (ids.length) {
          const k = ids[(p.id + p.cycles) % ids.length];
          l.observations[k]++;
          record(
            v,
            "観察",
            [p.id],
            4,
            "watch/" + l.serial,
            names[p.id] + "が" + species[k][1] + "を観察した",
          );
        }
      }
      if (p.action === 7 && lots[5] && l.time >= l.nextConcert) {
        l.nextConcert = l.time + 180;
        record(
          v,
          "演奏会",
          [p.id],
          5,
          "music/" + l.serial,
          names[p.id] + "が演奏会を開いた",
          4,
        );
      }
      if (p.action === 8 && p.peer >= 0) {
        const q = people[p.peer];
        if (!q.away && q.id !== p.id && Math.hypot(p.x - q.x, p.y - q.y) < 51) {
          p.dir = Math.sign(q.x - p.x) || 1;
          q.dir = -p.dir;
          interact(v, p, q, lots);
        }
      }
      continue;
    }
    if (p.fest >= 0) {
      if (!p.chat && i % 2 === 0) {
        const q = people[i + 1];
        if (
          q &&
          !q.moving &&
          !q.away &&
          q.id !== p.id &&
          p.lastPeer !== q.id &&
          Math.hypot(q.x - p.x, q.y - p.y) < 90
        )
          interact(v, p, q, lots);
      }
      continue;
    }
    p.wait -= delta;
    if (p.wait > 0) continue;
    const n = ++p.cycles + i * 7,
      r = (n * 71 + phase * 29 + p.id * 17) % 101;
    p.energy = Math.min(
      100,
      Math.max(0, p.energy + ([1, 2, 3].includes(p.action) ? 32 : -12)),
    );
    p.mood = p.energy < 20 ? 3 : dna(p.id, n) % 4;
    const options = [
      0,
      1,
      3,
      9,
      10,
      [9, 0, 10, 1, 7, 0][p.trait],
      p.hobby,
      p.hobby,
    ];
    if (people.length > 1) options.push(8, 8);
    if (phase === 3 && p.active !== 3) options.push(2, 2, 2, 1, 2, 2);
    if (phase === p.active) options.push(p.hobby, 9);
    if (phase === 0) options.push(4, 4);
    if (phase === 1) options.push(6, 6);
    if (phase === 2) options.push(7, 7);
    if (p.energy < 30) options.push(1, 3, 3, 3);
    options.push([9, 10, 0, 3][p.mood]);
    const possible = options.filter(
      (a) =>
        a !== p.action &&
        a !== p.history.at(-1) &&
        (!(a === 4 || a === 5) || lots[3]) &&
        (a !== 6 || lots[4]) &&
        (a !== 7 || lots[5]) &&
        (a !== 8 || people.length > 1),
    );
    const recent = possible.filter((a) => !p.history.slice(-3).includes(a));
    const valid = recent.length && r < 78 ? recent : possible;
    p.action = valid[dna(n, p.id) % valid.length];
    p.reason =
      p.energy < 30 && [1, 3].includes(p.action)
        ? "休息"
        : p.action === p.hobby
          ? "趣味"
          : p.action === 8
            ? "親しい仲間"
            : p.action === 10
              ? "施設訪問"
              : phases[phase] + "・" + moods[p.mood];
    p.peer = -1;
    let site = [-1, 0, 0, 0, 3, 3, 4, 5, -1, -1, lots[p.site] ? p.site : 0][
      p.action
    ];
    if (p.action === 10 && n % 2) {
      const ids = lots.flatMap((ok, k) => (ok ? [k] : []));
      site = ids[n % ids.length];
    }
    p.siteNow = site;
    const angle = n * 2.4;
    p.dx =
      site < 0
        ? 180 + Math.cos(angle) * radius
        : sites[site][0] + (r % 33) - 16;
    p.dy =
      site < 0
        ? 339 + Math.sin(angle) * radius * 0.71
        : sites[site][1] + 41 + (r % 5);
    if (p.action === 8) {
      p.peer = partner(v, people, p, n);
      const q = people[p.peer];
      p.dx = q.dx + (q.dx > 180 ? -25 : 25);
      p.dy = q.dy;
      if (q.away || q.id === p.id) {
        p.peer = -1;
        p.dx = 180;
        p.dy = 339;
      } else if (!q.moving)
        q.wait = Math.max(
          q.wait,
          Math.min(9, Math.hypot(q.x - p.x, q.y - p.y) / 22 + 2),
        );
    }
    p.history.push(p.action);
    if (p.history.length > 12) p.history.shift();
    p.moving = true;
    p.travel = 0;
  }
}
export function diagnose(count: number, seconds: number, v: Town) {
  const people = residents(v, count),
    lots = openLots(v),
    level = rank(v);
  let stalled = 0,
    unreachable = 0,
    repeats = 0;
  for (let i = 0; i < seconds * 4; i++) {
    simulate(v, people, period(0, i / 4), 0.25, level, lots);
    for (const p of people) {
      if (!Number.isFinite(p.x + p.y) || p.travel > 20) unreachable++;
      if (p.wait > 15) stalled++;
      if (p.history.length > 1 && p.history.at(-1) === p.history.at(-2))
        repeats++;
    }
  }
  return {
    count,
    seconds,
    stalled,
    unreachable,
    repeats,
    extra: people.length - count,
    minCycles: Math.min(...people.map((p) => p.cycles)),
  };
}

function partner(v: Town, people: Citizen[], p: Citizen, n: number) {
  let pick = -1,
    best = -1;
  for (const [i, q] of people.entries()) {
    if (
      q === p ||
      q.away ||
      q.chat > 0 ||
      p.id === q.id ||
      (q.peer >= 0 && q.moving)
    )
      continue;
    const score =
      (1 +
        Math.min(2, v.friend[p.id][q.id] / 18) +
        Number(p.active === q.active) * 0.25) *
      (q.id === p.lastPeer ? 0.18 : 1) *
      (dna(n + i * 173, p.id) / 4294967296);
    if (score > best) {
      best = score;
      pick = i;
    }
  }
  return pick < 0 ? people.indexOf(p) : pick;
}
export const interests = (id: number) => [
  foxes[id][3],
  ["星空", "花の観察", "楽器演奏", "散歩", "星空", "散歩", "星空", "水族館"][
    id
  ],
];
function interact(v: Town, p: Citizen, q: Citizen, lots: boolean[]) {
  const l = v.life;
  const allowed = (
    p.fest >= 0 ? [1, 5, 6, 7, 8] : [0, 1, 2, 3, 4, 5, 6, 7, 8]
  ).filter(
    (j) =>
      j !== p.lastBond &&
      j !== q.lastBond &&
      (j !== 3 || lots[3]) &&
      (j !== 4 || (lots[4] && v.tank.some(Boolean))) &&
      (j !== 5 || lots[5]),
  );
  const j = allowed[dna(p.cycles + q.cycles, l.serial) % allowed.length];
  p.lastPeer = q.id;
  q.lastPeer = p.id;
  p.lastBond = q.lastBond = j;
  p.speech = [
    "歩こう！",
    "いい風だね",
    "どうぞ！",
    "水やりだよ",
    "見て！",
    "♪ ♫",
    "よーい…",
    "空の上でね",
    "あげる！",
  ][j];
  q.speech = [
    "行こう！",
    "うん！",
    "おいしい",
    "まかせて",
    "きれい！",
    "♫ ♪",
    "どん！",
    "それで？",
    "ありがとう",
  ][j];
  p.chat = q.chat = 3.5;
  if (p.fest < 0) {
    const a = [0, 8, 3, 4, 6, 7, 9, 8, 8][j];
    const site = [-1, -1, 0, 3, 4, 5, -1, -1, -1][j];
    for (const [u, sign] of [
      [p, -1],
      [q, 1],
    ] as const) {
      u.action = a;
      u.peer = -1;
      u.travel = 0;
      u.wait = 4;
      u.moving = site >= 0 || a === 0 || a === 9;
      if (u.moving) {
        u.dx =
          (site >= 0 ? sites[site][0] : 180 + Math.sin(l.serial) * 75) +
          sign * 17;
        u.dy = site >= 0 ? sites[site][1] + 42 : 335 + Math.cos(l.serial) * 65;
      }
    }
  }
  for (const [a, b] of [
    [p.id, q.id],
    [q.id, p.id],
  ]) {
    v.friend[a][b] = Math.min(999, v.friend[a][b] + (j === 8 ? 2 : 1));
    l.meetings[a][b] = Math.min(999999, l.meetings[a][b] + 1);
  }
  record(
    v,
    "交流",
    [p.id, q.id],
    p.fest >= 0 ? 9 : [9, 0, 0, 3, 4, 5, 9, 0, 0][j],
    "pair/" + l.serial,
    names[p.id] + "と" + names[q.id] + "が" + bonds[j],
    2,
  );
}
export function longStudy(v: Town, count: number, days: number) {
  const people = residents(v, count),
    lots = openLots(v),
    level = rank(v);
  let stuck = 0,
    invalid = 0,
    repeats = 0,
    highest = 0,
    maxBytes = 0,
    duplicates = 0,
    skew = 0;
  const total = Array(jobs.length).fill(0),
    previousCycles = people.map((p) => p.cycles);
  for (let d = 0; d < days; d++) {
    for (let i = 0; i < 400; i++) {
      simulate(v, people, period(0, v.life.time), 0.5, level, lots);
      for (let k = 0; k < people.length; k++) {
        const p = people[k];
        if (!Number.isFinite(p.x + p.y) || p.travel > 20 || p.wait > 15)
          stuck++;
        if (p.cycles !== previousCycles[k]) {
          previousCycles[k] = p.cycles;
          const choice = p.history.at(-1);
          if (choice !== undefined) total[choice]++;
          if (p.history.length >= 2 && p.history.at(-1) === p.history.at(-2))
            repeats++;
        }
      }
    }
    const events = v.life.events;
    duplicates += events.length - new Set(events.map((e) => e.id)).size;
    highest = Math.max(highest, ...v.friend.flat());
    if (
      highest > 999 ||
      v.friend.some((r, i) => r.some((n, j) => n !== v.friend[j][i] || n < 0))
    )
      invalid++;
    maxBytes = Math.max(
      maxBytes,
      new TextEncoder().encode(JSON.stringify(v)).length,
    );
  }
  skew = Math.round(
    (100 * Math.max(...total)) /
      Math.max(
        1,
        total.reduce((a, b) => a + b, 0),
      ),
  );
  return {
    days,
    count,
    stuck,
    invalid,
    repeats,
    highest,
    duplicates,
    maxBytes,
    skew,
    total,
    extra: people.length - count,
    events: v.life.events.length,
    minCycles: Math.min(...people.map((p) => p.cycles)),
  };
}
