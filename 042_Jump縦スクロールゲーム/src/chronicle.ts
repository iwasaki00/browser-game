import {
  type Town,
  fresh,
  rank,
  openLots,
  buildings,
  names,
  foxes,
  rewards,
} from "./fox.ts";
import { beasts, islands, worlds } from "./world.ts";
import { stars } from "./catalog.ts";
import { techs } from "./action.ts";
import { plants, species } from "./ecology.ts";
export type Story = {
  id: number;
  kind: string;
  at: string;
  time: number;
  who: number[];
  site: number;
  cause: string;
  result: string;
  weight: number;
  image: string;
  seed?: number;
};
export type Report = {
  partner?: number;
  seed: number;
  id: number;
  zone: number;
  policy: number;
  height: number;
  worlds: string[];
  actors: string[];
  isles: string[];
  highlights: string[];
  prize: string;
};
export type Scene = {
  at: string;
  reason: string;
  level: number;
  lots: boolean[];
  ids: number[];
  decor: string[];
  flowers: number[];
  fish: number[];
  best: number;
  day: number;
};
export const festivals = [
  "仲間の歓迎会",
  "村の発展記念祭",
  "花の開花祭",
  "星座発見祭",
  "音楽祭",
  "最高記録更新祝い",
];
export const blankLife = () => ({
  serial: 0,
  time: 0,
  day: 1,
  events: [] as Story[],
  diary: Array.from({ length: 8 }, () => [] as Story[]),
  pinned: [] as number[],
  issues: [] as Story[][],
  printed: 0,
  lastPrint: -60,
  history: [] as Scene[],
  reports: [] as Report[],
  prizes: [] as string[],
  meetings: Array.from({ length: 8 }, () => Array<number>(8).fill(0)),
  queue: [] as number[],
  festival: -1,
  until: 0,
  fireworks: true,
  nextTrip: 18,
  tripNo: 0,
  water: 0,
  observations: Array<number>(8).fill(0),
  nextConcert: 140,
  genes: Array<number>(11).fill(0),
  posts: [] as { id: string; text: string; read: boolean; fav: boolean }[],
  ambient: true,
});
export type Life = ReturnType<typeof blankLife>;
export function snapshot(v: Town, reason: string) {
  const l = v.life;
  const s: Scene = {
    at: new Date().toISOString(),
    reason,
    level: rank(v),
    lots: openLots(v),
    ids: v.joined.flatMap((d, i) => (d ? [i] : [])),
    decor: Object.keys(v.seen),
    flowers: v.plants.slice(),
    fish: v.tank.flatMap((d, i) => (d ? [i] : [])),
    best: v.best,
    day: l.day,
  };
  l.history.push(s);
  if (l.history.length > 64) l.history.splice(1, 1);
}
export function past(s: Scene) {
  const copy = fresh();
  copy.life.day = s.day;
  copy.best = s.best;
  copy.plants = s.flowers.slice();
  for (const i of s.ids) copy.joined[i] = s.at;
  for (const k of s.decor) copy.seen[k] = s.at;
  for (const i of s.fish) copy.tank[i] = s.at;
  return copy;
}
export function publish(v: Town) {
  const l = v.life;
  if (l.time - l.lastPrint < 45) return;
  const used = new Set<string>();
  const previous = new Set(
    l.issues
      .slice(0, 2)
      .flat()
      .map((e) => e.result),
  );
  const articles = l.events
    .filter(
      (e) =>
        e.id > l.printed &&
        !previous.has(e.result) &&
        !used.has(e.result) &&
        used.add(e.result),
    )
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 4);
  if (!articles.length) return;
  l.issues.unshift(articles);
  l.issues.splice(12);
  l.printed = l.serial;
  l.lastPrint = l.time;
}
export function diary(e: Story, id: number) {
  const line = e.result.replace(names[id], "わたし");
  return (
    [
      "今日はこんな一日。",
      "のんびり過ごしたよ。",
      "心に残った景色。",
      "わくわくした！",
      "そっと書き留めておくね。",
      "今日の観察ノート。",
      "今日のひと節 ♪ ",
      "星の下の記録。",
    ][id] +
    line +
    "。"
  );
}
export function record(
  v: Town,
  kind: string,
  who: number[],
  site: number,
  cause: string,
  result: string,
  weight = 1,
  seed?: number,
) {
  const l = v.life;
  if (l.events.some((e) => e.cause === cause && e.kind === kind)) return;
  const e: Story = {
    id: ++l.serial,
    kind,
    at: new Date().toISOString(),
    time: Math.floor(l.time),
    who,
    site,
    cause,
    result,
    weight,
    image: who.length ? "fox/" + who[0] : "site/" + site,
    seed,
  };
  l.events.unshift(e);
  l.events.splice(160);
  for (const id of new Set(who)) {
    const rows = l.diary[id];
    rows.unshift(e);
    if (rows.length > 24) {
      const index = rows.findLastIndex((r) => !l.pinned.includes(r.id));
      rows.splice(index, 1);
    }
  }
  const fest = ["移住", "発展", "開花", "星座", "演奏会", "新記録"].indexOf(
    kind,
  );
  if (fest >= 0 && !l.queue.includes(fest) && l.festival !== fest)
    l.queue.push(fest);
  if (weight >= 3 && kind !== "祭り") {
    const hint: Record<string, string> = {
      移住: "家で新しい仲間を選べます。",
      世界: "空の地図で練習旅行ができます。",
      生物: "天空の海で水族館を開きましょう。",
      星座: "天文台で星の音を聴けます。",
      技: "記念広場にトロフィーを飾りました。",
      島: "次は別の浮島も探してみてね。",
      開花: "庭園で交配の組み合わせを確認しよう。",
    };
    const text = result + "。" + (hint[kind] || "おめでとう！");
    if (!l.posts.some((m) => m.text === text)) {
      l.posts.unshift({
        id: kind + " #" + e.id,
        text,
        read: false,
        fav: false,
      });
      if (l.posts.length > 32)
        l.posts.splice(
          l.posts.findLastIndex((m) => !m.fav),
          1,
        );
    }
  }
  return e;
}
export function festival(v: Town) {
  const l = v.life;
  if (l.festival >= 0 && l.time >= l.until) {
    l.festival = -1;
    l.until = l.time + 6;
  }
  if (l.festival < 0 && l.queue.length && l.time >= l.until) {
    l.festival = l.queue.shift()!;
    l.until = l.time + 16;
    record(
      v,
      "祭り",
      v.joined.flatMap((s, i) => (s ? [i] : [])),
      9,
      "fest/" + l.serial,
      festivals[l.festival] + "が始まった",
      4,
    );
    snapshot(v, festivals[l.festival]);
  }
}
export function state(v: Town) {
  return {
    level: rank(v),
    lots: openLots(v),
    joined: v.joined.slice(),
    flowers: v.plants.slice(),
    tank: v.tank.slice(),
    seen: { ...v.seen },
    best: v.best,
  };
}
export function changes(
  v: Town,
  old: ReturnType<typeof state>,
  id: number,
  run?: { seed: number; height: number },
) {
  const l = v.life,
    serial = l.serial;
  const write = (kind: string, site: number, text: string, w = 3, who = [id]) =>
    record(v, kind, who, site, v.runs + "/" + text, text, w, run?.seed);
  if (run)
    write("帰還", 0, names[id] + "が " + run.height + " m の冒険から帰った", 2);
  if (v.best > old.best)
    write("新記録", 9, "最高記録を " + v.best + " m に更新", 5);
  if (rank(v) > old.level)
    write("発展", 1, "村が Lv." + rank(v) + " に発展", 5);
  v.joined.forEach((s, i) => {
    if (s && !old.joined[i])
      write("移住", 0, names[i] + "が移住した", 5, [...new Set([id, i])]);
  });
  openLots(v).forEach((b, i) => {
    if (b && !old.lots[i]) write("建設", i, buildings[i] + "が完成した", 3);
  });
  for (const key of Object.keys(v.seen)) {
    if (old.seen[key]) continue;
    const [k, n] = key.split("/"),
      j = Number(n);
    if (k === "world") write("世界", 2, worlds[j].name + "に初めて到達");
    if (k === "actor") write("生物", 4, beasts[j] + "に遭遇");
    if (k === "island") write("島", 2, islands[j] + "を攻略");
    if (k === "star") write("星座", 6, stars[j] + "の星座を完成");
    if (k === "tech") write("技", 9, techs[j] + "を発見");
    if (rewards[key]) write("装飾", 9, rewards[key] + "が村に加わった", 2);
  }
  v.tank.forEach((d, i) => {
    if (d && !old.tank[i]) write("水槽", 4, species[i][1] + "を水族館に迎えた");
  });
  v.plants.forEach((n, i) => {
    if (n === old.flowers[i]) return;
    if (old.flowers[i] < 3 && n >= 3)
      write("開花", 3, plants[i] + "が咲いた", 4);
    else write("成長", 3, plants[i] + "が段階 " + n + " に育った", 2);
  });
  const changed = l.events.filter((e) => e.id > serial && e.kind !== "帰還");
  if (changed.length)
    snapshot(v, changed.sort((a, b) => b.weight - a.weight)[0].result);
  publish(v);
}
