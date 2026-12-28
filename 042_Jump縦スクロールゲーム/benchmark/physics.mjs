import { Game } from "../src/stage.ts";
import { Recorder, policies, digest } from "../src/replay.ts";
import { defaults, dt } from "../src/physics.ts";
import { probe, beginFrame, mark } from "../src/probe.ts";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
assert.equal(dt, 1 / 120);
const profile = [];
probe.enabled = true;
const totals = () => ({
  ms: 0,
  peak: 0,
  snapshot: 0,
  inputs: 0,
  frames: 0,
  clips: 0,
  candidates: 0,
  predictions: 0,
  checks: 0,
  costs: {},
});
function run(policy, limit, inputs, record = true) {
  const g = new Game({ ...defaults }, 42),
    rec = new Recorder(),
    u = [],
    chunks = [];
  g.policy = policy;
  let a = totals(),
    start = performance.now();
  for (let i = 0; i < limit && !g.over; i++) {
    beginFrame();
    mark("highlight");
    if (record) rec.begin(g);
    mark(inputs ? "read" : "cpu");
    const v = inputs ? inputs[i] : g.cpu();
    mark("physics");
    g.step(v, true);
    mark("highlight");
    if (record) rec.end(g, v);
    mark("done");
    u.push(v);
    a.peak = Math.max(a.peak, g.stage.ps.length);
    a.frames = Math.max(a.frames, rec.frames.length);
    a.clips = Math.max(a.clips, rec.clips.length);
    a.inputs = Math.max(
      a.inputs,
      rec.frames.reduce((s, n) => s + n.inputs.length, 0),
    );
    a.snapshot = Math.max(a.snapshot, probe.bytes);
    for (const k of ["candidates", "predictions", "checks"]) a[k] += probe[k];
    for (const [k, n] of Object.entries(probe.costs))
      a.costs[k] = (a.costs[k] || 0) + n;
    if (i % 7200 === 7199 || g.over || i === limit - 1) {
      a.ms = performance.now() - start;
      chunks.push({
        ...a,
        steps: i + 1,
        world: g.sky.id,
        height: g.score,
        groups: g.a.groups.length,
        platforms: g.stage.ps.length,
        generated: g.stage.count,
      });
      start = performance.now();
      a = totals();
    }
  }
  return { u, chunks, end: digest(g) };
}
run(0, 3600);
for (let i = 0; i < 13; i++) {
  const live = run(i, i ? 3600 : 72000);
  const replay = run(i, live.u.length, live.u);
  assert.equal(live.end, replay.end);
  profile.push({
    policy: i,
    name: policies[i],
    n: live.u.length,
    live: live.chunks,
    replay: replay.chunks,
    end: live.end,
  });
  if (!i) {
    const no = run(0, 72000, live.u, false);
    assert.equal(no.end, live.end);
    writeFileSync("benchmark/inputs.json", JSON.stringify(live.u));
    profile[0].noRecorder = no.chunks;
  }
}
writeFileSync("benchmark/physics.json", JSON.stringify(profile, null, 2));
console.log(profile.map((x) => [x.name, x.n, x.live.at(-1).height]));
