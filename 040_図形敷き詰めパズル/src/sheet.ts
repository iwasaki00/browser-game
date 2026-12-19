import { artwork, download } from "./art.ts";
import type { Entry } from "./bank.ts";
import { dayJST, themes } from "./progress.ts";
import { options } from "./workshop.ts";
import { shapeId } from "./journey.ts";
import { $, btn } from "./visual.ts";
export function boardEditor() {
  const selected = new Set<Entry>();
  const el = $("editor");
  el.innerHTML =
    '<small>作品をタップして選択・解除</small><button id="sheetOptions">配置と表示</button><dialog id="sheetDialog" aria-label="配置と表示"><header>配置と表示<button id="sheetDone">閉じる</button></header><label>配置<select id="gridSize">' +
    options(["2 × 2", "3 × 3", "4 × 4"]) +
    '</select></label><label>背景<input type="color" id="paper" value="#102336"></label><label>テーマ<select id="sheetTheme">' +
    options(["完成時", ...themes]) +
    '</select></label><label>間隔<input id="spacing" type="range" min="0" max="42" value="14"></label>' +
    ["作品名", "問題番号", "完成日"]
      .map(
        (s, i) =>
          "<label>" +
          s +
          '<input type="checkbox" checked id="caption' +
          i +
          '"></label>',
      )
      .join("") +
    '</dialog><p id="total"></p><canvas id="montage"></canvas>' +
    btn("saveSheet", "まとめてPNG保存") +
    btn("emptySheet", "選択解除");
  const dialog = $("sheetDialog") as HTMLDialogElement;
  $("sheetOptions").onclick = () => dialog.showModal();
  $("sheetDone").onclick = () => dialog.close();
  const input = (id: string) => $(id) as HTMLInputElement;
  const size = () => Number(input("gridSize").value) + 2;
  function draw() {
    const n = size(),
      gap = Number(input("spacing").value),
      theme = Number(input("sheetTheme").value);
    const c = $("montage") as HTMLCanvasElement;
    c.width = c.height = 1800;
    const ctx = c.getContext("2d")!,
      u = (c.width - gap * (n + 1)) / n;
    ctx.fillStyle = input("paper").value;
    ctx.fillRect(0, 0, 1800, 1800);
    const tmp = document.createElement("canvas");
    [...selected].slice(0, n * n).forEach((a, i) => {
      const x = gap + (i % n) * (u + gap),
        y = gap + Math.floor(i / n) * (u + gap);
      artwork(tmp, a, theme ? theme - 1 : a.art!.last.theme, Math.ceil(u));
      ctx.drawImage(tmp, x, y, u, u);
      const text = [
        "図形 " + shapeId(a) + " の作品",
        "#" + (a.number ?? a.seed),
        dayJST(a.art!.last.at),
      ]
        .filter((_, j) => input("caption" + j).checked)
        .join("　");
      if (text) {
        ctx.fillStyle = "#071525e6";
        ctx.fillRect(x, y + u * 0.91, u, u * 0.09);
        ctx.fillStyle = "white";
        ctx.textAlign = "center";
        ctx.font = Math.floor(u * 0.043) + "px sans-serif";
        ctx.fillText(text, x + u / 2, y + u * 0.97, u * 0.94);
      }
    });
    $("total").textContent =
      selected.size +
      " / " +
      n * n +
      " 点" +
      (selected.size > n * n ? "　配置を広げるか選択を減らしてください" : "");
    ($("saveSheet") as HTMLButtonElement).disabled =
      !selected.size || selected.size > n * n;
  }
  el.onchange = draw;
  $("sheet").ontoggle = () => {
    if (($("sheet") as HTMLDetailsElement).open) draw();
  };
  $("saveSheet").onclick = () =>
    ($("montage") as HTMLCanvasElement).toBlob((b) =>
      b ? download(b, "collection.png") : alert("PNG変換に失敗しました"),
    );
  $("emptySheet").onclick = () => {
    selected.clear();
    $("walls")
      .querySelectorAll("button")
      .forEach((b) => b.classList.remove("accent"));
    draw();
  };
  return (a: Entry, b: HTMLElement, render = false) => {
    if (!render) {
      if (selected.has(a)) selected.delete(a);
      else if (selected.size < size() ** 2) selected.add(a);
      else return alert("先に配置を大きくするか選択を解除してください");
      draw();
    }
    b.classList.toggle("accent", selected.has(a));
  };
}
