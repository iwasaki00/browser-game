import {adventurer, encounter} from "./fox.ts"
import {
  atmosphere,
  physics,
  decorate,
  updateWorld,
  touch,
  carry,
  change,
} from "./world.ts";
import { action, landing, before, after, populate, award } from "./action.ts";
import {
  dt,
  H,
  wrap,
  diff,
  body,
  apex,
  flight,
  reach,
  advance,
  clamp,
  future,
} from "./physics.ts";
import type { Config, Kind, Platform } from "./physics.ts";
import { book, kinds, metrics, patterns, scale, stars } from "./catalog.ts";
import {probe,mark} from "./probe.ts";
export function platform(
  x: number,
  y: number,
  w: number,
  kind: Kind = "normal",
  route = true,
): Platform {
  return {
    x,
    y,
    w,
    kind,
    route,
    origin: x,
    base: y,
    age: -1,
    phase: 0,
    clock: 0,
    uses: 0,
    depth: 0,
    tone: 0,
    visible: false,
  };
}
export class Stage {
  seed: number;
  count = 1;
  rows = 0;
  phrase = 0;
  previous: Kind = "normal";
  stats = metrics();
  top = platform(180, 0, 110);
  ps = [this.top];
  constructor(seed: number) {
    this.seed = seed >>> 0;
    this.stats.normal.seen++;
  }
  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  add(p: Platform) {
    this.ps.push(p);
    this.count++;
    this.stats[p.kind].seen++;
    return p;
  }
  special(p: Platform, c: Config, t = 1) {
    this.add(p);
    p.tone = this.rows % scale.length;
    if (p.kind === "vanish")
      p.clock = (c.period - (t % c.period) + c.period * 0.35) % c.period;
    if (p.kind === "orbit") {
      p.w = 48;
      p.x = wrap(p.origin + 42);
      const twin = this.add(
        platform(wrap(p.origin - 42), p.y, 48, "orbit", false),
      );
      twin.phase = Math.PI;
      twin.origin = p.origin;
    }
    if (p.kind === "warp") {
      p.exit = { x: wrap(p.x + 95), y: p.y + Math.min(155, apex(c) * 0.74) };
      this.add(platform(p.exit.x, p.exit.y, 72, "normal", false));
    }
    return p;
  }
  row(c: Config) {
    const a = this.top,
      d = Math.min(1, a.y / 9000),
      r = () => this.random(),
      row = ++this.rows;
    const h = Math.min(apex(c) * 0.8, c.gap * (0.83 + 0.15 * r() + 0.23 * d)),
      t = flight(c, h);
    const limit = Math.min(
      144,
      reach(
        c,
        Math.max(t * 0.35, t - (2 * c.speed) / Math.min(c.accel, c.brake)),
      ) * 0.82,
    );
    const dx = (r() < 0.5 ? -1 : 1) * limit * (0.42 + 0.23 * d + 0.32 * r());
    const w = c.width * (1 - 0.22 * d);
    const p = this.add(platform(wrap(a.x + dx), a.y + h, w));
    this.top = p;
    p.row = row;
    if (r() * 100 < c.frequency || (this.phrase > 0 && c.frequency > 0)) {
      const options = kinds.filter(
        (k) =>
          kinds.indexOf(k) < 20 &&
          (c.mode!==5||["spring","note","grow","chain"].includes(k)) &&
          k !== "normal" &&
          k !== this.previous &&
          book[k][3] <= row,
      );
      const k = c.mode===4||this.phrase
        ? "note"
        : options[Math.floor(options.length * r())];
      if (this.phrase) this.phrase--;
      else if (k === "note" && row % 3 === 0) this.phrase = row > 100 ? 4 : 2;
      const q = platform(
        wrap(p.x - Math.sign(dx || 1) * 151),
        p.y,
        w * 0.82,
        k,
        false,
      );
      if (k === "moving") {
        q.phase = (-t * c.move) / 36;
        q.x = wrap(q.origin + 36 * Math.sin(q.phase));
      }
      if (
        Math.abs(diff(future(q, c, t).x - a.x)) <=
        reach(c, t) + q.w / 2 + 11
      ) {
        this.special(q, c, t);
        this.previous = k;
      } else this.stats[k].reject++;
    }
    // Stars are optional collectibles on successive safe islands.
    if (row % 9 >= 3 && row % 9 <= 5)
      p.star = Math.floor(row / 9) * 3 + (row % 9) - 3;
    return p;
  }
  fill(c: Config, cam: number) {
    this.ps = this.ps.filter((p) => p.y > cam - 140 && p.age < 0.36);
    while (this.top.y < cam + H) this.row(c);
  }
}
export class Game {
  sky = atmosphere();
 fox=adventurer();
  get live() {
    return !!(this.c.worlds && this.c.actions && !this.fixtures);
  }
  a: ReturnType<typeof action>;
  policy = 0;
  legacyIce = false;
  fixtures = false;

