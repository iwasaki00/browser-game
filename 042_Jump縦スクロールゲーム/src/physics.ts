import type { Kind } from "./catalog.ts";
export type { Kind } from "./catalog.ts";
export const W = 360,
  H = 680,
  dt = 1 / 120;
export const defaults = {
  gravity: 1200,
  worlds: 1,
  wind: 0,
  actions: 1,
  perfect: 20,
  great: 48,
  edge: 85,
  threshold: 100,
  duration: 8,
  power: 1.2,
  jump: 720,
  speed: 260,
  accel: 1650,
  brake: 2050,
  width: 82,
  gap: 118,
  move: 60,
  line: 46,
  follow: 9,
  sensitivity: 1,
  dead: 3,
  smooth: 12,
  volume: 40,
  period: 3,
  iceTime: 0.6,
  boost: 1.68,
  rocket: 420,
  spin: 1.9,
  growth: 16,
  frequency: 76,
};
export type Config = typeof defaults & { mode?: number };
export const wrap = (x: number) => ((x % W) + W) % W;
export const diff = (x: number) => wrap(x + W / 2) - W / 2;
export const clamp = (x: number, m = 1) => Math.min(m, Math.max(-m, x));
export const apex = (c: Config) => c.jump ** 2 / (2 * c.gravity);
export const flight = (c: Config, h: number, v = c.jump) =>
  (v + Math.sqrt(v * v - 2 * c.gravity * h)) / c.gravity;
export function reach(c: Config, t: number) {
  const a = Math.min(t, c.speed / c.accel);
  return (c.accel * a * a) / 2 + c.speed * (t - a);
}
export interface Platform {
  crest?: number;
  gate?: number;
  actor?: number;
  isle?: number;
  path?: number;
  order?: number;
  placed?: boolean;
  row?: number;
  decorated?: boolean;
  bounce?: number;
  x: number;
  y: number;
  w: number;
  kind: Kind;
  age: number;
  phase: number;
  origin: number;
  route: boolean;
  base: number;
  clock: number;
  visible: boolean;
  uses: number;
  depth: number;
  tone: number;
  exit?: { x: number; y: number };
  star?: number;
  wave?: number;
}
export function active(p: Platform, c: Config) {
  return (
    p.age < 0 &&
    (p.kind !== "vanish" || p.clock % c.period < c.period * 0.72) &&
    (p.kind !== "secret" || p.visible)
  );
}
export function future(p: Platform, c: Config, t: number) {
  let x = p.x,
    y = p.y;
  if (p.kind === "moving")
    x = wrap(p.origin + 36 * Math.sin(p.phase + (t * c.move) / 36));
  if (p.kind === "orbit") {
    const angle = p.phase + t * c.spin;
    x = wrap(p.origin + 42 * Math.cos(angle));
    y = p.base + 42 * Math.sin(angle);
  }
  if (p.kind === "balloon") y = Math.min(p.base + 80, y + t * 16);
  if (p.actor === 0) x = wrap(p.origin + 55 * Math.sin((p.clock + t) * 0.8));
  if (p.actor === 1) y = p.base + Math.min(125, 12 * (p.clock + t));
  if (p.kind === "vine" || p.kind === "shoal")
    x = wrap(
      p.origin +
        (p.kind === "vine" ? 34 : 51) * Math.sin(p.phase + (t * c.move) / 36),
    );
  if (p.kind === "mist") y = p.base + 14 * Math.sin((p.clock + t) * 2);
  if (p.kind === "foam") y = p.base + Math.min(60, 20 * (p.clock + t));
  return { x, y };
}
export function body() {
  return { x: 180, y: 0, vx: 0, vy: 0, ice: 0, impact: 0, contact: 0 };
}
import { probe } from "./probe.ts";
export function advance(
  b: ReturnType<typeof body>,
  ps: Platform[],
  input: number,
  c: Config,
  ride = false,
  freeze = false,
) {
  const x = b.x,
    y = b.y;
  if (!ride) {
    b.vx += clamp(
      clamp(input) * c.speed - b.vx,
      (input ? c.accel : c.brake) * dt * (b.ice > 0 ? 0.17 : 1),
    );
    b.x = wrap(x + (b.vx + c.wind) * dt);
    b.y += (b.vy - (c.gravity * dt) / 2) * dt;
    b.vy -= c.gravity * dt;
    b.ice = Math.max(0, b.ice - dt);
  }
  let earliest = 2,
    hit: Platform | undefined;
  for (const p of ps) {
    if (probe.enabled && probe.phase === "contact") probe.checks++;
    if (p.age >= 0) {
      p.age += dt;
      continue;
    }
    const old = p.x,
      oy = p.y;
    if (!freeze) {
      if (p.kind === "secret" && Math.hypot(diff(p.x - b.x), p.y - b.y) < 116)
        p.visible = true;
      if (p.kind === "grow") p.w = Math.min(136, p.w + c.growth * dt);
      const pos = future(p, c, dt);
      p.x = pos.x;
      p.y = pos.y;
      p.clock += dt;
      p.phase += (p.kind === "orbit" ? c.spin : c.move / 36) * dt;
    }
    if (ride || !active(p, c) || b.y >= y || y < oy || b.y > p.y) continue;
    if (probe.enabled && probe.phase === "contact") probe.crossings++;
    const u = (y - oy) / (y - oy + p.y - b.y || 1);
    if (
      u < earliest &&
      Math.abs(diff(x - old + u * ((b.vx + c.wind) * dt - diff(p.x - old)))) <=
        p.w / 2 + 11
    ) {
      b.contact = diff(x - old + u * ((b.vx + c.wind) * dt - diff(p.x - old)));
      hit = p;
      earliest = u;
    }
  }
  if (hit) {
    b.y = hit.y;
    b.impact = -b.vy;
    const k = hit.kind,
      offset = clamp((diff(b.x - hit.x) * 2) / hit.w);
    b.vy =
      c.jump *
      (k === "spring"
        ? 1.48
        : k === "trampoline"
          ? 1 + (c.boost - 1) * (1 - Math.abs(offset))
          : k === "rebound"
            ? Math.min(1.85, 1 + b.impact / 1450)
            : 1);
    if (k === "ice" || k === "icicle") b.ice = c.iceTime;
    if (k === "petal" || k === "foam" || k === "icicle") hit.age = 0;
    if (k === "draft" || k === "foam" || k === "petal")
      b.vy *= k === "draft" ? 1.44 : k === "foam" ? 1.27 : 1.13;

    if (k === "seesaw") b.vx = offset * c.speed;
    if (k === "crumble" || k === "split" || (k === "balloon" && hit.uses >= 2))
      hit.age = 0;
  }
  return hit;
}
