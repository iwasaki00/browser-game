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
const sizes = [3, 4, 5, 6, 7, 8],
  lib = enumerate();
const pages = [
  "play",
  "gen",
  "solver",
  "batch",
  "library",
  "logic",
  "quality",
  "ranking",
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
function transfer() {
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
      "</aside></div>",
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
  function commit(next: Cells[]) {
    past.push(parts);
    parts = next;
    future = [];
    selected = [];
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
    selected = [];
    draw();
  });
  on("redo", () => {
    past.push(parts);
    parts = future.pop()!;
    selected = [];
    draw();
  });
  on("clear", () => {
    reveal = false;
    commit([]);
  });
  on("answer", () => {
    selected = [];
    reveal = !reveal;
    draw();
  });
  on("next", () => generate({ ...c, seed: (c.seed + 1) >>> 0 }, true));
  draw();
}

put(
  "config",
  '<h2>問題生成</h2><div class="fields">' +
    select("size", "図形サイズ", sizes, 6) +
    '<div id="pick"></div><div id="sample"></div>' +
    number("count", "図形数", 8, 2, 20) +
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
    '</div><p>探索上限は SOLVER と共通です。</p>' +
    '<details><summary>HYBRID ・ MUTATION 設定</summary><p>初期図形8個の HYBRID は標準設定で一意解が 0 / 1,000 件でした。下の試験設定では別途 29 / 100 件でした。複数解の観察には「一意解のみ」を解除してください。</p>' +
    btn("tune", "試験設定を適用") + btn("standard", "標準の重みに戻す") +
    '<div class="fields">' +
    select("parentMode", "親の生成方式", modes, "RANDOM") +
    select("mutation", "変異", mutations, "AUTO") +
    Object.entries(hybrid)
      .map(([k, v]) => number("hy" + k, k, v, 0, 100, 0.1))
      .join("") +
    '</div></details><div class="row">' +
    btn("make", "生成・検証", true) +
    btn("random", "ランダム生成") +
    cancel +
    "</div>",
);
function setWeights(values: typeof hybrid) {
  for (const [k, v] of Object.entries(values)) input("hy" + k).value = String(v);
}
on("tune", () => setWeights({ ...hybrid, noise: 8, density: 2, tips: 0, holes: 0 }));
on("standard", () => setWeights(hybrid));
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
  worker(({ problem: p, reason, tries, analysis }) => {
    stop(
      p
        ? ""
        : "生成失敗 ・ " + reason + " / " + tries + " 試行（前の問題を保持）",
    );
    if (!p) return;
    problem = p;
    remember(p, analysis);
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
    on("send", transfer);
    on("inspect", () => tab(2));
    on("json", () => download("problem.json", p));
    last = undefined;
    solver();
    if (toPlay) transfer();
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
    number("lo", "最小サイズ", 3, 3, 8) +
    number("hi", "最大サイズ", 8, 3, 8) +
    number("few", "最小個数", 8, 2, 20) +
    number("many", "最大個数", 8, 2, 20) +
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
      '</h2><progress value="' +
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
    version: "0.2.0",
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
  '<div class="panel"><h2>図形ライブラリ　<small>全 531 種類</small></h2>' +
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
    "<h3>#" +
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
const corpus = lib.slice(3).flat();
function pause() {
  playing = false;
  window.clearInterval(timer);
}
function remember(p: Problem, l: Logic) {
  pause();
  historyLab.push({ p, l });
  logic = l;
  step = 0;
  renderLogic();
  qualityLab();
}
put(
  "logic",
  '<div class="panel"><h2>推理の再生</h2><div class="row">' +
    select("level", "推理レベル", [1, 2, 3, 4], 4) +
    number("bound", "仮定内の上限手数", 12, 1, 32) +
    btn("infer", "推理開始", true) +
    cancel +
    btn("trace", "JSON ↓") +
    '</div><div id="tech"></div><div class="row">' +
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
  if (!problem || !input("bound").reportValidity() || !start("論理推理中…"))
    return;
  pause();
  worker((l) => {
    stop("");
    logic = l;
    step = 0;
    renderLogic();
  }).postMessage({
    kind: "logic",
    p: expose(problem),
    opts: { level: num("level"), steps: num("bound") },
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
      "</strong> 暫定 " +
      difficulty(l) +
      " ・ " +
      l.ms.toFixed(2) +
      " ms</div><p>L1〜4 使用回数 " +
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
          "</ol>"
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
    '</form><div id="scores"></div></div>',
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
    "<h2>" +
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
      " 個　L1〜4 回数 " +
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
      return put("rank", "結果を読み込めません。npm run screen の後に再ビルドし、HTTP(S) で開いてください。");
    }
  }
  showRanks();
}
put(
  "ranking",
  '<div class="panel"><h2>図形適性 ・ 暫定ランキング</h2><div class="fields">' +
    select("stage", "実験", [1, 2, 3], 1) +
    select("rankSize", "マス数", ["ALL", ...sizes], "ALL") +
    select("rankMode", "方式", ["BEST", ...allModes], "BEST") +
    select(
      "sortBy",
      "並べ替え",
      ["総合", "一意解率", "非重複一意率", "論理解答率", "品質点"],
      "総合",
    ) +
    '</div><p>BEST は図形ごとに総合点が最も高い方式。率の分母は全試行。各行を開くと詳細を表示します。</p><div id="rank"></div></div>',
);
for (const id of ["stage", "rankSize", "rankMode", "sortBy"])
  input(id).onchange = () => {
    page = 0;
    showRanks();
  };
function showRanks() {
  const size = num("rankSize"),
    mode = input("rankMode").value;
  const groups = new Map<number, Ranking>();
  for (const a of data) {
    if (
      a.stage !== num("stage") ||
      (size && a.size !== size) ||
      (mode !== "BEST" && mode !== a.mode)
    )
      continue;
    if (!groups.has(a.id) || groups.get(a.id)!.rank < a.rank)
      groups.set(a.id, a);
  }
  const field = ["rank", "unique", "distinct", "solved", "quality"][
    ($("sortBy") as HTMLSelectElement).selectedIndex
  ];
  const list = [...groups.values()].sort(
    (a, b) => Number(b[field]) - Number(a[field]),
  );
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
            "位　#" +
            a.id +
            "</strong>" +
            grid(corpus[a.id - 1], [], true) +
            a.mode +
            "　総合 " +
            a.rank +
            "　" +
            (a[grade] ? grade : "UNRATED") +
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
    on("pick" + i, () => {
      input("size").value = String(a.size);
      choose(lib[a.size].indexOf(corpus[a.id - 1]));
      input("mode").value = a.mode;
      tab(1);
    }),
  );
}

tab(0);
generate(defaults, true);
