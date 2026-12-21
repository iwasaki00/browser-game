import "./style.css";
import { type Logic, replay } from "./logic.ts";
import { difficulty, evaluate, levels, weights, policy } from "./quality.ts";
import {
  enumerate,
  variants,
  norm,
  rotate,
  key,
  x,
  y,
  type Cells,
} from "./geometry.ts";
import {
  defaults,
  modes,
  allModes,
  hybrid,
  mutations,
  expose,
  type Problem,
  type Config,
  type Mode,
} from "./generator.ts";
import { summary, type Row } from "./stats.ts";
const $ = (id: string) => document.getElementById(id)!;
const on = (id: string, f: () => void) => ($(id).onclick = f);
const put = (id: string, html: string) => ($(id).innerHTML = html);
const say = (s = "") => ($("notice").textContent = s);
const input = (id: string) => $(id) as HTMLInputElement;
const num = (id: string) => Number(input(id).value);
const btn = (id: string, label: string, primary = false) =>
  '<button type="button" id="' +
  id +
  '" class="' +
  (primary ? "primary" : "") +
  '">' +
  label +
  "</button>";
const field = (id: string, label: string, content: string) =>
  "<label>" + label + content.replace(">", ' id="' + id + '">') + "</label>";
const number = (
  id: string,
  label: string,
  value: number,
  min = 1,
  max = 4294967295,
  step = 1,
) =>
  field(
    id,
    label,
    '<input required type="number" min="' +
      min +
      '" max="' +
      max +
      '" step="' +
      step +
      '" value="' +
      value +
      '">',
  );
const select = (
  id: string,
  label: string,
  values: readonly (number | string)[],
  value: number | string,
) =>
  field(
    id,
    label,
    "<select>" +
      values
        .map(
          (v) =>
            "<option " +
            (v === value ? "selected" : "") +
            ">" +
            v +
            "</option>",
        )
        .join("") +
      "</select>",
  );
const check = (id: string, label: string) =>
  '<label class="check"><input type="checkbox" checked id="' +
  id +
  '">' +
  label +
  "</label>";
const sizes = [2, 3, 4, 5, 6, 7, 8],
  lib = enumerate();
const targets = levels.slice(0, 5);
const pages = [
  "play",
  "gen",
  "solver",
  "batch",
  "library",
  "logic",
  "quality",
  "ranking",
  "difficulty",
  "evolution",
  "bank4",
  "structure",
  "hintLab",
  "analytics",
  "dualLab",
];
const nav = document.querySelector("nav")!;
nav.innerHTML = [
  "PLAY",
  "GENERATOR",
  "SOLVER",
  "BATCH TEST",
  "SHAPE LIBRARY",
  "LOGIC LAB",
  "QUALITY LAB",
  "SHAPE RANKING",
  "DIFFICULTY LAB",
  "EVOLUTION LAB",
  "PUZZLE BANK",
  "STRUCTURE LAB",
  "HINT LAB",
  "PLAYER ANALYTICS",
  "DUAL SHAPE LAB",
]
  .map((t, i) => btn("tab" + i, t))
  .join("");
function tab(n: number) {
  $("tab" + n).scrollIntoView({ inline: "nearest", block: "nearest" });
  pages.forEach((id, i) => {
    $(id).hidden = i !== n;
    $("tab" + i).classList.toggle("active", i === n);
  });
  pause();
  if (n !== 0) {
    debugPlay = true;
    if (recording && !recording.end) recording.debug = true;
  }
  leave(n !== 0 || document.hidden);
  if(n===14) void import("./dualLab.ts").then(m=>m.openDual($("dualLab")));
  else if (n >= 12) lab5(n, problem, grid, download);
  else if (n >= 10) void lab4(n, grid, () => problem, sendCandidate, say);
  if (n === 7) void ranking();
  if (n === 0) play();
  if (n === 2) solver();
  window.scrollTo(0, 0);
}
pages.forEach((_, i) => on("tab" + i, () => tab(i)));
function grid(a: Cells, parts: Cells[] = [], mini = false, diff: Cells = []) {
  const w = Math.max(...a.map(x)) + 1,
    h = Math.max(...a.map(y)) + 1;
  return (
    '<div class="' +
    (mini ? "mini" : "grid") +
    '" style="--w:' +
    w +
    ";--h:" +
    h +
    '">' +
    a
      .map((p) => {
        const i = (parts as Cells[]).findIndex((b) => b.includes(p));
        const color = mini
          ? "#29d9b4"
          : i < 0
            ? ""
            : "hsl(" + ((i * 137 + 165) % 360) + " 71% 69%)";
        return (
          '<span data-p="' +
          p +
          '" class="' +
          (diff.includes(p) ? "mark" : "") +
          '" style="grid-area:' +
          (y(p) + 1) +
          "/" +
          (x(p) + 1) +
          ";background-color:" +
          color +
          '"></span>'
        );
      })
      .join("") +
    "</div>"
  );
}
const board = (a: Cells, b: Cells[] = [], d: Cells = []) =>
  '<div class="board">' + grid(a, b, false, d) + "</div>";
let problem: Problem | undefined, current: Problem | undefined;
let workers: Worker[] = [];
function stop(message = "CANCELLED ・ 処理を中止しました") {
  for (const w of workers) w.terminate();
  workers = [];
  say(message);
  document
    .querySelectorAll<HTMLButtonElement>(".stop")
    .forEach((b) => (b.disabled = true));
}
function start(message: string) {
  if (workers.length) {
    say("処理中です。実行中の処理を中止してから開始してください。");
    return false;
  }
  say(message);
  document
    .querySelectorAll<HTMLButtonElement>(".stop")
    .forEach((b) => (b.disabled = false));
  return true;
}
function worker(done: (v: any, w: Worker) => void) {
  const w = new Worker(new URL("./worker.ts", import.meta.url), {
    type: "module",
  });
  workers.push(w);
  w.onmessage = ({ data }) => {
    if (!workers.includes(w)) return;
    if (data.progress) {
      say(data.progress);
      return;
    }
    if (data.error) stop("ERROR " + data.error);
    else done(data.value, w);
  };
  w.onerror = (e) => stop("ERROR " + e.message);
  return w;
}
const cancel = '<button type="button" class="stop" disabled>中止</button>';
document.addEventListener("click", (e) => {
  if ((e.target as Element).matches(".stop")) {
    stop();
    if (plan && rows.length) {
      report((plan as { total: number }).total);
      checkpoint();
    }
  }
});
function download(name: string, data: unknown) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(
      [typeof data === "string" ? data : JSON.stringify(data, null, 2)],
      { type: typeof data === "string" ? "text/csv" : "application/json" },
    ),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
let parts: Cells[] = [],
  past: Cells[][] = [],
  future: Cells[][] = [],
  selected: Cells = [],
  reveal = false;
