import type { Kind } from "./catalog.ts";
export type { Kind } from "./catalog.ts";
export const W = 360,
  H = 680,
  dt = 1 / 120;
export const defaults = {
  gravity: 1200,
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
export type Config = typeof defaults;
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
  return { x, y };
}
export function body() {
  return { x: 180, y: 0, vx: 0, vy: 0, ice: 0, impact: 0 };
}
export function advance(
  b: ReturnType<typeof body>,
  ps: Platform[],
  input: number,
  c: Config,
  ride = false,
) {
  const x = b.x,
    y = b.y;
  if (!ride) {
    b.vx += clamp(
      clamp(input) * c.speed - b.vx,
      (input ? c.accel : c.brake) * dt * (b.ice > 0 ? 0.17 : 1),
    );
    b.x = wrap(x + b.vx * dt);
    b.y += (b.vy - (c.gravity * dt) / 2) * dt;
    b.vy -= c.gravity * dt;
    b.ice = Math.max(0, b.ice - dt);
  }
  let earliest = 2,
    hit: Platform | undefined;
  for (const p of ps) {
    if (p.age >= 0) {
      p.age += dt;
      continue;
    }
    const old = p.x,
      oy = p.y;
    p.clock += dt;
    if (p.kind === "secret" && Math.hypot(diff(p.x - b.x), p.y - b.y) < 116)
      p.visible = true;
    if (p.kind === "grow") p.w = Math.min(136, p.w + c.growth * dt);
    const pos = future(p, c, dt);
    p.x = pos.x;
    p.y = pos.y;
    p.phase += (p.kind === "orbit" ? c.spin : c.move / 36) * dt;
    if (ride || !active(p, c) || b.y >= y || y < oy || b.y > p.y) continue;
    const u = (y - oy) / (y - oy + p.y - b.y || 1);
    if (
      u < earliest &&
      Math.abs(diff(x - old + u * (b.vx * dt - diff(p.x - old)))) <=
        p.w / 2 + 11
    ) {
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
    if (k === "ice") b.ice = c.iceTime;
    if (k === "seesaw") b.vx = offset * c.speed;
    if (k === "crumble" || k === "split" || (k === "balloon" && hit.uses >= 2))
      hit.age = 0;
  }
  return hit;
}