  c: Config;
  stage: Stage;
  b = body();
  cam = 0;
  peak = 0;
  over = false;
  time = 0;
  last = -10;
  kind: Kind = "normal";
  landings = 0;
  fx = 0;
  fy = 0;
  combo = 0;
  maxCombo = 0;
  bonus = 0;
  saves = 0;
  rise = 0;
  danger = false;
  rescue: number | null = null;
  saveAt = -10;
  rocketLeft = 0;
  rocketX = 0;
  rocketY = 0;
  launch = 0;
  high = 0;
  usedCPU = false;
  previous = 0;
  flagAt = -10;
  message = "";
  until = 0;
  intro: Kind[] = [];
  notes: { at: number; hz: number }[] = [];
  melody = 0;
  choice = "";
  points: { x: number; y: number }[] = [];
  group = -1;
  found: number[] = [];
  starAt = -10;
  constructor(c: Config, seed: number, fixture?: Kind | Kind[]) {
    this.c = c;
    this.a = action(seed);
    this.fixtures = !!fixture;
    this.stage = new Stage(seed);
    this.b.vy = c.jump;
    if (fixture) {
      let x = 180,
        y = 0,
        gap = Math.min(c.gap, apex(c) * 0.7);
      for (const [i, k] of (Array.isArray(fixture)
        ? fixture
        : [fixture]
      ).entries()) {
        y += gap;
        this.stage.rows++;
        const p = this.stage.special(platform(x, y, c.width, k), c);
        if (k === "portal") {
          p.gate = 3;
          this.fixtures = false;
        }
        this.stage.top = p;
        p.tone = i % scale.length;
        if (p.exit) {
          x = p.exit.x;
          y = p.exit.y;
        }
        if (k === "rocket") y += c.rocket;
        gap =
          apex(c) *
          (k === "spring"
            ? 1.86
            : k === "trampoline"
              ? c.boost ** 2 * 0.85
              : k === "rebound"
                ? 1.48
                : 0.72);
      }
    }
    this.stage.fill(c, 0);
    if (this.live) {
      change(this, 0, true);
      decorate(this);
    }
    if (c.actions && !fixture) populate(this);
    this.a.checkpoint = { ...this.b };
  }
  snapshot() {
    return JSON.stringify(this);
  }
  static restore(data: string) {
    const dataObj = JSON.parse(data),
      g = Object.assign(new Game(dataObj.c, 1), dataObj) as Game;
    g.sky.quest??=atmosphere().quest
    g.stage = Object.assign(new Stage(1), dataObj.stage);
    g.stage.stats={...metrics(),...g.stage.stats}
    g.stage.top =
      g.stage.ps.find((p) => p.route && p.base === g.stage.top.base) ??
      g.stage.top;
    return g;
  }
  get score() {
    return Math.floor(this.peak / 10);
  }
  target(special = false) {
    const { x, y, vy } = this.b,
      c = physics(this),
      max = y + Math.max(0, vy) ** 2 / (2 * c.gravity);
    let pick: Platform | undefined,
      best = -Infinity;
    for (const p of this.stage.ps) {
 if(probe.enabled)probe.candidates++
      if (p.age >= 0 || (!special && !p.route) || p.y > max + 0.0001) continue;
      if(probe.enabled)probe.predictions++;
 const t = flight(c, p.y - y, vy),
        goal = future(p, c, t);
      if (
        !Number.isFinite(t) ||
        goal.y > max + 0.001 ||
        (p.kind === "vanish" && (p.clock + t) % c.period >= c.period * 0.72)
      )
        continue;
      if (this.b.ice > 0 && !this.legacyIce) {
        const time = flight(c, goal.y - y, vy);
        const delta = diff(goal.x - x),
          sign = Math.sign(delta),
          start = this.b.vx * sign;
        const tIce = Math.min(time, this.b.ice);
        const accel = c.accel * 0.17;
        const t1 = Math.min(tIce, (c.speed - start) / accel);
        const max1 = start * t1 + (accel * t1 * t1) / 2 + (tIce - t1) * c.speed;
        const v1 = start + accel * t1;
        const rem = time - tIce,
          t2 = Math.min(rem, (c.speed - v1) / c.accel);
        if (
          max1 +
            v1 * t2 +
            (c.accel * t2 * t2) / 2 +
            c.speed * (rem - t2) +
            p.w * 0.4 <
          Math.abs(delta)
        )
          continue;
      }
      let extra =
        special &&
        !p.uses &&
        p.kind !== "normal" &&
        goal.y > this.launch + 5 &&
        Math.abs(diff(goal.x - x)) < reach(c, t) + p.w / 2
          ? 190
          : 0;
      if (this.policy === 2)
        extra =
          p.kind === "rocket"
            ? 310
            : p.kind === "spring" || p.kind === "rebound"
              ? 110
              : 0;
      if (
        this.policy === 3 &&
        p.kind !== "normal" &&
        !p.uses &&
        goal.y > this.launch
      )
        extra += p.kind === "copy" ? 260 : 100;
      if (
        this.policy === 5 &&
        p.star !== undefined &&
        p.star % 3 === this.points.length % 3
      )
        extra += 400;
      if (this.policy === 6 && p.kind === "rebound") extra += 500;
      if (this.live) {
        if (
          this.sky.enemies.some(
            (e) =>
              Math.abs(e.y - goal.y) < 70 && Math.abs(diff(e.x - goal.x)) < 60,
          )
        )
          extra -= 110;
        if (
          !p.uses &&
          goal.y > this.launch &&
          [
            p.gate !== undefined,
            p.actor !== undefined,
            p.isle !== undefined,
            p.path !== undefined,
            this.sky.event >= 0 && p.kind === "spring",
          ][this.policy - 8]
        )
          extra += 420;
      }
      if (goal.y + extra > best) {
        best = goal.y + extra;
        pick = p;
      }
    }
    return pick;
  }
  cpu(special = false) {
    const p = this.target(special || this.policy > 0);
    if (this.policy === 4 || this.policy === 7) {
      const targets =
        this.policy === 4
          ? this.a.groups.flatMap((v) => v.coins)
          : this.a.drops;
      const coin = targets
        .filter((t) => t.y > this.b.y && t.y < this.b.y + 175)
        .sort((a, b) => a.y - b.y)[0];
      if (
        coin &&
        this.b.vy > 100 &&
        (!this.live || !p || Math.abs(diff(coin.x - p.x)) < 85)
      )
        return clamp((diff(coin.x - this.b.x) * 8 - this.b.vx) / 40);
    }
    if (!p) return 0;
    const { x, y, vx, vy } = this.b;
    const c = physics(this),
      goal = future(p, c, flight(c, p.y - y, vy));
    return clamp((diff(goal.x - x) * 7 - vx - c.wind) / 25);
  }
  say(text: string) {
    this.message = text;
    this.until = this.time + 1.6;
  }
  land(p: Platform) {
    const k = p.kind,
      b = this.b,
      s = this.stage,
      c = this.c,
      stat = s.stats[k],
      first = !p.uses++;
    const crisis = this.danger,
      prior = this.last;
    p.bounce = this.time;
    this.fx = b.x;
    this.fy = p.y;
    this.last = this.time;
    this.kind = k;
    this.landings++;
    this.launch = p.y;
    this.high = 0;
    stat.hits++;
    if (this.usedCPU) stat.cpu++;
    this.combo = k !== "normal" && first ? this.combo + 1 : 0;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    if (this.combo > 1) {
      award(this, this.combo * 50);
      stat.combos++;
    }
    if (first && (this.danger || (k === "rebound" && b.impact >= c.jump))) {
      this.rescue = p.y;
    }
    this.danger = false;
    this.choice =
      k === "roulette"
        ? ["note", "spring", "grow"][(s.seed + this.landings) % 3]
        : "";
    const effect = this.choice || k;
    if (this.choice) this.say("◆ " + book[effect as Kind][0]);
    if (this.choice === "spring") b.vy = c.jump * 1.48;
    if (this.choice === "grow") p.w = 130;
    if (effect === "note") {
      this.melody++;
      this.notes.push({ at: this.time, hz: scale[p.tone] });
      if (this.notes.length > 64) this.notes.shift();
      if (this.melody % 3 === 0) this.say("♪ MELODY JUMP");
    } else this.melody = 0;
    if (k === "warp" && p.exit && first) {
      b.x = p.exit.x;
      b.y = p.exit.y;
      p.age = 0;
    }
    if (k === "rocket" && first) {
      this.rocketLeft = c.rocket;
      this.rocketX = b.x;
      this.rocketY = b.y;
      p.age = 0;
      b.vy = 0;
      const y = b.y + c.rocket + apex(c) * 0.62;
      s.add(platform(b.x, y, 88, "normal", false));
    }
    if (k === "chain" && first) {
      for (const q of s.ps)
        if (q !== p && Math.hypot(diff(q.x - p.x), q.y - p.y) < 260) {
          q.w = Math.min(138, q.w + 26);
          q.visible = true;
          q.wave = this.time;
        }
    }
    if (k === "split" && first)
      for (const d of [-1, 1])
        s.add(platform(wrap(p.x + d * 40), p.y, 38, "normal", false));
    if (k === "copy" && first && p.depth < 3) {
      const y = p.y + apex(c) * 0.68;
      if (
        s.ps.some(
          (q) => Math.abs(q.y - y) < 15 && Math.abs(diff(q.x - p.x)) < 45,
        )
      )
        stat.reject++;
      else s.add(platform(p.x, y, 60, "copy", false)).depth = p.depth + 1;
    }
    if (p.star !== undefined) {
      const group = Math.floor(p.star / 3),
        i = p.star % 3;
      if (!i && group !== this.group) {
        this.group = group;
        this.points = [];
      }
      if (group === this.group && i === this.points.length) {
        this.points.push({ x: p.x, y: p.y });
        if (i === 2) {
          const id = group % stars.length;
          this.starAt = this.time;
          if (!this.found.includes(id)) this.found.push(id);
          this.say("★ " + stars[id] + " 完成！");
        }
      }
    }
    if (this.live) touch(this, p);
    if (c.actions) landing(this, p, crisis, prior);
  }
  step(input: number, cpu = false) {
    if (this.over) return;
    this.usedCPU = cpu;
    this.time += dt;
    mark("events");if (this.live) updateWorld(this);mark("physics");
    const b = this.b,
      c = this.fox.personal ? {...physics(this)}:physics(this),
      s = this.stage;
    this.sky.wind = c.wind;
    this.sky.gravity = c.gravity / this.c.gravity;
    if (c.actions) before(this);
    const e = this.a.effects;
    if(this.fox.personal&&this.fox.id===3&&b.vy<0)c.gravity*=.97;
 if(this.fox.personal&&this.fox.id===4&&b.ice>0)c.brake*=1.12;
 const motion = e.wing
      ? {
          ...c,
          speed: c.speed * (this.a.fusion === 2 ? 1.6 : 1.3),
          accel: c.accel * 1.45,
        }
      : c;
    mark("contact");const h = advance(
      b,
      s.ps,
      input,
      motion,
      this.rocketLeft > 0 || this.sky.ride > 0,
      !!e.stop,
    );
    mark("physics");if (this.sky.ride > 0) carry(this, input);
    if (this.rocketLeft > 0) {
      const dy = Math.min(this.rocketLeft, 900 * dt);
      this.rocketLeft -= dy;
      b.y += dy;
      if (!this.rocketLeft) {
        b.vy = c.jump;
        this.a.checkpoint = { ...b };
      }
    }
    if (b.y < this.cam - 18 && b.vy <= 0) this.danger = true;
    if(h){
 this.land(h);
 const id=this.fox.personal?this.fox.id:0
 if(id===1&&["grow","vine"].includes(h.kind)||id===2&&h.kind==="draft"||id===5&&(h.kind==="foam"||h.actor===1))b.vy*=1.03
 if(h.uses===1&&(id===6&&h.kind==="note"||id===7&&h.star!==undefined))award(this,5)
}
if(this.live)encounter(this);
    const stat = s.stats[this.kind],
      gain = b.y - this.launch;
    if (this.landings && gain > this.high) {
      stat.total += gain - this.high;
      this.high = gain;
      stat.max = Math.max(stat.max, gain);
    }
    if (this.rescue !== null) {
      const up = b.y - this.rescue;
      if (up >= 125 && this.saveAt < this.last) {
        this.saves++;
        this.saveAt = this.time;
        this.say("MIRACLE SAVE !");
      }
      if (up >= 125) this.rise = Math.max(this.rise, up);
      if (b.vy < 0) this.rescue = null;
    }
    this.peak = Math.max(this.peak, b.y);
    if (this.previous && this.peak > this.previous) {
      this.flagAt = this.time;
      this.previous = 0;
      this.say("⚑ 前回の高さを突破！");
    }
    this.cam +=
      Math.max(0, b.y + 100 - H * (1 - c.line / 100) - this.cam) *
      (1 - Math.exp(-c.follow * dt));
    const n = s.rows;
    mark("generation");s.fill({ ...c, gravity: this.c.gravity }, this.cam);
    mark("world");if (s.rows !== n && this.live) decorate(this);
    if (c.actions && !this.fixtures && s.rows !== n) populate(this);
    mark("physics");this.over = b.y + 140 < this.cam;
    if (c.actions) after(this);
    if(this.c.mode===1&&this.a.tick>=7200)this.over=true;
    if (this.over) stat.falls++;
    return h;
  }
}
export function audit(
  c: Config,
  seed: number,
  n = 10,
  rows = 60,
  special = false,
) {
  let unreachable = 0,
    failed = 0,
    cpuFail = 0,
    success = 0,
    checked = 0;
  for (let i = 0; i < n; i++) {
    const s = new Stage(seed + i);
    let valid = true;
    for (let j = 0; j < rows; j++) {
      const a = s.top,
        p = s.row(c),
        h = p.y - a.y;
      if (!Number.isFinite(h + p.x + p.w) || h <= 0 || p.w <= 0) {
        failed++;
        valid = false;
        break;
      }
      checked++;
      if (
        h > apex(c) ||
        Math.abs(diff(p.x - a.x)) > reach(c, flight(c, h)) + p.w / 2 + 11
      ) {
        unreachable++;
        valid = false;
      }
    }
    if (!valid) continue;
    const g = new Game({ ...c, actions: 0 }, seed + i);
    for (let j = 0; j < rows * 260 && !g.over && g.b.y < s.top.y; j++)
      g.step(g.cpu(special), true);
    if (g.b.y >= s.top.y) success++;
    else cpuFail++;
  }
  return { n, checked, unreachable, failed, success, cpuFail };
}
