import { probe, mark } from "./probe.ts";
import { Game, platform } from "./stage.ts";
import { type Recorder, digest, policies } from "./replay.ts";
import { rendering, tileCount } from "./scenery.ts";
import { spriteCount } from "./sprites.ts";
import { soundCounts } from "./sound.ts";
import { change, beast, worlds } from "./world.ts";
import { mark as event } from "./action.ts";
import { journey } from "./village-save.ts";
import { collectEntries } from "./world-lab.ts";
import { download } from "./archive.ts";

const $ = (id: string) => document.getElementById(id)!;
const modes: Record<string, string> = {
  profile: "標準LAB",
  records: "模擬記録あり",
  "no-log": "模擬旅路なし",
  "no-save": "模擬保存なし",
  fixed: "一定区間を反復",
  "no-bg": "背景なし",
  "no-fx": "演出を省略",
  "no-audio": "音なし",
  "no-highlight": "ハイライトなし",
  "no-snapshot": "記録全体なし",
  "no-ui": "既存パネル更新なし",
  stress: "STRESS LAB",
};
export const performancePanel = `<details id="perf"><summary>PERFORMANCE LAB</summary>
<select id="perfMode" aria-label="比較条件">${Object.entries(modes)
  .map(([key, name]) => '<option value="' + key + '">' + name + "</option>")
  .join("")}</select>
<button id="measure">計測開始</button><button id="endMeasure">終了</button>
<div><button id="capturePerf">入力録画</button><button id="playPerf">再生</button><button id="exportPerf">JSON</button></div>
<label><input type="checkbox" id="comparePerf">選択中の条件・画質で再生</label>
<output id="perfState">詳細計測 OFF</output>
<div id="perfTabs"><button data-tab="0" aria-pressed="true">FPS</button><button data-tab="1">OBJECT MONITOR</button><button data-tab="2">FRAME ANALYZER</button></div>
<pre id="perfView"></pre></details>`;
type Point = { y: number };
type Pool = {
  live: number;
  peak: number;
  inside: number;
  oldest: number;
  born: number;
  gone: number;
  addRate: number;
  dropRate: number;
};
function reset() {
  return {
    frames: 0,
    steps: 0,
    elapsed: 0,
    total: 0,
    max: 0,
    missed: 0,
    long: 0,
    catchUp: 0,
    checks: 0,
    crossings: 0,
    candidates: 0,
    predictions: 0,
    snapshotChars: 0,
    peak: 0,
    costs: {} as Record<string, number>,
    objects: {} as Record<string, Pool>,
    audioPeak: 0,
  };
}
let stats = reset(),
  frames: number[] = [],
  current: Record<string, unknown> = {},
  spikes: Record<string, unknown>[] = [],
  samples: Record<string, unknown>[] = [],
  tab = 0,
  last = 0,
  seen = new Map<string, Map<Point, number>>(),
  previous: Record<string, number[]> = {},
  lastRate = 0,
  origin = "",
  startHeight = 0,
  tape = {
    state: "",
    inputs: [] as number[],
    cpu: [] as boolean[],
    policy: [] as number[],
    quality: 1,
    mode: "profile",
    end: "",
  },
  recording = false,
  cursor = -1,
  status = "";
const rounded = (n: number) => +n.toFixed(3);
function track(name: string, items: Point[], cam: number) {
  const old = seen.get(name) || new Map<Point, number>(),
    next = new Map<Point, number>();
  const o = (stats.objects[name] ??= {
    live: 0,
    inside: 0,
    oldest: 0,
    born: 0,
    gone: 0,
    peak: 0,
    addRate: 0,
    dropRate: 0,
  });
  o.live = items.length;
  o.inside = o.oldest = 0;
  o.peak = Math.max(o.peak, o.live);
  for (const item of items) {
    const since = old.get(item);
    if (since === undefined) o.born++;
    next.set(item, since ?? stats.elapsed);
    old.delete(item);
    if (item.y >= cam - 100 && item.y <= cam + 580) o.inside++;
    o.oldest = Math.max(
      o.oldest,
      Math.floor((stats.elapsed - (since ?? stats.elapsed)) / 1000),
    );
  }
  o.gone += old.size;
  seen.set(name, next);
  if (stats.elapsed - lastRate >= 1000) {
    const [a, b] = previous[name] || [0, 0],
      k = 1000 / (stats.elapsed - lastRate);
    o.addRate = rounded((o.born - a) * k);
    o.dropRate = rounded((o.gone - b) * k);
    previous[name] = [o.born, o.gone];
  }
}
function saveSize() {
  try {
    return [
      "jump-infinity.best.1",
      "jump-infinity.v2",
      "ji3.profile",
      "ji4.options",
      "ji4.museum",
      "ji4.branches",
      "ji5.village",
      "ji5.village.previous",
    ].reduce((n, k) => n + (localStorage.getItem(k)?.length || 0), 0);
  } catch {
    return null;
  }
}
let shadow: ReturnType<typeof journey> | undefined,
  entries = {},
  serial = 0;
