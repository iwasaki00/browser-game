import { Game } from "./stage.ts";
import { defaults, dt } from "./physics.ts";
import { startAt, worlds, beasts, islands, festivals } from "./world.ts";
import { populate } from "./action.ts";
import { names, type Town } from "./fox.ts";
import { dna } from "./ecology.ts";
import { record, type Report } from "./chronicle.ts";
import type { Citizen } from "./life.ts";
export function expedition(
  id: number,
  zone: number,
  seed: number,
  policy: number,
) {
  const g = new Game({ ...defaults }, seed);
  g.fox.id = id;
  g.policy = policy;
  startAt(g, zone, worlds[zone].m, false);
  populate(g);
  const report: Report = {
    id,
    seed,
    zone,
    policy,
    height: 0,
    worlds: [],
    actors: [],
    isles: [],
    highlights: [],
    prize: "",
  };
  let cursor = 0,
    credit = 0;
  function advance(seconds: number) {
    credit += seconds;
    while (credit >= dt && !g.over && g.a.tick < 2160) {
      g.step(g.cpu(), true);
      credit -= dt;
      if (g.sky.serial !== cursor) {
        for (const e of g.sky.log) {
          if (e.n <= cursor) continue;
          const [kind, s] = e.key.split("/"),
            j = Number(s);
          const add = (a: string[], name: string) => {
            if (name && !a.includes(name)) a.push(name);
          };
          if (kind === "world") add(report.worlds, worlds[j].name);
          if (kind === "actor") add(report.actors, beasts[j]);
          if (kind === "island") add(report.isles, islands[j]);
          if (kind === "event") add(report.highlights, festivals[j]);
        }
        cursor = g.sky.serial;
      }
    }
    report.height = g.score;
    if (g.over || g.a.tick >= 2160) {
      report.highlights = [
        ...new Set([...report.highlights, ...g.a.events.map((e) => e.name)]),
      ].slice(0, 6);
      return true;
    }
    return false;
  }
  return { g, report, advance };
}
export function reward(v: Town, r: Report) {
  const l = v.life,
    key = names[r.id] + "・" + worlds[r.zone].name + "の旗";
  if (l.reports.some((m) => m.seed === r.seed && m.id === r.id)) return false;
  const survey = r.zone >= 6 ? 1 << (r.zone - 6) : 0;
  const first = survey && !(v.surveyed & survey);
  v.surveyed |= survey;
  r.prize = l.prizes.includes(key) ? "旗は入手済み" : key;
  if (!l.prizes.includes(key)) l.prizes.push(key);
  if (first) r.prize += v.relics & survey ? " ・ 世界復元！" : " ・ 測量完了";
  if (r.partner !== undefined) {
    const flag = names[r.partner] + "・" + worlds[r.zone].name + "の旗";
    if (!l.prizes.includes(flag)) {
      l.prizes.push(flag);
      r.prize += " ・ " + flag;
    }
  }
  l.reports.unshift(r);
  l.reports.splice(12);
  record(
    v,
    "遠征",
    r.partner === undefined ? [r.id] : [r.id, r.partner],
    0,
    "trip/" + r.seed,
    names[r.id] + "が" + r.worlds.join("・") + "から帰還（" + r.height + " m）",
    3,
    r.seed,
  );
  return true;
}
export class Mini {
  active?: ReturnType<typeof expedition>;
  replay = false;
  start(
    v: Town,
    people: Citizen[],
    past?: Report,
    destination?: number,
    leader?: number,
  ) {
    if (this.active) return;
    const l = v.life,
      n = l.tripNo;
    const p = people.find((a) => a.id === leader) ?? people[n % people.length];
    const mate =
      leader === undefined
        ? undefined
        : people.find((a) => !a.away && a.id !== leader);
    if (!past) {
      if (mate) mate.away = true;
      p.away = true;
      l.tripNo++;
      l.nextTrip = l.time + 108;
      record(
        v,
        "出発",
        [p.id],
        0,
        "depart/" + n,
        names[p.id] + "が冒険に出発した",
      );
    }
    this.replay = !!past;
    const zones = worlds.flatMap((_, i) =>
      v.seen["world/" + i] || i === 0 ? [i] : [],
    );
    const zone =
      past?.zone ??
      destination ??
      zones[
        ((n % people.length) + Math.floor(n / people.length)) % zones.length
      ];
    this.active = expedition(
      past?.id ?? p.id,
      zone,
      past?.seed ?? dna(5701, n),
      past?.policy ?? [2, 0, p.id === 5 ? 9 : 8, 0, 5, n % 2 ? 9 : 12][p.trait],
    );
    this.active.report.partner = past?.partner ?? mate?.id;
  }
  tick(v: Town, people: Citizen[], seconds: number) {
    const l = v.life;
    if (!this.active && l.time >= l.nextTrip && l.festival < 0)
      this.start(v, people);
    const trip = this.active;
    if (!trip || !trip.advance(seconds)) return false;
    if (!this.replay) {
      for (const p of people)
        if (p.away) {
          p.away = false;
          p.chat = 2;
          p.speech = "ただいま！";
        }
      reward(v, trip.report);
      l.nextTrip = l.time + 90;
    }
    this.active = undefined;
    this.replay = false;
    return true;
  }
}
