import {
  complete,
  fresh,
  inherit,
  names,
  equipment,
  available,
  type Town,
  type Route,
} from "./fox.ts";
import { grow, species } from "./ecology.ts";
import type { Game } from "./stage.ts";
import {
  blankLife,
  changes as chronicle,
  state,
  snapshot,
} from "./chronicle.ts";
import { dna } from "./ecology.ts";
import { bringHome } from "./adventure.ts";
import { worlds, beasts, islands, festivals } from "./world.ts";
import { pairs, techs } from "./action.ts";

export const villageKey = "ji5.village";
const count = (a: number, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(a) && a >= 0 && a <= max ? a : 0;
const date = (s: string) =>
  typeof s === "string" &&
  /^\d{4}-\d{2}-\d{2}/.test(s) &&
  Number.isFinite(Date.parse(s))
    ? s
    : "";
const list = (a: unknown): any[] => (Array.isArray(a) ? a : []);
const notes = (a: unknown) =>
  list(a)
    .filter(
      (n) =>
        n &&
        Number.isFinite(n.at) &&
        Number.isFinite(n.hz) &&
        n.hz > 0 &&
        n.hz <= 24000 &&
        Number.isFinite(n.d) &&
        n.d > 0 &&
        n.d <= 10,
    )
    .slice(-96);
export function loadTown(
  raw: string | null,
  entries: Record<string, string>,
  best: number,
  coins: number,
  stars: Record<string, string>,
  records: Record<string, { at: string }> = {},
) {
  const v = fresh();
  let old: Partial<Town> = {};
  try {
    const data = JSON.parse(raw || "null");
    if (data?.version === 5) old = data;
  } catch {}
  v.infinity = date(old.infinity ?? "") ? old.infinity! : "";
  v.relics = count(old.relics ?? 0, 16383);
  v.surveyed = count(old.surveyed ?? 0, 16383);
  v.best = Math.max(count(old.best ?? 0), count(best));
  v.coins = Math.max(count(old.coins ?? 0), count(coins));
  v.runs = count(old.runs ?? 0);
  v.clock = count(old.clock ?? 0, 5);
  v.personal = old.personal === true;
  v.mail = list(old.mail)
    .filter((m) => typeof m?.text === "string" && typeof m.id === "string")
    .slice(0, 32);
  v.routes = list(old.routes)
    .filter(
      (r) =>
        date(r?.at) &&
        Number.isSafeInteger(r.seed) &&
        typeof r.version === "string" &&
        (r.hero === undefined ||
          (Number.isInteger(r.hero) && r.hero >= 0 && r.hero < 8)) &&
        Array.isArray(r.steps) &&
        r.steps.every(
          (s: any) =>
            typeof s?.world === "string" &&
            typeof s.key === "string" &&
            /^world\/(?:[0-9]|1[0-9])$/.test(s.key) &&
            (!s.finds ||
              (Array.isArray(s.finds) &&
                s.finds.every((f: unknown) => typeof f === "string"))) &&
            Number.isFinite(s.h),
        ),
    )
    .slice(0, 10);
  v.songs = list(old.songs).slice(0, 5).map(notes);
  v.growth = list(old.growth)
    .filter((s) => typeof s === "string")
    .slice(0, 24);
  v.tank = v.tank.map((_, i) => date(old.tank?.[i] ?? ""));
  v.plants = v.plants.map((_, i) => count(old.plants?.[i] ?? 0, 5));
  v.pollen = v.pollen.map((_, i) =>
    v.plants[i + 8] ? count(old.pollen?.[i] ?? 0, 3) : -1,
  );
  v.joined[0] = date(old.joined?.[0] ?? "") || v.joined[0];
  for (const i of list(old.rescued)) {
    if (count(i, 5) > 0 && !v.rescued.includes(i)) {
      v.rescued.push(i);
      v.joined[i] = date(old.joined?.[i] ?? "") || v.joined[0];
    }
  }
  v.stats.forEach((s, i) => {
    const t = old.stats?.[i];
    s.runs = count(t?.runs ?? 0);
    s.coins = count(t?.coins ?? 0);
    s.best = s.best.map((_, j) => count(t?.best?.[j] ?? 0));
    v.friend[i] = v.friend[i].map((_, j) =>
      count(old.friend?.[i]?.[j] ?? 0, 999),
    );
  });
  const all = { ...entries, ...old.seen };
  techs.forEach((name, i) => {
    if (records[name]) all["tech/" + i] ??= records[name].at;
  });
  pairs.forEach(([, , name], i) => {
    if (records[name]) all["fusion/" + i] ??= records[name].at;
  });
  for (const [id, at] of Object.entries(stars)) all["star/" + id] ??= at;
  inherit(
    v,
    Object.fromEntries(
      Object.entries(all).filter(
        ([k, d]) =>
          date(d) &&
          /^(?:world\/(?:[0-9]|1[0-9])|actor\/[01]|island\/[012]|tech\/[0-5]|fusion\/[0-4]|star\/[0-4]|title\/relay)$/.test(
            k,
          ),
      ),
    ),
  );
  grow(v);
  stock(v, []);
  const id = count(old.id ?? 0, names.length - 1);
  if (v.joined[id]) v.id = id;
  const outfit = (gear: number[] | undefined) =>
    equipment.map((row, i) => {
      const j = count(gear?.[i] ?? 0, row.length - 1);
      return available(v, i, j) ? j : 0;
    });
  v.gear = outfit(old.gear);
  v.sets = list(old.sets).slice(0, 3).map(outfit);
  if (old.life && validLife(old.life)) v.life = { ...blankLife(), ...old.life };
  else v.life.meetings = v.friend.map((row) => row.slice());
  v.plants.forEach((n, i) => {
    if (n && !v.life.genes[i]) v.life.genes[i] = dna(v.runs + 1, i) || 1;
  });
  v.dna = list(old.dna).filter(Number.isSafeInteger).slice(0, 12);
  if (!v.life.history.length) snapshot(v, "村の始まり");
  return v;
}
function validLife(l: Town["life"]) {
  const base = blankLife();
  const fox = (n: number) => Number.isInteger(n) && n >= 0 && n < 8;
  const story = (e: Town["life"]["events"][number]) =>
    e &&
    Number.isSafeInteger(e.id) &&
    typeof e.result === "string" &&
    typeof e.at === "string" &&
    Number.isFinite(e.time) &&
    Array.isArray(e.who) &&
    e.who.every(fox);
  const strings = (a: string[]) =>
    Array.isArray(a) && a.every((s) => typeof s === "string");
  if (!l || !Array.isArray(l.events) || !l.events.every(story)) return false;
  return (
    Object.entries(base).every(([k, d]) => {
      const a = l[k as keyof typeof l];
      return Array.isArray(d) ? Array.isArray(a) : typeof a === typeof d;
    }) &&
    l.events.length <= 160 &&
    l.diary.length === 8 &&
    l.diary.every((a) => Array.isArray(a) && a.length <= 24) &&
    l.meetings.length === 8 &&
    l.meetings.every((a) => Array.isArray(a) && a.length === 8) &&
    l.history.length <= 64 &&
    l.issues.length <= 12 &&
    l.posts.length <= 32 &&
    l.reports.length <= 12 &&
    l.queue.every((n) => Number.isInteger(n) && n >= 0 && n < 6) &&
    l.posts.every(
      (m) => m && typeof m.id === "string" && typeof m.text === "string",
    ) &&
    l.diary.every((d) => d.every(story)) &&
    l.issues.every(
      (rows) =>
        Array.isArray(rows) &&
        rows.length > 0 &&
        rows.length <= 4 &&
        rows.every(story),
    ) &&
    l.history.every(
      (s) =>
        s &&
        typeof s.reason === "string" &&
        typeof s.at === "string" &&
        Array.isArray(s.ids) &&
        s.ids.every(fox) &&
        Array.isArray(s.lots) &&
        Array.isArray(s.flowers) &&
        Array.isArray(s.fish) &&
        strings(s.decor) &&
        Number.isInteger(s.day) &&
        s.day >= 0 &&
        s.day <= 3,
    ) &&
    l.reports.every(
      (r) =>
        r &&
        fox(r.id) &&
        (r.partner === undefined || (fox(r.partner) && r.partner !== r.id)) &&
        Number.isInteger(r.zone) &&
        r.zone >= 0 &&
        r.zone < worlds.length &&
        Number.isSafeInteger(r.seed) &&
        Number.isInteger(r.policy) &&
        r.policy >= 0 &&
        r.policy < 13 &&
        strings(r.highlights) &&
        strings(r.worlds) &&
        strings(r.isles) &&
        strings(r.actors) &&
        typeof r.prize === "string",
    ) &&
    l.genes.length === 11 &&
    l.genes.every(Number.isSafeInteger) &&
    l.observations.length === 8 &&
    l.meetings.every((row) => row.every(Number.isSafeInteger))
  );
}
export function readVillage() {
  try {
    const raw = localStorage.getItem(villageKey);
    if (raw) {
      try {
        const d = JSON.parse(raw);
        if (d.version === 5 && (!d.life || validLife(d.life))) return raw;
      } catch {}
    }
    return localStorage.getItem(villageKey + ".previous");
  } catch {
    return null;
  }
}
export function saveTown(v: Town) {
  try {
    const raw = JSON.stringify(v);
    if (raw.length > 900000) return false;
    const previous = readVillage();
    if (previous === raw) return true;
    if (previous)
      try {
        localStorage.setItem(villageKey + ".previous", previous);
      } catch {}
    localStorage.setItem(villageKey, raw);
    return true;
  } catch {
    return false;
  }
}
function stock(v: Town, observed: number[]) {
  const changes: string[] = [];
  for (let i = 0; i < species.length; i++) {
    const at =
      (i === 5 ? v.seen["actor/1"] : i === 6 ? v.seen["actor/0"] : "") ||
      (observed.includes(i) ? new Date().toISOString() : "");
    if (at && !v.tank[i]) {
      v.tank[i] = at;
      changes.push(species[i][1] + " を登録");
    }
  }
  return changes;
}
// Capture discoveries as they occur. The game only retains the last 48 events.
export function journey(g: Game) {
  const steps: Route["steps"] = [],
    visits = new Set<string>();
  let gate: number | undefined;
  function log(key: string, h: number) {
    visits.add(key);
    if (!key.startsWith("world/")) {
      const [kind, s] = key.split("/");
      const name = (
        { actor: beasts, island: islands, event: festivals } as Record<
          string,
          string[]
        >
      )[kind]?.[Number(s)];
      const step = steps.at(-1);
      if (name && step && !(step.finds || []).includes(name))
        (step.finds ??= []).push(name);
      return;
    }
    const last = g.sky.history.at(-1);
    const via = !!last && last.at !== gate;
    gate = last?.at;
    steps.push({
      world: worlds[Number(key.split("/")[1])].name,
      h,
      key,
      date: new Date().toISOString(),
      gate: via,
    });
    if (steps.length > 32) steps.shift();
  }
  function finish(v: Town, entries: Record<string, string>) {
    const old = state(v);
    const changes = complete(v, g, entries);
    changes.push(...bringHome(v, g));
    changes.push(...grow(v, [...visits], true), ...stock(v, g.fox.observed));
    v.routes.unshift({
      seed: g.a.seed,
      version: "0.7.0",
      height: g.score,
      hero: g.fox.id,
      personal: g.fox.personal,
      at: new Date().toISOString(),
      steps,
    });
    v.routes.splice(10);
    if (g.a.music.length) {
      v.songs.unshift(g.a.music.slice(-96));
      v.songs.splice(5);
    }
    v.growth.unshift(...changes);
    v.growth.splice(24);
    for (const i of v.joined.keys()) {
      if (!v.joined[i] || v.mail.some((m) => m.id === names[i])) continue;
      v.mail.unshift({
        id: names[i],
        text: [
          "救出の目印がある仲間に触れてみて。冒険を終えると、この島に引っ越してくるよ。",
          "森から連れてきてくれてありがとう。庭の水やりは任せてね。",
          "花園の風を覚えてる？　花が咲いたら、別の花と交配してみよう。",
          "雲の上から見る村って、まるで小さな宝石みたい！",
          "氷の上で止まりたい時は、私と一緒に冒険しよう。",
          "天空の海で出会った魚たちが水族館で待ってるよ。",
          "音楽堂に冒険の音を残したよ。また聴きに来てね。",
          "夜の天文台で、一緒に星を探そう。",
        ][i],
        read: false,
        fav: false,
      });
    }
    chronicle(v, old, g.fox.id, { height: g.score, seed: g.a.seed });
    const variant = dna(g.a.seed, g.sky.id);
    if (variant % 12 === 0 && !v.dna.includes(g.a.seed)) {
      v.dna.unshift(g.a.seed);
      v.dna.splice(12);
      changes.push("SKY DNA・星雲色");
    }
    return changes;
  }
  return { log, finish };
}