export function simulateRecords(g: Game) {
  if (!shadow || serial === g.sky.serial) return;
  collectEntries(g, serial, entries, (key, h) => {
    if (probe.mode === "no-log") return;
    mark("journey");
    shadow!.log(key, h);
    mark("discovery");
  });
  serial = g.sky.serial;
  if (probe.mode !== "no-save") {
    mark("save");
    try {
      sessionStorage.setItem("ji.perf.mock", JSON.stringify(entries));
    } catch {
      status = "模擬保存失敗";
    }
  }
}
let originTime = 0;
let chars: number | null = null;
export function stopProbe(clear = false) {
  if (recording) recording = false;
  if (typeof document !== "undefined" && $("perfState"))
    $("perfState").textContent = "詳細計測 OFF";
  if (shadow) {
    try {
      sessionStorage.removeItem("ji.perf.mock");
    } catch {}
  }
  shadow = undefined;
  entries = {};
  cursor = -1;
  probe.enabled = false;
  probe.mode = "base";
  seen.clear();
  if (clear) {
    tape = {
      state: "",
      inputs: [],
      policy: [],
      cpu: [],
      quality: 1,
      mode: "profile",
      end: "",
    };
    origin = "";
    spikes = [];
    samples = [];
    current = {};
    stats = reset();
  }
}
function run(g: Game, mode: string) {
  stopProbe();
  if (!Object.hasOwn(modes, mode)) return;
  stats = reset();
  frames = [];
  current = {};
  spikes = [];
  samples = [];
  last = lastRate = 0;
  previous = {};
  chars = saveSize();
  if (["records", "no-log", "no-save"].includes(mode)) {
    shadow = journey(g);
    serial = 0;
  }
  originTime = g.time;
  origin = g.snapshot();
  startHeight = g.score;
  status = "";
  probe.mode = mode;
  probe.enabled = true;
}
export function beforeStep(g: Game, auto: boolean, input: () => number) {
  if (cursor >= 0) {
    mark("input");
    g.policy = tape.policy[cursor];
    return { u: tape.inputs[cursor], cpu: tape.cpu[cursor++] };
  }
  const u = input();
  if (recording) {
    tape.inputs.push(u);
    tape.cpu.push(auto);
    tape.policy.push(g.policy);
  }
  return { u, cpu: auto };
}
export function afterStep(g: Game) {
  if (recording) {
    tape.end = digest(g);
    if (tape.inputs.length >= 72000 || g.over) recording = false;
  }
  if (cursor >= 0 && cursor >= tape.inputs.length) {
    status = digest(g) === tape.end ? "再現一致" : "再現差あり";
    cursor = -1;
    return true;
  }
  return false;
}
export function repeat(g: Game) {
  if (probe.mode === "fixed" && (g.over || g.time - originTime >= 6))
    return Game.restore(origin);
}
export function stress(g: Game) {
  for (let i = 0; i < 80; i++)
    g.stage.add(
      platform((i * 47) % 360, g.cam + 25 + i * 7, 38, "normal", false),
    );
  for (let i = 0; i < 24; i++)
    g.sky.enemies.push({
      id: i % 3,
      x: (i * 57) % 360,
      y: g.cam + i * 23,
      ox: (i * 57) % 360,
      oy: g.cam + i * 23,
      age: 0,
      warn: 1,
    });
  g.a.groups.push({
    id: 12345,
    type: 0,
    coins: Array.from({ length: 240 }, (_, i) => ({
      x: (i * 67) % 360,
      y: g.cam + ((i * 19) % 540),
    })),
  });
  g.a.fever = 2;
  g.a.finish = g.time + 8;
  g.rocketLeft = 2800;
  beast(g, 0, 180, g.cam + 350);
}
export function stressTick(g: Game) {
  if (g.a.tick % 60 === 0 && g.a.tick <= 1200) {
    change(g, (g.sky.id + 1) % worlds.length);
    event(g, "STRESS", 5);
  }
}
export function finishFrame(
  g: Game,
  r: Recorder,
  dt: number,
  backlog: number,
  routes: number,
) {
  mark("monitor");
  const a = g.a,
    s = g.sky,
    m = stats;
  m.frames++;
  m.elapsed += dt;
  m.max = Math.max(m.max, dt);
  m.steps += probe.steps;
  m.checks += probe.checks;
  m.crossings += probe.crossings;
  m.candidates += probe.candidates;
  m.predictions += probe.predictions;
  m.snapshotChars += probe.bytes;
  m.missed += Math.max(0, Math.round(dt / 16.667) - 1);
  if (dt >= 50) m.long++;
  if (probe.steps > 4) m.catchUp++;
  for (const [k, v] of Object.entries(probe.costs)) {
    m.costs[k] = (m.costs[k] || 0) + v;
    m.total += v;
  }
  frames.push(dt);
  if (frames.length > 300) frames.shift();
  track("足場", g.stage.ps, g.cam);
  track("敵", s.enemies, g.cam);
  track("アイテム", a.drops, g.cam);
  track(
    "コイン",
    a.groups.flatMap((x) => x.coins),
    g.cam,
  );
  track(
    "巨大生物",
    g.stage.ps.filter((p) => p.actor !== undefined),
    g.cam,
  );
  track("障害物", a.hazards, g.cam);
  track("残像", a.trail, g.cam);
  if (m.elapsed - lastRate >= 1000) lastRate = m.elapsed;
  const audio = soundCounts();
  m.audioPeak = Math.max(m.audioPeak, audio.connectedPairs);
  const held = Object.entries(m.objects).reduce(
    (v, [k, o]) => v + (k === "巨大生物" ? 0 : o.live),
    0,
  );
  m.peak = Math.max(m.peak, held);
  const tick = last === 0 || m.elapsed - last >= 1000;
  if (
    !tick &&
    dt < 25 &&
    performance.now() - probe.at < 25 &&
    Object.values(probe.costs).reduce((a, b) => a + b, 0) < 25
  )
    return;
  const sorted = frames.slice().sort((a, b) => a - b),
    q = (x: number) => rounded(sorted[Math.floor(sorted.length * x)]);
  const row = {
    stepCount: m.steps,
    checks: probe.checks,
    crossings: probe.crossings,
    candidates: probe.candidates,
    predictions: probe.predictions,
    snapshotChars: probe.bytes,
    drawMs: rounded(
      ["background", "platforms", "character", "effects"].reduce(
        (n, k) => n + (probe.costs[k] || 0),
        0,
      ),
    ),
    frameMs: rounded(Object.values(probe.costs).reduce((a, b) => a + b, 0)),
    version: "0.6.0",
    at: new Date().toISOString(),
    time: rounded(g.time),
    seed: g.a.seed,
    startHeight,
    height: g.score,
    world: s.id,
    policy: g.policy,
    mode: probe.mode,
    quality: rendering.quality,
    level: rendering.level,
    event: s.event,
    action: a.events.at(-1)?.name,
    fps: rounded((1000 * m.frames) / m.elapsed),
    interval: rounded(dt),
    mean: rounded(m.elapsed / m.frames),
    max: rounded(m.max),
    p50: q(0.5),
    p95: q(0.95),
    p99: q(0.99),
    steps: probe.steps,
    backlog: rounded(backlog * 1000),
    discarded: rounded(Math.max(0, dt - 80)),
    costs: { ...probe.costs },
    held,
    audio,
    platforms: g.stage.count,
    objects: structuredClone(m.objects),
    effects: Object.keys(a.effects).length,
    particles: probe.particles,
    events: a.events.length,
    clips: r.clips.length,
    snapshots: r.frames.length,
    pending: !!r.pending,
    inputs: [...r.frames, ...r.clips, ...(r.pending ? [r.pending] : [])].reduce(
      (n, f) => n + f.inputs.length,
      0,
    ),
    music: a.music.length,
    notes: g.notes.length,
    routes,
    worldHistory: s.history.length,
    log: s.log.length,
    chars,
    tiles: tileCount(),
    tileBytes: tileCount() * 360 * 680 * 4,
    sprites: spriteCount(),
    heap:
      (performance as Performance & { memory?: { usedJSHeapSize: number } })
        .memory?.usedJSHeapSize ?? null,
  };
  if (dt >= 25 || row.frameMs >= 25) {
    spikes.push(row);
    if (spikes.length > 60) spikes.shift();
  }
  if (!tick) return;
  last = m.elapsed;
  current = row;
  samples.push({ ...row, aggregate: { ...m.costs } });
  if (samples.length > 620) samples.shift();
  if (!$("perf")?.hasAttribute("open")) return;
  const fmt = (n: number) => n.toFixed(2);
  $("perfState").textContent =
    modes[probe.mode] +
    " · " +
    (recording
      ? "録画 " + tape.inputs.length
      : cursor >= 0
        ? "再生 " + cursor
        : status || "計測中");
  const recent = spikes.at(-1);
  const texts = [
    `PERFORMANCE LAB  /  ${row.height} m
${fmt(row.fps)} FPS   W${s.id}   ${policies[g.policy]}
処理 ${row.frameMs}  描画 ${row.drawMs} ms
間隔 ${fmt(dt)}  平均 ${fmt(row.mean)}  最大 ${fmt(m.max)} ms
P50 / 95 / 99   ${row.p50} / ${row.p95} / ${row.p99}
落ち推定 ${m.missed}  50ms以上 ${m.long}
物理 ${row.steps} 回  残り ${row.backlog} ms
追いつき>4  ${m.catchUp}  接触 ${m.crossings}/${m.checks}
累積 ms → 平均 ms/描画
${Object.entries(m.costs)
  .map(([k, v]) => k.padEnd(12) + fmt(v) + " → " + (v / m.frames).toFixed(3))
  .join("\n")}`,
    `OBJECT MONITOR   現在 ${held} / 最大 ${m.peak}
現在/最大  内/外  累計生成/破棄
${Object.entries(m.objects)
  .map(
    ([n, o]) =>
      n +
      " " +
      o.live +
      "/" +
      o.peak +
      "  " +
      o.inside +
      "/" +
      (o.live - o.inside) +
      "  " +
      o.born +
      "/" +
      o.gone +
      "\n  +" +
      fmt(o.addRate) +
      " −" +
      fmt(o.dropRate) +
      "/s 最長" +
      o.oldest +
      "s" +
      (o.oldest > 30 && o.live > o.inside ? " 要確認" : ""),
  )
  .join("\n")}
効果 ${row.effects}　火花 ${row.particles}　出来事 ${row.events}
録画 ${row.clips}　状態 ${row.snapshots}　入力 ${row.inputs}
演奏 ${row.music}　旅 ${routes}　世界 ${row.worldHistory}
背景 ${row.tiles} (${(row.tileBytes / 1048576).toFixed(1)} MiB)　画像 ${row.sprites}　音キャッシュ 0
音源＋Gain ${audio.connectedPairs * 2}  保存 ${chars ?? "—"} 字
JS heap ${row.heap ? fmt(row.heap / 1e6) + " MB" : "取得不可"}`,
    `FRAME ANALYZER   ≥25 ms  ${spikes.length}/60
直近の長い間隔  ms / 高度 / 世界 / 更新数
${spikes
  .slice(-8)
  .reverse()
  .map(
    (x) =>
      x.interval + " ms   " + x.height + " m  W" + x.world + "  ×" + x.steps,
  )
  .join("\n")}
${recent ? JSON.stringify(recent.costs, (k, v) => (typeof v === "number" ? rounded(v) : v), 1) : "しきい値超過なし"}
全項目は JSON に保存`,
  ];
  $("perfView").textContent = texts[tab];
}
export function bindPerformance(
  get: () => Game,
  replace: (g: Game) => void,
  restart: () => void,
) {
  tab = 0;
  const mode = () => ($("perfMode") as HTMLSelectElement).value;
  const launch = (key: string) => {
    if (key === "stress" || probe.mode === "stress") restart();
    if (key === "stress") stress(get());
    run(get(), key);
  };
  $("measure").onclick = () => launch(mode());
  $("endMeasure").onclick = () => {
    const stressed = probe.mode === "stress";
    stopProbe();
    if (stressed) restart();
    $("perfState").textContent = "計測終了";
  };
  $("capturePerf").onclick = () => {
    if (recording) {
      recording = false;
      $("perfState").textContent = "録画終了";
      return;
    }
    launch(mode());
    recording = true;
    tape = {
      state: origin,
      inputs: [],
      policy: [],
      cpu: [],
      quality: rendering.quality,
      mode: probe.mode,
      end: "",
    };
  };
  $("playPerf").onclick = () => {
    if (!tape.inputs.length) {
      $("perfState").textContent = "先に入力録画を開始してください";
      return;
    }
    replace(Game.restore(tape.state));
    const compare =
      ($("comparePerf") as HTMLInputElement).checked &&
      !["stress", "fixed"].includes(tape.mode) &&
      !["stress", "fixed"].includes(mode());
    if (!compare) rendering.quality = tape.quality;
    ($("quality") as HTMLSelectElement).value = String(rendering.quality);
    run(get(), compare ? mode() : tape.mode);
    cursor = 0;
  };
  $("perfTabs").onclick = (e) => {
    const t = (e.target as HTMLElement).dataset.tab;
    if (t !== undefined) {
      tab = Number(t);
      last = 0;
      $("perfTabs")
        .querySelectorAll("button")
        .forEach((b) =>
          b.setAttribute("aria-pressed", String(b.dataset.tab === t)),
        );
    }
  };
  const read = () => ({
    stats,
    current,
    status,
    recording,
    cursor,
    height: get().score,
    state: digest(get()),
    inputs: tape.inputs.length,
  });
  Object.assign(window, { perfTest: launch, perfRead: read });
  $("exportPerf").onclick = () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ ...read(), origin, samples, spikes, tape })], {
        type: "application/json",
      }),
    );
    download("jump-performance.json", url);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
}
