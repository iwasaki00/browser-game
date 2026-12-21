import { catalog } from "./adaptive.ts";
import { piece, complete, rowKey, type Dual, type Row } from "./dual.ts";
import { methods, grow, policy, type Weight } from "./dualGenerate.ts";
import { x, y } from "./geometry.ts";
import type { analyze } from "./dualWorker.ts";
import "./dual.css";
type Stat = {
  label: string;
  n: number;
  unique: number;
  fresh: number;
  eligible: number;
  quality: number;
};
type Data = {
  bank: (Dual & { id: string })[];
  basic: Stat[];
  rank: Stat[];
  modes: Stat[];
  weights: Weight[];
};
export async function openDual(root: HTMLElement) {
  if (root.childElementCount) return;
  root.innerHTML = "<p>研究データを読み込み中…</p>";
  let data: Data;
  try {
    data = await (await fetch("./dual94.json")).json();
  } catch {
    root.innerHTML = "<button>再読み込み</button>";
    root.querySelector("button")!.onclick = () => {
      root.innerHTML = "";
      void openDual(root);
    };
    return;
  }
  const ids = [532, ...Array.from({ length: 19 }, (_, i) => i + 1)];
  const opt = (v: number, t: string) =>
    '<option value="' + v + '">' + t + "</option>";
  const fields = (k: string) =>
    '<div class="dbar"><b>' +
    k +
    '</b><select aria-label="図形' +
    k +
    '" id="d' +
    k +
    '">' +
    ids
      .map((i) => opt(i, "#" + i + " · " + catalog[i - 1].length + "マス"))
      .join("") +
    '</select><input aria-label="個数' +
    k +
    '" type="number" id="dn' +
    k +
    '" min="1" max="6" value="2"><label><input type="checkbox" checked id="dr' +
    k +
    '">回転</label><label><input type="checkbox" checked id="df' +
    k +
    '">反転</label></div>';
  const table = (a: Stat[]) =>
    '<div class="scroll"><table><tr><th>条件</th><th>試行</th><th>一意</th><th>初出</th><th>適合</th><th>品質</th></tr>' +
    a
      .map(
        (t) =>
          "<tr>" +
          [t.label, t.n, t.unique, t.fresh, t.eligible, t.quality.toFixed(1)]
            .map((v) => "<td>" + v + "</td>")
            .join("") +
          "</tr>",
      )
      .join("") +
    "</table></div>";
  root.innerHTML = `<h2>DUAL SHAPE LAB</h2>
 <div class="panel"><div class="dbar">研究候補 <select aria-label="研究候補" id="dBank">${data.bank.map((p, i) => opt(i, i + 1 + " · " + p.id + "　" + p.pieces.map((t) => t.shape.length).join("＋") + "マス")).join("")}</select><button id="dLoad">開く</button></div>
 <details><summary>生成条件</summary>${fields("A")}${fields("B")}
 <div class="dbar"><select aria-label="生成方式" id="dMode">${methods.map((m, i) => opt(i + 1, m)).join("")}</select>Seed <input type="number" id="dSeed" value="94"><button id="dGen">生成</button></div>
 <small>D6は重点21組の学習済み個数・方式から選択。手動指定の個数を維持します。</small></details></div>
 <div class="panel" id="dView"><div id="dInfo"></div><div class="dbar" id="dTypes"></div><div id="dBoard"></div>
 <div id="dMsg" role="status"></div>
 <div class="dbar"><button id="dPut">確定</button><button id="dUndo">戻す</button><button id="dReset">試遊</button><button id="dAnswer">解答</button><button id="dAlt">別解</button></div></div>
 <div class="panel"><div id="dStatus"></div><div class="dbar"><button id="dCheck">一意性検証</button><button id="dStop">中止</button><button id="dPrev">前の手</button><button id="dNext">次の手</button></div>
 <div id="dStep"></div><details><summary>配置候補・面積と領域配分</summary><pre id="dProof"></pre></details>
 <div class="dbar"><button id="dJson">JSON</button><button id="dCsv">CSV</button></div></div>
 <details class="panel"><summary>重点21組 · 方式別比較（第4段階）</summary>${table(data.modes)}</details>
 <details class="panel"><summary>重点21組 · 適合件数順（第2段階）</summary>${table(data.rank)}</details>
 <details class="panel"><summary>全190組 · 基本調査</summary>${table(data.basic)}</details>`;
  const el = (id: string) => root.querySelector<HTMLElement>("#d" + id)!;
  const input = (id: string) => el(id) as HTMLInputElement;
  const num = (id: string) => Number(input(id).value);
  let current: Dual,
    report: ReturnType<typeof analyze> | undefined,
    worker: Worker | undefined;
  let selected: number[] = [],
    placed: Row[] = [],
    step = 0;
  function grid(cells: number[], unit: string) {
    const g = document.createElement("div");
    g.style.cssText =
      "display:grid;grid-template-columns:repeat(" +
      (1 + Math.max(...cells.map(x))) +
      "," +
      unit +
      ");gap:1px";
    return g;
  }
  function render(parts: Row[] = placed, manual = true, focus: number[] = []) {
    const w = Math.max(...current.cells.map(x)) + 1;
    const g = grid(current.cells, "1fr");
    g.style.width = "min(100%," + w * 45 + "px)";
    for (const c of current.cells) {
      const tile = document.createElement("button"),
        index = parts.findIndex((r) => r.cells.includes(c));
      tile.dataset.cell = String(c);
      tile.setAttribute("aria-label", "マス " + c);
      tile.style.gridArea = y(c) + 1 + " / " + (x(c) + 1);
      if (index >= 0) {
        const r = parts[index],
          a = r.shapeId === current.pieces[0].shapeId;
        tile.style.background = a ? "#6cded1" : "#ffcf84";
        tile.textContent = (a ? "A" : "B") + (index + 1);
      }
      if (selected.includes(c) || focus.includes(c)) tile.className = "dFocus";
      tile.disabled = !manual || index >= 0;
      tile.onclick = () => {
        selected = selected.includes(c)
          ? selected.filter((n) => n !== c)
          : [...selected, c];
        render();
        el("Msg").textContent = "選択 " + selected.length + "マス";
      };
      g.append(tile);
    }
    el("Board").replaceChildren(g);
    el("Types").replaceChildren();
    current.pieces.forEach((t, i) => {
      const mini = grid(t.shape, "12px");
      for (const c of t.shape) {
        const box = document.createElement("span");
        box.style.cssText =
          "height:12px;background:" +
          (i ? "#ffcf84" : "#6cded1") +
          ";grid-area:" +
          (y(c) + 1) +
          "/" +
          (x(c) + 1);
        mini.append(box);
      }
      el("Types").append(
        mini,
        (i ? "B" : "A") +
          " #" +
          t.shapeId +
          " ×" +
          t.count +
          "　残" +
          (t.count - parts.filter((r) => r.shapeId === t.shapeId).length),
      );
    });
    input("Put").disabled = input("Undo").disabled = !manual;
  }
  function reset() {
    placed = [];
    selected = [];
    step = 0;
    render();
    el("Msg").textContent = "マスをタップして確定";
    el("Step").textContent = "";
    el("Proof").textContent = report?.rows.map(rowKey).join("\n") || "";
  }
  function check() {
    worker?.terminate();
    report = undefined;
    reset();
    el("Status").textContent = "検証中…";
    input("Alt").disabled = true;
    const w = (worker = new Worker(
      new URL("./dualWorker.ts", import.meta.url),
      { type: "module" },
    ));
    w.onerror = () => {
      el("Status").textContent = "検証エラー";
      w.terminate();
      worker = undefined;
    };
    w.onmessage = (e) => {
      if (worker !== w) return;
      w.terminate();
      worker = undefined;
      const r: ReturnType<typeof analyze> = (report = e.data);
      el("Status").textContent =
        r.search.status +
        " / 独立 " +
        r.reference +
        (r.verified ? " 一致" : "") +
        " · " +
        r.search.nodes +
        " nodes · 品質 " +
        r.quality.score +
        " · " +
        r.logic.difficulty +
        " " +
        r.logic.status +
        " " +
        r.logic.steps.length +
        "手";
      input("Alt").disabled = r.search.solutions.length < 2;
      el("Proof").textContent = r.rows.map(rowKey).join("\n");
    };
    w.postMessage(current);
  }
  function load(p: Dual, title: string) {
    current = p;
    p.pieces.forEach((t, i) => {
      const k = i ? "B" : "A";
      input(k).value = String(t.shapeId);
      input("n" + k).value = String(t.count);
      input("r" + k).checked = t.rotate;
      input("f" + k).checked = t.flip;
    });
    input("Seed").value = String(p.seed);
    input("Mode").value = String(methods.indexOf(p.method) + 1);
    el("Info").textContent =
      title + " · " + p.method + " · " + p.cells.length + "マス";
    check();
  }
  el("Load").onclick = () => {
    const { id, format, kind, pieces, cells, method, seed } =
      data.bank[num("Bank")];
    load({ format, kind, pieces, cells, method, seed }, id);
  };
  el("Gen").onclick = () => {
    try {
      const types = ["A", "B"].map((k) =>
        piece(
          num(k),
          num("n" + k),
          input("r" + k).checked,
          input("f" + k).checked,
        ),
      );
      if (types.some((t) => t.count > 6) || !Number.isSafeInteger(num("Seed")))
        throw Error("個数は1〜6、Seedは整数");
      const m = num("Mode"),
        s = num("Seed"),
        ordered = types.slice().sort((a, b) => a.shapeId - b.shapeId);
      const mode =
        m === 6
          ? policy(
              data.weights,
              ordered.map((t) => t.shapeId).join("+"),
              ordered.map((t) => t.count).join("+"),
              s,
            ).mode
          : m;
      load(grow(types, s, mode), m === 6 ? "D6 →" : "生成");
      input("Mode").value = String(m);
    } catch (e) {
      el("Msg").textContent = String(e);
    }
  };
  el("Put").onclick = () => {
    const r = report?.rows.find(
      (t) =>
        t.cells.length === selected.length &&
        t.cells.every((c) => selected.includes(c)) &&
        placed.filter((v) => v.shapeId === t.shapeId).length <
          current.pieces.find((v) => v.shapeId === t.shapeId)!.count,
    );
    if (!r) {
      el("Msg").textContent = "形状・残数または検証状態を確認";
      return;
    }
    placed.push(r);
    selected = [];
    render();
    el("Msg").textContent = complete(current, placed)
      ? "COMPLETE"
      : "#" + r.shapeId + " 確定";
  };
  el("Undo").onclick = () => {
    if (!selected.length) placed.pop();
    selected = [];
    render();
    el("Msg").textContent = "";
  };
  el("Reset").onclick = reset;
  el("Check").onclick = check;
  el("Stop").onclick = () => {
    if (worker) {
      worker.terminate();
      worker = undefined;
      el("Status").textContent = "CANCELLED";
    }
  };
  ["Answer", "Alt"].forEach(
    (id, i) =>
      (el(id).onclick = () => {
        const sol = report?.search.solutions[i];
        if (sol) {
          selected = [];
          render(sol, false);
          el("Msg").textContent = i ? "別解" : "解答";
        }
      }),
  );
  ["Next", "Prev"].forEach(
    (id, i) =>
      (el(id).onclick = () => {
        if (!report) return;
        const v = report.logic.steps;
        step = Math.max(0, Math.min(v.length, step + (i ? -1 : 1)));
        if (!step) {
          reset();
          return;
        }
        const m = v[step - 1];
        selected = [];
        render(
          v
            .slice(0, step)
            .filter((t) => t.action === "PLACE")
            .map((t) => t.row),
          false,
          m.row.cells,
        );
        el("Msg").textContent = step + "/" + v.length + " " + m.rule;
        el("Step").textContent = m.hints.join(" → ");
        el("Proof").textContent = JSON.stringify(m, null, 2);
      }),
  );
  ["Json", "Csv"].forEach(
    (id, i) =>
      (el(id).onclick = () => {
        const a = document.createElement("a"),
          v = [...data.modes, ...data.rank, ...data.basic];
        const text = i
          ? [
              Object.keys(v[0]).join(","),
              ...v.map((r) => Object.values(r).join(",")),
            ].join("\n")
          : JSON.stringify({ current, report, ...data });
        a.download = i ? "dual94.csv" : "dual94.json";
        a.href = URL.createObjectURL(
          new Blob([text], { type: i ? "text/csv" : "application/json" }),
        );
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }),
  );
  el("Load").click();
}
