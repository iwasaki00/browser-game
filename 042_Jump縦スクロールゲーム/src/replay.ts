import { startAt } from "./world.ts";
import { populate } from "./action.ts";
import { Game } from "./stage.ts";
import { dt } from "./physics.ts";
import type { Config } from "./physics.ts";
export const policies = [
  "安全",
  "特殊",
  "最大高度",
  "最大コンボ",
  "コイン",
  "星座",
  "生還",
  "合体",
  "世界",
  "生物",
  "浮島",
  "必殺技",
  "イベント",
];
export type Clip = {
  version: 4;
  seed: number;
  policy: string;
  state: string;
  inputs: number[];
  name: string;
  at: number;
  weight: number;
  end: string;
};
export const digest = (g: Game) =>
  JSON.stringify([
    g.b,
    g.peak,
    g.bonus,
    g.stage.seed,
    g.landings,
    g.a.coins,
    g.a.techniques,
    g.a.fusions,
    g.a.fever,
    g.a.serial,
    g.sky.id,
    g.sky.history,
    g.sky.serial,
  ]);
import { mark, probe } from "./probe.ts";
export class Recorder {
  frames: { state: string; inputs: number[] }[] = [];
  clips: Clip[] = [];
  pending?: Clip;
  serial = 0;
  begin(g: Game) {
    if (!this.frames.length || this.frames.at(-1)!.inputs.length >= 60) {
      mark("snapshot");
      const state = g.snapshot();
      if (probe.enabled) probe.bytes += state.length;
      mark("highlight");
      this.frames.push({ state, inputs: [] });
      if (this.frames.length > 5) this.frames.shift();
    }
  }
  end(g: Game, input: number) {
    for (const f of this.frames) f.inputs.push(input);
    if (this.pending) this.pending.inputs.push(input);
    if (g.a.serial !== this.serial) {
      for (const e of g.a.events)
        if (
          e.id > this.serial &&
          (!this.pending || e.weight > this.pending.weight)
        ) {
          const f = this.frames[0];
          this.pending = {
            version: 4,
            seed: g.a.seed,
            policy: g.usedCPU ? policies[g.policy] : "手動",
            state: f.state,
            inputs: f.inputs.slice(),
            name: e.name,
            at: e.time,
            weight: e.weight,
            end: "",
          };
        }
      this.serial = g.a.serial;
    }
    if (g.over || (this.pending && g.time - this.pending.at >= 1.2))
      this.flush(g);
  }
  flush(g: Game) {
    const p = this.pending;
    if (!p) return;
    p.end = digest(g);
    this.pending = undefined;
    if (JSON.stringify(p).length > 80000) return;
    this.clips.push(p);
    this.clips.sort((x, y) => y.weight - x.weight || y.at - x.at);
    this.clips.length = Math.min(this.clips.length, 4);
  }
}
export function replay(clip: Clip) {
  if (clip.version !== 4) throw Error("非対応の物理バージョン");
  const g = Game.restore(clip.state);
  for (const u of clip.inputs) g.step(u, clip.policy !== "手動");
  return g;
}
export function discover(
  c: Config,
  seed: number,
  policy: number,
  seconds = 20,
  startingZone = -1,
  startingHeight = 0,
) {
  const g = new Game({ ...c }, seed),
    rec = new Recorder();
  if (startingZone >= 0) {
    startAt(g, startingZone, startingHeight);
    populate(g);
  }
  g.policy = policy;
  let repeat = 0,
    old = 9,
    height = g.peak,
    peak = 0;
  const moves = new Set<number>(),
    rare = new Set<string>();
  for (let i = 0; i < seconds / dt && !g.over; i++) {
    rec.begin(g);
    const u = g.cpu(),
      m = Math.round(2 * u);
    moves.add(m);
    if (old === m) repeat++;
    old = m;
    const hit = g.step(u, true);
    rec.end(g, u);
    if (hit && new Set(g.a.series).size === 5) rare.add(g.a.series.join("/"));
    if (!(i % 120)) {
      peak = Math.max(peak, g.peak - height);
      height = g.peak;
    }
  }
  rec.flush(g);
  const ratio = repeat / Math.max(1, g.a.tick),
    fusion = g.a.fusions.filter(Boolean).length,
    tech = g.a.techniques.filter(Boolean).length;
  const score = Math.round(
    ([
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      g.sky.visits,
      g.sky.log.filter((e) => e.key.startsWith("actor")).length,
      g.sky.log.filter((e) => e.key.startsWith("island")).length,
      tech,
      g.sky.cycles,
    ][policy] || 0) *
      12 +
      g.maxCombo * 2 +
      peak / 100 +
      rare.size * 2 +
      fusion * 14 +
      tech * 18 +
      g.saves * 10 +
      moves.size * 2 -
      ratio * 8,
  );
  const reason =
    "連鎖" +
    g.maxCombo +
    " / 1秒上昇" +
    Math.round(peak) +
    "px / 異種列" +
    rare.size +
    " / 合体" +
    fusion +
    " / 技" +
    tech +
    " / 生還" +
    g.saves +
    " / 入力" +
    moves.size +
    "種 / 反復" +
    Math.round(ratio * 100) +
    "%";
  return {
    seed,
    world: g.sky.id,
    policy,
    score,
    reason,
    clip: rec.clips[0],
    time: g.time,
    over: g.over,
    tech: g.a.techniques,
    fusions: g.a.fusions,
    coins: g.a.coins,
    links: g.a.complete,
  };
}