function transfer(debug = true) {
  leave(true);
  recording = undefined;
  debugPlay = debug;
  seenAnswer = false;
  current = problem;
  parts = [];
  past = [];
  future = [];
  selected = [];
  reveal = false;
  tab(0);
}
function play() {
  if (!current) return put("play", "盤面を準備中…");
  const p = current;
  const c = p.config;
  put(
    "play",
    '<div class="heading"><h1>図形敷き詰めパズル</h1><code>' +
      c.mode +
      " &nbsp; / &nbsp; SEED " +
      c.seed +
      "</code></div>" +
      '<div class="layout"><div class="panel stage"><div class="line"><b>BOARD &nbsp; ' +
      p.quality.w +
      " × " +
      p.quality.h +
      '</b><strong id="progress"></strong></div><div id="surface">' +
      board(p.cells) +
      '</div><div id="hint" role="status"></div></div>' +
      '<aside class="panel"><h3>TARGET SHAPE</h3><div class="target">' +
      grid(p.shape, [], true) +
      "<strong>× " +
      c.count +
      "</strong></div><p>" +
      p.shape.length +
      " マス　回転 " +
      (p.r ? "可" : "不可") +
      "　反転 " +
      (p.f ? "可" : "不可") +
      '</p><hr><p>タップまたはドラッグでマスを選択。見本と同じ形になると確定します。配置済みの領域はタップで削除できます。</p><div class="actions">' +
      btn("undo", "↶ 戻す") +
      btn("redo", "↷ 進む") +
      btn("clear", "リセット") +
      btn("answer", "正解表示") +
      "</div>" +
      btn("next", "次の問題を生成 →", true) +
      '<div id="record"></div></aside></div>',
  );
  const surface = $("surface"),
    tiles = surface.querySelectorAll<HTMLElement>("[data-p]");
  const forms = variants(p.shape, p.r, p.f).map(String);
  function draw(message = "") {
    const show = reveal ? p.parts : parts;
    for (const t of tiles) {
      const q = Number(t.dataset.p),
        i = show.findIndex((a) => a.includes(q));
      t.style.backgroundColor = selected.includes(q)
        ? "#ffca65"
        : i < 0
          ? ""
          : "hsl(" + ((i * 137 + 165) % 360) + " 71% 69%)";
    }
    $("progress").textContent = parts.length + " / " + c.count + " 領域";
    $("hint").textContent = reveal
      ? "生成時の正解を表示中"
      : parts.length === c.count
        ? "完成！ すべてのマスを埋めました"
        : message ||
          "選択中　" + selected.length + " / " + p.shape.length + " マス";
    $("answer").textContent = reveal ? "プレイに戻る" : "正解表示";
    input("undo").disabled = !past.length || reveal;
    input("redo").disabled = !future.length || reveal;
  }
  function commit(next: Cells[], reset = false) {
    const old = parts.length;
    past.push(parts);
    parts = next;
    future = [];
    selected = [];
    eventLog(
      next.length > old ? "confirmed" : reset ? "reset" : "deleted",
      next.length > old ? next.at(-1) : undefined,
    );
    draw();
  }
  let pointer = -1,
    visited = new Set<number>(),
    erase = false;
  function pick(e: PointerEvent, first = false) {
    const el = document.elementFromPoint(
      e.clientX,
      e.clientY,
    ) as HTMLElement | null;
    if (!el || !surface.contains(el) || !el.dataset.p) return;
    const q = Number(el.dataset.p);
    if (visited.has(q)) return;
    visited.add(q);
    const owner = parts.find((a) => a.includes(q));
    if (owner) {
      if (first) {
        commit(parts.filter((a) => a !== owner));
        pointer = -1;
      }
      return;
    }
    if (first) erase = selected.includes(q);
    if (erase) selected = selected.filter((a) => a !== q);
    else if (!selected.includes(q)) selected.push(q);
    if (selected.length === p.shape.length) {
      pointer = -1;
      if (forms.includes(String(norm(selected)))) commit([...parts, selected]);
      else {
        selected = [];
        eventLog("invalid");
        draw("見本と異なる形です。選び直してください");
      }
    } else draw();
  }
  surface.oncontextmenu = (e) => e.preventDefault();
  surface.onpointerdown = (e) => {
    if (reveal || !e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    surface.setPointerCapture(e.pointerId);
    pointer = e.pointerId;
    visited = new Set();
    erase = false;
    pick(e, true);
  };
  surface.onpointermove = (e) => {
    if (pointer === e.pointerId) pick(e);
  };
  surface.onpointerup = surface.onpointercancel = () => {
    pointer = -1;
  };
  on("undo", () => {
    future.push(parts);
    parts = past.pop()!;
    eventLog("undo");
    selected = [];
    draw();
  });
  on("redo", () => {
    past.push(parts);
    parts = future.pop()!;
    eventLog("redo");
    selected = [];
    draw();
  });
  on("clear", () => {
    reveal = false;
    commit([], true);
  });
  on("answer", () => {
    selected = [];
    reveal = !reveal;
    if (reveal) eventLog("answer");
    draw();
  });
  recordControls();
  on("next", () => generate({ ...c, seed: (c.seed + 1) >>> 0 }, true));
  draw();
}

put(
  "config",
  '<h2>問題生成</h2><div class="fields">' +
    select("size", "図形サイズ", sizes, 6) +
    '<div id="pick"></div><div id="sample"></div>' +
    number("count", "図形数", 8, 2, 40) +
    select("mode", "生成方式", allModes, "COMPACT") +
    number("seed", "シード", defaults.seed, 0) +
    number("width", "最大幅", 40, 1, 160) +
    number("height", "最大高さ", 40, 1, 160) +
    number("ratio", "目標 幅 / 高さ", 1, 0.01, 160, 0.01) +
    number("attempts", "最大試行数", 10, 1, 1000) +
    number("budget", "生成上限 ms", 3000, 1, 60000) +
    check("r", "回転") +
    check("f", "反転") +
    check("unique", "一意解のみ") +
    "</div><p>探索上限は SOLVER と共通です。</p>" +
    "<details><summary>HYBRID ・ MUTATION 設定</summary><p>初期図形8個の HYBRID は標準設定で一意解が 0 / 1,000 件でした。下の試験設定では別途 29 / 100 件でした。複数解の観察には「一意解のみ」を解除してください。</p>" +
    btn("tune", "試験設定を適用") +
    btn("standard", "標準の重みに戻す") +
    '<div class="fields">' +
    select(
      "preset",
      "自動調整の実測候補",
      ["手動", "BEGINNER", "NORMAL", "HARD", "VISUAL"],
      "手動",
    ) +
    select("parentMode", "親の生成方式", modes, "RANDOM") +
    select("mutation", "変異", mutations, "AUTO") +
    Object.entries(hybrid)
      .map(([k, v]) =>
        number("hy" + k, k, v, 0, 100, 0.1).replace('step="0.1"', 'step="any"'),
      )
      .join("") +
    '</div></details><div class="row">' +
    btn("make", "生成・検証", true) +
    btn("random", "ランダム生成") +
    cancel +
    "</div>",
);
function setWeights(values: typeof hybrid) {
  for (const [k, v] of Object.entries(values))
    input("hy" + k).value = String(v);
}
on("tune", () =>
  setWeights({ ...hybrid, noise: 8, density: 2, tips: 0, holes: 0 }),
);
on("standard", () => {
  input("preset").value = "手動";
  setWeights(hybrid);
});
input("preset").onchange = async () => {
  const goal = input("preset").value;
  if (goal === "手動") return;
  try {
    const study = await (
      await fetch(new URL("../results/v3/study.json", import.meta.url))
    ).json();
    const w = study.H.find((a: { goal: string }) => a.goal === goal)
      .validation[1].weights;
    if (goal === input("preset").value) setWeights(w);
  } catch {
    say("調整データの読込に失敗しました");
  }
};
const shape = () => lib[num("size")][num("type") - 1];
function choose(i = 0) {
  put(
    "pick",
    select(
      "type",
      "図形番号",
      lib[num("size")].map((_, j) => j + 1),
      i + 1,
    ),
  );
  input("type").onchange = () => put("sample", grid(shape(), [], true));
  put("sample", grid(shape(), [], true));
}
input("size").onchange = () => choose();
choose(lib[6].indexOf(defaults.shape));
const limits = () => ({ nodes: num("nodes"), ms: num("ms") });
function settings(): Config {
  return {
    hybrid: Object.fromEntries(
      Object.keys(hybrid).map((k) => [k, num("hy" + k)]),
    ) as typeof hybrid,
    parentMode: input("parentMode").value as Config["parentMode"],
    mutation: input("mutation").value as Config["mutation"],
    shape: shape(),
    count: num("count"),
    r: input("r").checked,
    f: input("f").checked,
    mode: input("mode").value as Mode,
    seed: num("seed"),
    width: num("width"),
    height: num("height"),
    ratio: num("ratio"),
    attempts: num("attempts"),
    budget: num("budget"),
    unique: input("unique").checked,
    limit: limits(),
  };
}
function generate(c: Config, toPlay = false) {
  if (!start("生成・検証中…")) return;
  worker(({ problem: p, reason, tries, analysis, axes }) => {
    stop(
      p
        ? ""
        : "生成失敗 ・ " + reason + " / " + tries + " 試行（前の問題を保持）",
    );
    if (!p) return;
    problem = p;
    remember(p, analysis);
    comparison(axes);
    grades.set(p.id, axes.grade);
    if (p.unique) bankHashes.add(p.hash);
    if (bankHashes.size > 5000)
      bankHashes.delete(bankHashes.values().next().value!);
    const m = p.quality;
    put(
      "preview",
      '<div class="panel"><h2>' +
        p.result.status +
        "　<small>" +
        p.config.mode +
        " / SEED " +
        p.config.seed +
        "</small></h2><p>" +
        m.w +
        " × " +
        m.h +
        "　充填率 " +
        (100 * m.density).toFixed(1) +
        "%　外周 " +
        m.perimeter +
        "　穴 " +
        m.holes +
        "　突起 " +
        m.tips +
        "　" +
        tries +
        " 試行　生成 " +
        p.generateMs.toFixed(2) +
        " ms　探索 " +
        p.result.ms.toFixed(2) +
        ' ms</p><div class="pair"><div>問題' +
        board(p.cells) +
        "</div><div>生成時の正解" +
        board(p.cells, p.parts) +
        '</div></div><div class="row">' +
        btn("send", "PLAY で開く", true) +
        btn("inspect", "SOLVER で検証") +
        btn("json", "JSON ↓") +
        "</div></div>",
    );
    on("send", () => transfer());
    on("inspect", () => tab(2));
    on("json", () => download("problem.json", p));
    last = undefined;
    solver();
    if (toPlay) {
      if (!$("play").hidden) transfer(false);
      else if (!current) current = p;
    }
  }).postMessage({ c });
}
function make() {
  if (($("config") as HTMLFormElement).reportValidity() && checkLimits())
    generate(settings());
}
on("make", make);
on("random", () => {
  input("seed").value = String(crypto.getRandomValues(new Uint32Array(1))[0]);
  make();
});
let last: Problem["result"] | undefined;
put(
  "solver",
  '<div class="panel"><h2>完全被覆探索</h2><div class="row">' +
    number("nodes", "探索ノード上限", 100000) +
    number("ms", "探索上限 ms", 500, 1, 60000) +
    btn("search", "探索開始", true) +
    cancel +
    '</div></div><div id="analysis"></div>',
);
function checkLimits() {
  if (!input("nodes").validity.valid || !input("ms").validity.valid) {
    tab(2);
    say("探索上限を確認してください");
    return false;
  }
  return true;
}
on("search", () => {
  if (!problem || !checkLimits() || !start("探索中…")) return;
  worker((value) => {
    last = value;
    stop("");
    solver();
  }).postMessage({ kind: "solve", p: expose(problem), limit: limits() });
});
function solver() {
  const p = problem;
  if (!p) return;
  const a = last ?? p.result;
  const [one, two] = a.answers;
  put(
    "analysis",
    '<div class="panel"><h2>' +
      a.status +
      " <small>" +
      p.config.mode +
      " / SEED " +
      p.config.seed +
      "</small></h2><p>" +
      a.nodes +
      " nodes　" +
      a.backtracks +
      " backtracks　深度 " +
      a.depth +
      "　" +
      a.ms.toFixed(3) +
      " ms<br>初期候補 " +
      a.rows.length +
      "　強制配置 " +
      a.forced +
      '</p><div class="row">' +
      btn("blank", "問題") +
      btn("heat", "候補数") +
      (one ? btn("one", "正解 1") : "") +
      (two ? btn("two", "正解 2") + btn("diff", "別解比較") : "") +
      (a.rows.length ? number("idx", "候補番号", 1, 1, a.rows.length) : "") +
      '</div><div id="view"></div><details><summary>探索ログ（最大300件）</summary><pre>' +
      (a.log.join("\n") || "探索開始で詳細を記録") +
      "</pre></details></div>",
  );
  const show = (b: Cells[] = []) => put("view", board(p.cells, b));
  show();
  on("blank", () => show());
  on("heat", () => {
    show();
    $("view")
      .querySelectorAll("span")
      .forEach((el, i) => (el.textContent = String(a.counts[i])));
  });
  if (a.rows.length)
    input("idx").onfocus = input("idx").oninput = () => {
      if (input("idx").validity.valid) show([a.rows[num("idx") - 1]]);
    };
  if (one) on("one", () => show(one));
  if (two) {
    on("two", () => show(two));
    on("diff", () => {
      const changes = one
        .filter((b) => !two.some((t) => String(t) === String(b)))
        .flat();
      put(
        "view",
        '<p>白枠が異なる領域です。</p><div class="pair">' +
          board(p.cells, one, changes) +
          board(p.cells, two, changes) +
          "</div>",
      );
    });
  }
}

put(
  "bench",
  '<h2>一括生成テスト</h2><div class="fields">' +
    select("methods", "生成方式", ["ALL", "A1〜A6", ...allModes], "ALL") +
    select("bank", "使用図形", ["選択中", "範囲内を巡回"], "選択中") +
    number("lo", "最小サイズ", 2, 2, 8) +
    number("hi", "最大サイズ", 8, 2, 8) +
    number("few", "最小個数", 8, 2, 40) +
    number("many", "最大個数", 8, 2, 40) +
    number("amount", "件数 / 方式", 100, 1, 10000) +
    number("from", "開始シード", 1, 0) +
    number("to", "終了シード", 1000, 0) +
    number("pool", "Worker 数", 1, 1, 4) +
    '</div><p>GENERATOR の図形・回転・反転・盤面制限と SOLVER の上限を使用。各条件1試行、複数解も記録。範囲内を巡回する場合のみサイズ指定が有効です。</p><div class="row">' +
    btn("run", "テスト開始", true) +
    btn("save", "保存") +
    btn("resume", "同じ設定で再開") +
    '<small id="saveStatus"></small>' +
    cancel +
    "</div>",
);
let rows: Row[] = [],
  plan: unknown;
function report(total: number) {
  const lastRow = rows.at(-1),
    seconds = elapsed(),
    speed = rows.length / seconds;
  const progress =
    "生成方式比較 ・ " +
    (lastRow
      ? lastRow.size + "マス " + lastRow.mode + " #" + lastRow.seed
      : "準備中") +
    "　残り " +
    (total - rows.length) +
    "　経過 " +
    seconds.toFixed(1) +
    "秒　" +
    speed.toFixed(1) +
    " 件/秒　残り約 " +
    (speed ? Math.ceil((total - rows.length) / speed) : "—") +
    "秒";
  const globalStats = summary(rows);
  const groups = allModes
    .map((m) => rows.filter((a) => a.mode === m))
    .filter((a) => a.length);
  put(
    "report",
    '<div class="panel"><p>' +
      progress +
      "</p>" +
      (lastRow ? grid(lastRow.shape.split(" ").map(Number), [], true) : "") +
      "<h2>" +
      rows.length +
      " / " +
      total +
      "</h2><p>方式横断の非重複一意 " +
      globalStats.distinctUnique +
      "　採用 " +
      globalStats.accepted +
      "　重複 " +
      globalStats.duplicates +
      '</p><progress value="' +
      rows.length +
      '" max="' +
      total +
      '"></progress><p>一意解採用率 ＝ UNIQUE / 全試行　重複率 ＝ 重複 / 生成成功<br>分布は平均 / 中央値（下側） / p95 / 最大。時間は ms 単位です。</p>' +
      (groups.length
        ? '<div class="row">' +
          btn("csv", "CSV ↓") +
          btn("export", "JSON ↓") +
          '</div><div class="scroll"><table><thead><tr><th>指標</th>' +
          groups.map((g) => "<th>" + g[0].mode + "</th>").join("") +
          "</tr></thead><tbody>" +
          table(groups.map(summary)) +
          "</tbody></table></div>"
        : "") +
      "</div>",
  );
  if (!groups.length) return;
  on("export", () =>
    download("batch.json", {
      plan,
      global: summary(rows),
      summary: groups.map((g) => ({ mode: g[0].mode, ...summary(g) })),
      rows,
    }),
  );
  on("csv", () => {
    const keys = Object.keys(
      Object.assign({}, ...groups.map((g) => g.find((a) => a.ok) ?? g[0])),
    ) as (keyof Row)[];
    download(
      "batch.csv",
      [
        keys.join(","),
        ...rows.map((a) => keys.map((k) => '"' + (a[k] ?? "") + '"').join(",")),
      ].join("\n"),
    );
  });
}
function table(groups: ReturnType<typeof summary>[]) {
  return Object.keys(groups[0])
    .map(
      (k) =>
        "<tr><th>" +
        k +
        "</th>" +
        groups
          .map((a) => {
            const v = a[k];
            return (
              "<td>" +
              (Array.isArray(v)
                ? v.map((n) => +n.toFixed(3)).join(" / ")
                : ["acceptance", "dupRate"].includes(k)
                  ? (100 * v).toFixed(2) + "%"
                  : v) +
              "</td>"
            );
          })
          .join("") +
        "</tr>",
    )
    .join("");
}
on("run", () => runBatch());
function runBatch(resume?: Awaited<ReturnType<typeof restore>>) {
  if (
    !($("bench") as HTMLFormElement).reportValidity() ||
    !checkLimits() ||
    !($("config") as HTMLFormElement).reportValidity()
  )
    return;
  const range = input("bank").value !== "選択中",
    lo = num("lo"),
    hi = num("hi"),
    few = num("few"),
    many = num("many"),
    amount = num("amount"),
    from = num("from"),
    to = num("to");
  if ((range && lo > hi) || few > many || to - from + 1 < amount)
    return say("範囲を確認してください。シード数は件数以上必要です。");

  const c = { ...settings(), unique: false, attempts: 1 },
    methods =
      input("methods").value === "ALL"
        ? modes
        : input("methods").value === "A1〜A6"
          ? allModes
          : [input("methods").value as Mode];
  const total = amount * methods.length;
  const config = {
    version: "0.9.4",
    c,
    methods,
    range,
    lo,
    hi,
    few,
    many,
    amount,
    from,
    to,
    total,
  };
  if (resume && JSON.stringify(config) !== JSON.stringify(resume.meta.plan))
    return say("保存時の実験設定と異なります");
  if (!start("一括テスト中…")) return;
  plan = config;
  rows = resume?.saved ?? [];
  savedCount = rows.length;
  offset = resume?.meta.seconds ?? 0;
  started = performance.now();
  const indices = new Map<Worker, number>(),
    pending = new Map<number, Row>();
  if (rows.length === total) {
    report(total);
    stop("保存済み結果を復元");
    return;
  }
  let next = rows.length,
    updated = performance.now();
  report(total);
  function dispatch(w: Worker) {
    if (next >= total) return;
    indices.set(w, next);
    const i = Math.floor(next / methods.length),
      mode = methods[next++ % methods.length];
    const bank = lib[range ? lo + (i % (hi - lo + 1)) : c.shape.length];
    w.postMessage({
      kind: "batch",
      c: {
        ...c,
        mode,
        seed: from + i,
        count:
          few + (Math.floor(i / (range ? hi - lo + 1 : 1)) % (many - few + 1)),
        shape: range
          ? bank[
              Math.floor(i / ((hi - lo + 1) * (many - few + 1))) % bank.length
            ]
          : c.shape,
      },
    });
  }
  for (let i = 0; i < Math.min(num("pool"), total); i++)
    dispatch(
      worker((a, w) => {
        pending.set(indices.get(w)!, a);
        while (pending.has(rows.length)) {
          const i = rows.length;
          rows.push(pending.get(i)!);
          pending.delete(i);
        }
        dispatch(w);
        if (rows.length === total || performance.now() - updated > 350) {
          report(total);
          checkpoint();
          updated = performance.now();
        }
        if (rows.length === total) stop("テスト完了 ・ " + total + " 件");
      }),
    );
}
put(
  "library",
  '<div class="panel"><h2>図形ライブラリ　<small>全 532 種類</small></h2>' +
    select("group", "マス数", sizes, 6) +
    '<div id="detail"></div><div id="list"></div></div>',
);
function library(i = 0) {
  const n = num("group"),
    list = lib[n],
    a = list[i],
    all = variants(a),
    rot = variants(a, true, false);
  put(
    "detail",
    "<h3>" +
      (n === 2 ? "ID 532 ・ " : "") +
      "#" +
      (i + 1) +
      " / " +
      list.length +
      '</h3><div class="row">' +
      all.map((b) => grid(b, [], true)).join("") +
      "</div><p>回転 " +
      rot.length +
      " 種　鏡映対称 " +
      (rot.length === all.length ? "あり" : "なし") +
      "　90°対称 " +
      (String(rotate(a)) === String(a) ? "あり" : "なし") +
      "</p><code>Canonical Key　" +
      key(a) +
      '</code><div class="row">' +
      btn("use", "GENERATOR に送る", true) +
      "</div>",
  );
  on("use", () => {
    input("size").value = String(n);
    choose(i);
    tab(1);
  });
  put(
    "list",
    list
      .map(
        (a, j) =>
          '<button class="' +
          (j === i ? "selected" : "") +
          '" aria-label="図形 ' +
          (j + 1) +
          '">' +
          grid(a, [], true) +
          "</button>",
      )
      .join(""),
  );
  $("list")
    .querySelectorAll("button")
    .forEach(
      (b, j) =>
        (b.onclick = () => {
          library(j);
          $("detail").scrollIntoView({ block: "nearest" });
        }),
    );
}
input("group").onchange = () => library();
library(lib[6].indexOf(defaults.shape));
// Persist only a contiguous prefix so parallel workers can be resumed in seed order.
const openCheckpoint = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("shape-bank-lab-02", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("batch");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
let savedCount = 0,
  started = 0,
  offset = 0;
const elapsed = () => offset + (performance.now() - started) / 1000;
let pendingSave = Promise.resolve();
function checkpoint() {
  if (!plan) return;
  const start = savedCount,
    end = rows.length,
    slice = rows.slice(start, end);
  const meta = { plan, end, seconds: elapsed() };
  savedCount = end;
  pendingSave = pendingSave
    .then(async () => {
      const db = await openCheckpoint();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("batch", "readwrite"),
          s = tx.objectStore("batch");
        if (!start) s.clear();
        slice.forEach((r, i) => s.put(r, start + i));
        s.put(meta, "meta");
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
      });
      db.close();
      $("saveStatus").textContent = "保存済み " + end + " 件";
    })
    .catch(() => {
      savedCount = 0;
      $("saveStatus").textContent = "保存失敗。JSONを出力してください";
    });
}
async function restore() {
  await pendingSave;
  const db = await openCheckpoint();
  const saved = await new Promise<any[]>((resolve, reject) => {
    const req = db.transaction("batch").objectStore("batch").getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  db.close();
  const meta = saved.pop();
  if (!meta || saved.length !== meta.end) throw Error("保存結果なし");
  return { meta, saved };
}
on("save", checkpoint);
on("resume", () => {
  restore()
    .then((r) => runBatch(r))
    .catch((e) => say(String(e)));
});

// Logical replay and history share the most recently generated public puzzle.
let playing = false;
let logic: Logic | undefined,
  step = 0,
  timer = 0;
const historyLab: { p: Problem; l: Logic }[] = [];
const corpus = [...lib.slice(3).flat(), ...lib[2]];
function pause() {
  playing = false;
  window.clearInterval(timer);
}
function remember(p: Problem, l: Logic) {
  pause();
  historyLab.push({ p, l });
  if (historyLab.length > 40) historyLab.shift();
  logic = l;
  step = 0;
  renderLogic();
  qualityLab();
}
put(
  "logic",
  '<div class="panel"><h2>推理の再生</h2><div class="row">' +
    select("level", "推理レベル", [1, 2, 3, 4, 5, 6, 7, 8], 4) +
    number("assume", "仮定深度", 3, 1, 3) +
    number("logicTime", "推理上限 ms", 500, 1, 5000) +
    number("logicNodes", "展開上限", 100000, 1, 500000) +
    number("bound", "仮定内の上限手数", 12, 1, 32) +
    "<details><summary>使用技法（上限以下）</summary>" +
    [2, 3, 4, 5, 6, 7, 8].map((i) => check("rule" + i, "L" + i)).join("") +
    "</details>" +
    btn("infer", "推理開始", true) +
    cancel +
    btn("trace", "JSON ↓") +
    '</div><div id="compare"></div><div id="tech"></div><div class="row">' +
    btn("first", "最初") +
    btn("back", "← 戻る") +
    btn("forward", "次へ →") +
    btn("end", "最後") +
    btn("auto", "▶ 再生") +
    btn("pause", "Ⅱ 停止") +
    select("speed", "間隔 ms", [250, 500, 1000, 2000], 1000) +
    '</div><div id="frame"></div><div id="sequence" class="scroll"></div></div>',
);
on("infer", () => {
  if (
    !problem ||
    !["bound", "assume", "logicTime", "logicNodes"].every((k) =>
      input(k).reportValidity(),
    ) ||
    !start("論理推理中…")
  )
    return;
  pause();
  worker(({ l, axes }) => {
    stop("");
    comparison(axes);
    logic = l;
    step = 0;
    renderLogic();
  }).postMessage({
    kind: "logic",
    quality: problem.quality,
    result: problem.result,
    p: expose(problem),
    opts: {
      skip: [2, 3, 4, 5, 6, 7, 8].filter((i) => !input("rule" + i).checked),
      level: num("level"),
      steps: num("bound"),
      depth: num("assume"),
      ms: num("logicTime"),
      nodes: num("logicNodes"),
    },
  });
});
on("trace", () => {
  if (problem) download("logic.json", { p: expose(problem), logic });
});
function seek(n: number) {
  pause();
  step = Math.max(0, Math.min(n, logic?.steps.length ?? 0));
  renderLogic();
}
on("first", () => seek(0));
on("back", () => seek(step - 1));
on("forward", () => seek(step + 1));
on("end", () => seek(Infinity));
on("pause", pause);
function autoplay() {
  pause();
  if (!logic?.steps.length) return;
  if (step === logic.steps.length) step = 0;
  playing = true;
  timer = window.setInterval(() => {
    step++;
    renderLogic();
    if (step >= logic!.steps.length) pause();
  }, num("speed"));
}
on("auto", autoplay);
input("speed").onchange = () => {
  if (timer && logic && step < logic.steps.length && playing) autoplay();
};
function renderLogic() {
  const l = logic,
    p = problem;
  if (!p || !l) return;
  const state = replay(l, step),
    s = l.steps[step - 1];
  put(
    "tech",
    '<div class="row">' +
      grid(p.shape, [], true) +
      "<strong>" +
      l.status +
      "</strong> 推理ログ " +
      " ・ " +
      l.ms.toFixed(2) +
      " ms</div><p>L1〜8 使用回数 " +
      l.uses.join(" / ") +
      "　初期候補 " +
      l.initial +
      "　初期強制 " +
      l.forced +
      "　連鎖 " +
      l.chain +
      "　最大仮定深度 " +
      l.depth +
      "</p>",
  );
  const ids = [...state.active, ...(s?.removed ?? [])];
  put(
    "frame",
    relationList(state, l) +
      "<h3>STEP " +
      step +
      " / " +
      l.steps.length +
      "　未確定 " +
      state.left.length +
      "　残存候補 " +
      state.active.length +
      "</h3><p>" +
      (s
        ? "L" +
          s.level +
          "　" +
          (s.id >= 0
            ? "#" + (s.id + 1) + (s.placed.length ? " 確定" : " 除外") + "　"
            : "") +
          s.reason
        : "初期盤面") +
      "</p>" +
      (s?.proof
        ? "<ol>" +
          s.proof
            .map(
              (t) =>
                "<li>仮定内 L" +
                t.level +
                " " +
                (t.id < 0 ? "" : "#" + (t.id + 1) + " ") +
                t.reason +
                "</li>",
            )
            .join("") +
          "</ol><details><summary>仮定の全手順</summary><pre>" +
          JSON.stringify(s.proof, null, 2) +
          "</pre></details>"
        : "") +
      '<div class="pair"><div>' +
      board(p.cells) +
      '</div><div><p>✓ 確定　◎ 推理対象　? 候補　× 除外・矛盾　· 未確定</p><div class="row">' +
      select(
        "candidate",
        "候補を重ねて表示",
        [
          "非表示",
          ...ids.map(
            (i) => (state.active.includes(i) ? "候補 #" : "除外 #") + (i + 1),
          ),
        ],
        "非表示",
      ) +
      "</div><p>除外 " +
      (s?.removed.map((i) => "#" + (i + 1)).join(" ") || "なし") +
      "</p><p>確定 " +
      state.fixed.map((i) => "#" + (i + 1)).join(" ") +
      "</p></div></div>",
  );
  const paint = () => {
    const id = Number(input("candidate").value.split("#")[1]) - 1;
    $("frame")
      .querySelectorAll<HTMLElement>("[data-p]")
      .forEach((el) => {
        const cell = Number(el.dataset.p),
          owner = state.fixed.findIndex((i) => l.rows[i].includes(cell));
        const [color, label] = l.rows[id]?.includes(cell)
          ? state.active.includes(id)
            ? ["#ffda81", "?"]
            : ["#ff8888", "×"]
          : s?.conflict.includes(cell)
            ? ["#ff8888", "×"]
            : s && l.rows[s.id]?.includes(cell)
              ? ["#72bbff", "◎"]
              : owner >= 0
                ? ["#52dcaf", "✓" + (owner + 1)]
                : ["#c4cedb", "·"];
        el.style.background = color;
        el.textContent = label;
      });
  };
  input("candidate").onchange = paint;
  paint();
  put(
    "sequence",
    l.steps
      .map(
        (t) =>
          '<button class="' +
          (t.step === step ? "selected" : "") +
          '">' +
          t.step +
          "　L" +
          t.level +
          "　" +
          t.reason +
          "</button>",
      )
      .join(""),
  );
  $("sequence")
    .querySelectorAll("button")
    .forEach((b, i) => (b.onclick = () => seek(i + 1)));
}
function similarity(a: Problem, b: Problem) {
  if (a.hash === b.hash) return 1;
  if (key(a.shape) !== key(b.shape) || a.r !== b.r || a.f !== b.f) return 0;
  const set = new Set(a.cells);
  return Math.max(
    ...variants(b.cells).map((t) => {
      const overlap = t.filter((p) => set.has(p)).length;
      return overlap / (a.total + t.length - overlap);
    }),
  );
}
const keys = Object.keys(weights) as (keyof typeof weights)[];
const labels = [
  "充填率",
  "幅 / 高さ",
  "外周",
  "突起",
  "穴",
  "複雑さ",
  "初期強制率",
  "技法数",
  "連鎖",
  "論理確定率",
  "目標一致",
  "新規性",
];
put(
  "quality",
  '<div class="panel"><h2>問題品質 ・ 暫定評価</h2><p>このセッションの生成履歴を再評価します。品質点は面白さを保証しません。</p><form id="criteria"><div class="fields">' +
    select("target", "目標難易度", levels.slice(0, -1), "EASY") +
    number("minimum", "最低点", 65, 0, 100) +
    number("similarity", "類似上限％（101で無効）", 101, 0, 101) +
    number("small", "入門の最大個数", 4, 2, 20) +
    number("expert", "EXPERT の L4 回数", 2, 1, 100) +
    '</div><details><summary>配点の変更</summary><div class="fields">' +
    keys
      .map((k, i) => number("weight" + k, labels[i], weights[k], 0, 100))
      .join("") +
    "</div></details>" +
    btn("revalue", "再評価", true) +
    '</form><div id="axes"></div><div id="scores"></div></div>',
);
on("revalue", qualityLab);
function qualityLab() {
  if (
    !($("criteria") as HTMLFormElement).reportValidity() ||
    !historyLab.length
  )
    return;
  const cfg = structuredClone(policy);
  cfg.target = input("target").value;
  cfg.minimum = num("minimum");
  cfg.similarity = num("similarity") / 100;
  cfg.thresholds = { small: num("small"), expert: num("expert") };
  for (const k of keys) cfg.weights[k] = num("weight" + k);
  const seen = new Set<string>();
  const list = historyLab.map(({ p, l }, i) => {
    const sim = Math.max(
      0,
      ...historyLab.slice(0, i).map((b) => similarity(p, b.p)),
    );
    const q = evaluate(p, l, cfg, seen.has(p.hash), sim);
    if (p.unique) seen.add(p.hash);
    return { p, l, q, sim, i };
  });
  const { p, l, q, sim } = list.at(-1)!;
  const sums = keys.reduce((t, k) => t + cfg.weights[k], 0) || 1;
  put(
    "scores",
    "<p>履歴内の品質点分布（20点刻み） " +
      [0, 20, 40, 60, 80]
        .map(
          (n) =>
            list.filter(
              (b) => b.q.score >= n && b.q.score < (n === 80 ? 101 : n + 20),
            ).length,
        )
        .join(" / ") +
      "</p><h2>" +
      q.score +
      " / 100　" +
      q.grade +
      "</h2><p>" +
      (q.accepted ? "採用" : q.reasons.join("・")) +
      "　最大類似 " +
      (100 * sim).toFixed(1) +
      "%　" +
      p.result.status +
      "　" +
      l.status +
      "</p><p>" +
      p.config.count +
      " 個　L1〜8 回数 " +
      l.uses.join(" / ") +
      "　最大レベル " +
      l.max +
      "　仮定深度 " +
      l.depth +
      "　確定 " +
      (l.completion * 100).toFixed(1) +
      "%　探索 " +
      p.result.nodes +
      " nodes</p>" +
      (p.parentHash
        ? "<p>変異 " +
          p.mutation +
          "　親準備 " +
          p.parentMs.toFixed(2) +
          " ms　標準配点での差 " +
          (evaluate(p, l).score - p.parentScore).toFixed(2) +
          "</p>"
        : "") +
      '<div class="scroll"><table><tr><th>項目</th><th>実測</th><th>係数</th><th>配点</th><th>得点</th></tr>' +
      keys
        .map(
          (k, i) =>
            "<tr><th>" +
            labels[i] +
            "</th><td>" +
            (typeof q.raw[k] === "number"
              ? Number(q.raw[k]).toFixed(3)
              : q.raw[k]) +
            "</td><td>" +
            q.values[k].toFixed(3) +
            "</td><td>" +
            cfg.weights[k] +
            "</td><td>" +
            ((100 * q.values[k] * cfg.weights[k]) / sums).toFixed(2) +
            "</td></tr>",
        )
        .join("") +
      "</table></div><h3>生成履歴 ・ 方式別比較</h3><p>" +
      allModes
        .map((m) => {
          const a = list.filter((b) => b.p.config.mode === m);
          return a.length
            ? m +
                " 平均 " +
                (a.reduce((t, b) => t + b.q.score, 0) / a.length).toFixed(1) +
                " (" +
                a.length +
                "件)"
            : "";
        })
        .join(" ") +
      '</p><div id="history">' +
      list
        .sort((a, b) => b.q.score - a.q.score)
        .map(
          (b) =>
            '<button data-index="' +
            b.i +
            '">' +
            b.q.score +
            "　" +
            b.p.config.mode +
            " #" +
            b.p.config.seed +
            "　" +
            (b.q.accepted ? "採用" : b.q.reasons.join("・")) +
            "</button>",
        )
        .join("") +
      "</div>",
  );
  $("history")
    .querySelectorAll("button")
    .forEach(
      (b) =>
        (b.onclick = () => {
          leave(true);
          recording = undefined;
          debugPlay = true;
          seenAnswer = false;
          current = historyLab[Number(b.dataset.index)].p;
          parts = [];
          past = [];
          future = [];
          selected = [];
          reveal = false;
          tab(0);
        }),
    );
}

type Ranking = {
  id: number;
  size: number;
  stage: number;
  mode: string;
  rank: number;
  n: number;
  unique: number;
  distinct: number;
  solved: number;
  quality: number;
  success: number;
  density: number;
  duplicates: number;
  accepted: number;
  gen: number;
  logic: number;
  solve: number;
  p10: number;
  p90: number;
  [k: string]: string | number;
};
let data: Ranking[] = [],
  page = 0;
const rankURL = new URL("../results/screen.json", import.meta.url);
async function ranking() {
  if (!data.length) {
    put("rank", "集計結果を読み込み中…");
    try {
      const response = await fetch(rankURL);
      if (!response.ok) throw Error(String(response.status));
      const report = await response.json();
      if (!Array.isArray(report.data)) throw Error("形式エラー");
      data = report.data;
    } catch {
      return put(
        "rank",
        "結果を読み込めません。npm run screen の後に再ビルドし、HTTP(S) で開いてください。",
      );
    }
  }
  showRanks();
}
put(
  "ranking",
  '<details class="panel" id="miniStudy"><summary>v0.9.3　小型20図形の実測</summary><pre id="miniTable"></pre></details><div class="panel"><h2>図形適性 ・ 暫定ランキング</h2><div class="fields">' +
    select("stage", "実験", [1, 2, 3], 1) +
    select("rankSize", "マス数", ["ALL", ...sizes], "ALL") +
    select("rankMode", "方式", ["BEST", ...allModes], "BEST") +
    select(
      "sortBy",
      "並べ替え",
      [
        "総合",
        "一意解率",
        "非重複一意率",
        "論理解答率",
        "品質点",
        ...targets,
        "充填率",
        "生成速度",
        "非重複生成率",
      ],
      "総合",
    ) +
    '</div><p>v0.2 実測・暫定。BEST は選択指標の最良方式。率の分母は全試行。各行を開くと詳細を表示します。</p><div id="rank"></div></div>',
);
$("miniStudy").ontoggle = async () => {
  if ($("miniTable").textContent) return;
  try {
    const data = await (await fetch("./mini-study.json")).json();
    type Row = {
      id?: number;
      mode?: string;
      n: number;
      gen: number;
      u: number;
      d: number;
      modes?: Row[];
    };
    const line = (r: Row) =>
      [
        r.mode ?? "#" + r.id,
        r.n,
        r.gen,
        r.u,
        r.d,
        ((100 * r.u) / r.n).toFixed(1) + "%",
      ].join("  ");
    $("miniTable").textContent = [
      "A1～A4 ・ 一意率の分母は全試行",
      "方式 / 図形  試行  生成  一意  非重複一意  一意率",
      ...data.byMode.map(line),
      ...data.shapes.flatMap((r: Row) => [
        line(r),
        ...(r.modes ?? []).map((m) => "  " + line(m)),
      ]),
    ].join("\n");
  } catch {
    $("miniTable").textContent = "小型実験の読み込みに失敗";
  }
};
for (const id of ["stage", "rankSize", "rankMode", "sortBy"])
  input(id).onchange = () => {
    page = 0;
    showRanks();
  };
function showRanks() {
  const size = num("rankSize"),
    mode = input("rankMode").value;
  const field = [
    "rank",
    "unique",
    "distinct",
    "solved",
    "quality",
    ...targets,
    "density",
    "gen",
    "novel",
  ][($("sortBy") as HTMLSelectElement).selectedIndex];
  const value = (a: Ranking) =>
    field === "gen"
      ? -a.gen
      : field === "novel"
        ? (a.success - a.duplicates) / a.n
        : Number(a[field]);
  const groups = new Map<number, Ranking>();
  for (const a of data) {
    if (
      a.stage !== num("stage") ||
      (size && a.size !== size) ||
      (mode !== "BEST" && mode !== a.mode)
    )
      continue;
    if (!groups.has(a.id) || value(groups.get(a.id)!) < value(a))
      groups.set(a.id, a);
  }
  const list = [...groups.values()].sort((a, b) => value(b) - value(a));
  const visible = list.slice(page * 20, page * 20 + 20);
  put(
    "rank",
    '<div class="row">' +
      btn("prev", "←") +
      (page + 1) +
      " / " +
      Math.ceil(list.length / 20) +
      "　" +
      list.length +
      " 種類" +
      btn("more", "→") +
      btn("rankCsv", "CSV ↓") +
      btn("rankJson", "JSON ↓") +
      "</div>" +
      visible
        .map((a, i) => {
          const pct = (v: number) => ((100 * v) / a.n).toFixed(1) + "%";
          const grade = levels
            .slice(0, -1)
            .sort((u, v) => Number(a[v]) - Number(a[u]))[0];
          return (
            '<details><summary><div class="row"><strong>' +
            (1 + i + 20 * page) +
            (targets.includes(field) && !value(a) ? " 実績なし #" : "位　#") +
            a.id +
            "</strong>" +
            grid(corpus[a.id - 1], [], true) +
            a.mode +
            "　総合 " +
            a.rank +
            "　" +
            (a[grade] ? grade : "UNRATED") +
            "　" +
            field +
            " " +
            (targets.includes(field)
              ? value(a) + " / " + a.n
              : Math.abs(value(a)).toFixed(3)) +
            "</div>一意 " +
            pct(a.unique) +
            "　非重複一意 " +
            pct(a.distinct) +
            "　論理 " +
            pct(a.solved) +
            "　品質 " +
            a.quality.toFixed(1) +
            "</summary><p>" +
            a.n +
            "試行　充填 " +
            (100 * a.density).toFixed(1) +
            "%　重複 " +
            pct(a.duplicates) +
            "　採用 " +
            a.accepted +
            "　品質 p10〜p90 " +
            a.p10 +
            "〜" +
            a.p90 +
            "</p><pre>" +
            JSON.stringify(a, null, 2) +
            "</pre>" +
            btn("pick" + i, "GENERATOR に送る") +
            btn("goalPick" + i, "難易度指定へ") +
            "</details>"
          );
        })
        .join(""),
  );
  input("prev").disabled = !page;
  input("more").disabled = (page + 1) * 20 >= list.length;
  on("prev", () => {
    page--;
    showRanks();
  });
  on("more", () => {
    page++;
    showRanks();
  });
  on("rankJson", () => download("ranking.json", list));
  on("rankCsv", () => {
    if (list.length)
      download(
        "ranking.csv",
        [
          Object.keys(list[0]).join(","),
          ...list.map((a) => Object.values(a).join(",")),
        ].join("\n"),
      );
  });
  visible.forEach((a, i) =>
    on("goalPick" + i, () => {
      input("shapeID").value = String(a.id);
      input("minSize").value = input("maxSize").value = String(a.size);
      if (targets.includes(field)) input("goal").value = field;
      if (field === "EXPERT") input("maxRule").value = "8";
      tab(8);
    }),
  );
  visible.forEach((a, i) =>
    on("pick" + i, () => {
      input("size").value = String(a.size);
      choose(lib[a.size].indexOf(corpus[a.id - 1]));
      input("mode").value = a.mode;
      tab(1);
    }),
  );
}

import {
  session,
  tick,
  read,
  save,
  activeKey,
  historyKey,
  normal,
  csv,
  type Session,
  type Snapshot,
} from "./metrics.ts";
let recording: Session | undefined,
  debugPlay = false,
  seenAnswer = false;
const grades = new Map<string, string>();
function persist() {
  if (!recording || !current) return;
  if (!save(activeKey, { s: recording, p: current, parts }))
    say("記録を保存できません。ブラウザの空き容量を確認してください。");
}
function leave(away: boolean) {
  if (recording) {
    tick(recording, away);
    persist();
  }
}
document.addEventListener("visibilitychange", () =>
  leave(document.hidden || $("play").hidden),
);
window.addEventListener("pagehide", () => leave(true));
window.addEventListener("pageshow", () => leave($("play").hidden));
function eventLog(
  kind:
    "confirmed" | "invalid" | "deleted" | "undo" | "redo" | "reset" | "answer",
  row?: Cells,
) {
  const s = recording;
  if (kind === "answer") seenAnswer = true;
  if (!s || s.end || !current) return;
  tick(s, false);
  if (kind === "answer") s.answer = true;
  else s[kind]++;
  if (
    row &&
    s.first < 0 &&
    current.result.answers.some((a) =>
      a.some((b) => String([...row].sort((i, j) => i - j)) === String(b)),
    )
  )
    s.first = s.active;
  if (parts.length === current.config.count) {
    s.clear = true;
    s.end = s.last;
  }
  persist();
  recordControls();
}
function recordControls() {
  const old = read<Snapshot | null>(activeKey, null),
    s = recording;
  const history = read<Session[]>(historyKey, []);
  put(
    "record",
    "<details " +
      (s?.end ? "open" : "") +
      "><summary>プレイ記録 ・ " +
      (s ? (s.end ? "評価待ち" : "記録中") : "オフ") +
      "</summary><p>任意・端末内のみ。記録開始で盤面をリセットします。個人情報は入力しないでください。</p>" +
      (s
        ? "<p>" +
          (normal(s) ? "通常" : "DEBUG / 正解参照") +
          "　確定 " +
          s.confirmed +
          "　誤配置 " +
          s.invalid +
          '</p><div class="fields">' +
          ["難易度", "面白さ", "達成感"]
            .map((v, i) =>
              select("rate" + i, v, ["未回答", 1, 2, 3, 4, 5], "未回答"),
            )
            .join("") +
          '</div><textarea id="note" maxlength="500" placeholder="コメント（任意）"></textarea>' +
          btn("finish", "終了して保存") +
          btn("discard", "破棄")
        : old
          ? btn("continue", "記録を再開") + btn("discard", "中断記録を破棄")
          : btn("recordStart", "記録を開始")) +
      "<p>履歴 " +
      history.length +
      " 件（最新500件）</p>" +
      btn("playCSV", "CSV ↓") +
      btn("playJSON", "JSON ↓") +
      "</details>",
  );
  on("playCSV", () => download("play.csv", csv(history)));
  on("playJSON", () => download("play.json", history));
  if (s || old)
    on("discard", () => {
      save(activeKey, null);
      recording = undefined;
      recordControls();
    });
  if (s) {
    on("finish", () => {
      tick(s, false);
      s.end ||= s.last;
      s.difficulty = num("rate0") || 0;
      s.fun = num("rate1") || 0;
      s.reward = num("rate2") || 0;
      s.comment = input("note").value;
      if (!save(historyKey, [...history, s].slice(-500)))
        return say("保存に失敗しました");
      save(activeKey, null);
      recording = undefined;
      recordControls();
    });
  } else if (old)
    on("continue", () => {
      current = old.p;
      recording = old.s;
      recording.away = true;
      tick(recording, false);
      debugPlay = recording.debug;
      seenAnswer = recording.answer;
      parts = old.parts;
      past = [];
      future = [];
      selected = [];
      reveal = false;
      play();
    });
  else
    on("recordStart", () => {
      if (!current) return;
      recording = session(
        current,
        grades.get(current.id) ?? "UNRATED",
        debugPlay || seenAnswer,
      );
      parts = [];
      past = [];
      future = [];
      selected = [];
      reveal = false;
      persist();
      play();
    });
}

import type { target, evolution, Training } from "./adaptive.ts";
import type { profile, Candidate } from "./difficulty.ts";
import { relations } from "./advanced.ts";

let training: Training = {};
const bankHashes = new Set<string>();
function sendCandidate(a: Candidate) {
  if (workers.length) return;
  problem = a.p;
  last = undefined;
  remember(a.p, a.info.logic);
  comparison(a.info);
  grades.set(a.p.id, a.grade);
  transfer();
}
function runConfig() {
  return {
    ...settings(),
    seed: num("labSeed"),
    budget: num("labTime"),
    attempts: num("labAttempts"),
  };
}
put(
  "difficulty",
  '<form id="goalForm" class="panel"><h2>A7 ・ 難易度指定生成</h2><p>回転・反転、最大幅と高さ、HYBRID重みは GENERATOR と共通。上限40個は研究用です。</p><div class="fields">' +
    select("goal", "目標", targets, "NORMAL") +
    select("strategy", "方式選択", ["適応型", "ランダム"], "適応型") +
    number("shapeID", "図形ID（0は自動）", 0, 0, 532) +
    number("minSize", "最小サイズ", 2, 2, 8) +
    number("maxSize", "最大サイズ", 8, 2, 8) +
    number("minPieces", "最小個数", 6, 2, 40) +
    number("maxPieces", "最大個数", 8, 2, 40) +
    number("fill", "最低充填率 %", 0, 0, 100) +
    number("forceCap", "初期強制上限 %", 100, 0, 100) +
    number("floorScore", "最低点", 0, 0, 100) +
    number("maxRule", "推理上限 L", 4, 1, 8) +
    number("labSeed", "シード", 901) +
    number("labAttempts", "最大試行", 30, 1, 500) +
    number("labTime", "上限 ms", 5000, 1, 60000) +
    check("requireLogic", "論理完了を必須") +
    '</div><div class="row">' +
    btn("seekGoal", "生成開始", true) +
    cancel +
    btn("forget", "学習をリセット") +
    '</div></form><div id="goalResult"></div>',
);
input("goal").onchange = () => {
  if (input("goal").value === "EXPERT") input("maxRule").value = "8";
};
on("forget", () => {
  training = {};
  say("適応型の履歴を初期化しました");
});
on("seekGoal", async () => {
  if (
    !($("goalForm") as HTMLFormElement).reportValidity() ||
    !($("config") as HTMLFormElement).reportValidity() ||
    !checkLimits()
  )
    return;
  if (!data.length) await ranking();
  if (input("goal").value === "EXPERT" && num("maxRule") < 8)
    return say("EXPERT の検証には推理上限 L8 を設定してください");
  if (!start("目標を探索中…")) return;
  put("goalResult", "");
  const req = {
    target: input("goal").value,
    adaptive: input("strategy").value === "適応型",
    epsilon: 0.2,
    config: runConfig(),
    id: num("shapeID"),
    low: num("minSize"),
    high: num("maxSize"),
    few: num("minPieces"),
    many: num("maxPieces"),
    fill: num("fill") / 100,
    forced: num("forceCap") / 100,
    minimum: num("floorScore"),
    max: num("maxRule"),
    logical: input("requireLogic").checked,
  };
  worker((r: ReturnType<typeof target>) => {
    stop(r.error);
    if (req.adaptive)
      training = Object.fromEntries(Object.entries(r.stats).slice(-2000));
    const a = r.best;
    if (r.status === "TARGET_MATCH" && a) bankHashes.add(a.p.hash);
    put(
      "goalResult",
      '<div class="panel"><h2>' +
        r.status +
        "</h2><p>目標 " +
        r.requested +
        "　実際 " +
        (r.actual ?? "—") +
        "　難易度一致 " +
        r.matches +
        " / " +
        r.attempts +
        " (" +
        ((r.matches * 100) / (r.attempts || 1)).toFixed(1) +
        "%)　" +
        r.ms.toFixed(1) +
        " ms</p><p>" +
        r.conditions.join("・") +
        "</p>" +
        (a
          ? grid(a.p.shape, [], true) +
            board(a.p.cells) +
            "<p>" +
            a.p.config.mode +
            "　品質 " +
            a.score +
            "　" +
            a.info.reason +
            "</p>" +
            btn(
              "goalPlay",
              r.status === "TARGET_MATCH" ? "PLAY へ" : "近似候補を試す",
            )
          : "") +
        btn("goalOut", "JSON ↓") +
        "<pre>" +
        JSON.stringify(r.log.slice(-30), null, 2) +
        "</pre></div>",
    );
    if (a) on("goalPlay", () => sendCandidate(a));
    on("goalOut", () => download("target.json", { req, ...r }));
  }).postMessage({
    kind: "target",
    req,
    prior: data,
    training,
    seen: [...bankHashes],
  });
});
put(
  "evolution",
  '<form class="panel" id="evoForm"><h2>進化型 MUTATION</h2><p>自動親の図形と個数、変異方式、シード、時間上限は GENERATOR の設定を使用します。</p><div class="fields">' +
    select("evoTarget", "目標", targets, "NORMAL") +
    select("parentChoice", "親選択", ["自動", "最新の一意解を含む"], "自動") +
    number("parents", "親の数", 3, 1, 8) +
    number("generations", "世代数", 4, 1, 30) +
    number("children", "各世代の試行数", 6, 1, 50) +
    '</div><div class="row">' +
    btn("evolve", "進化開始", true) +
    cancel +
    '</div></form><div id="evoResult"></div>',
);
on("evolve", () => {
  if (
    !($("evoForm") as HTMLFormElement).reportValidity() ||
    !($("config") as HTMLFormElement).reportValidity() ||
    !checkLimits()
  )
    return;
  const manual = input("parentChoice").value !== "自動";
  if (manual && !problem?.unique) return say("先に一意解を生成してください");
  if (!start("親を選択中…")) return;
  put("evoResult", "");
  const config = manual
    ? {
        ...problem!.config,
        mutation: settings().mutation,
        budget: num("budget"),
        seed: num("seed"),
      }
    : settings();
  const opts = {
    config,
    parents: num("parents"),
    generations: num("generations"),
    children: num("children"),
    target: input("evoTarget").value,
    evolve: true,
  };
  worker((r: ReturnType<typeof evolution>) => {
    stop("");
    put(
      "evoResult",
      '<div class="panel"><h2>' +
        r.status +
        " ・ " +
        r.best.grade +
        "　" +
        r.best.score +
        '点</h2><div class="pair"><div>親' +
        board(r.ancestor.cells) +
        "</div><div>最高評価" +
        board(r.best.p.cells) +
        '</div></div><div class="scroll"><table><tr><th>世代</th><th>最高</th><th>平均</th><th>一意 / 成功</th><th>累計種類</th><th>重複</th></tr>' +
        r.history
          .map(
            (h) =>
              "<tr><th>" +
              h.g +
              "</th><td>" +
              h.highest +
              "</td><td>" +
              h.mean.toFixed(2) +
              "</td><td>" +
              h.unique +
              " / " +
              h.success +
              "</td><td>" +
              h.diversity +
              "</td><td>" +
              h.duplicates +
              "</td></tr>",
          )
          .join("") +
        '</table></div><div class="row">' +
        btn("evoPlay", "PLAY へ") +
        btn("best", "最良問題 ↓") +
        btn("lineage", "世代履歴 ↓") +
        "</div></div>",
    );
    on("evoPlay", () => sendCandidate(r.best));
    on("best", () => download("best.json", r.best));
    on("lineage", () => download("evolution.json", { opts, ...r }));
  }).postMessage({ kind: "evolve", opts, initial: manual ? [problem] : [] });
});
function comparison(a: ReturnType<typeof profile>) {
  const { logic: _, ...detail } = a;
  const html =
    "<p>標準順・技法制限別　v1 " +
    (a.tests.some((t) => t.level === 4) ? a.v1 : "未計測") +
    " → v2 " +
    a.grade +
    "　操作量 " +
    a.operations.taps +
    " タップ相当　" +
    a.reason +
    "</p><details><summary>段階別・逆順・盤面指標</summary><pre>" +
    JSON.stringify(detail, null, 2) +
    "</pre></details>";
  put("compare", html);
  put("axes", html);
}
function relationList(state: Parameters<typeof relations>[0], l: Logic) {
  const r = relations(state, l.rows);
  const fmt = (q: number) => "(" + (x(q) + 1) + "," + (y(q) + 1) + ")";
  return (
    "<details><summary>L5 同一領域 " +
    r.same.length +
    " 組・境界 " +
    r.apart.length +
    " 辺</summary><pre>" +
    [
      ...r.same.map(([a, b]) => fmt(a) + " = " + fmt(b)),
      ...r.apart.map(([a, b]) => fmt(a) + " | " + fmt(b)),
    ].join("\n") +
    "</pre></details>"
  );
}

tab(0);
generate(defaults, true);

import { lab4 } from "./labs4.ts";

import { lab5 } from "./labs5.ts";
