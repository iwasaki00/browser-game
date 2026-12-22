import { expose, type Problem } from "./generator.ts";
import { type Cells } from "./geometry.ts";
import { history5, summary } from "./analytics.ts";
import { read } from "./metrics.ts";
import { blank, type Result, stage } from "./guide.ts";
import { $, btn } from "./visual.ts";
let worker: Worker | undefined;
export function lab5(
  n: number,
  p: Problem | undefined,
  grid: (a: Cells, b?: Cells[]) => string,
  download: (k: string, a: unknown) => void,
) {
  if (n === 13) {
    const rows = history5();
    $("analytics").innerHTML =
      "<h1>PLAYER ANALYTICS</h1>" +
      btn("aj", "JSON ↓") +
      btn("ac", "CSV ↓") +
      '<pre style="white-space:pre-wrap;overflow-wrap:anywhere" id="stats5"></pre>';
    $("stats5").textContent =
      summary(rows) +
      "\n記録一覧\n" +
      rows.map((a) => JSON.stringify(a)).join("\n");
    $("aj").onclick = () => download("players.json", rows);
    $("ac").onclick = () => {
      const keys = [...new Set(rows.flatMap(Object.keys))];
      const quote = (v: unknown) =>
        '"' +
        String(v ?? "")
          .replace(/^[=+@\-\t\r]/, "'\$&")
          .replaceAll('"', '""') +
        '"';
      download(
        "players.csv",
        [
          keys.map(quote).join(","),
          ...rows.map((a) =>
            keys.map((k) => quote((a as Record<string, unknown>)[k])).join(","),
          ),
        ].join("\n"),
      );
    };
    return;
  }
  const saved = read<any>("sb4-current", null);
  $("hintLab").innerHTML =
    '<h1>HINT LAB</h1><p>通常プレイの途中状態を優先。入力は公開盤面・確定領域・辺のみ。結論の反対を仮定して解なしを確認すると verified が true になります。正解補助は使いません。</p><textarea style="width:100%;height:160px" id="raw5"></textarea>' +
    btn("analyse5", "推理開始") +
    btn("cancel5", "中止") +
    btn("save5", "JSON ↓") +
    '<div id="picture5"></div><pre style="white-space:pre-wrap;overflow-wrap:anywhere" id="report5"></pre>';
  const input = $("raw5") as HTMLTextAreaElement;
  if (saved || p)
    input.value = JSON.stringify({
      p: { ...expose(saved?.a ?? p!), dual: saved?.a.dual },
      s: { parts: saved?.parts ?? [], edges: saved?.edges ?? {} },
    });
  let data: unknown = null;
  $("save5").onclick = () => download("hint.json", data);
  $("cancel5").onclick = () => {
    worker?.terminate();
    $("report5").textContent = "中止";
  };
  $("analyse5").onclick = () => {
    worker?.terminate();
    try {
      const { p, s } = JSON.parse(input.value);
      if (
        !Array.isArray(p.cells) ||
        p.cells.length > 320 ||
        !Array.isArray(p.shape) ||
        p.shape.length > 10 ||
        !p.cells.every(Number.isSafeInteger)
      )
        throw Error();
      const w = (worker = new Worker(
        new URL("./guideWorker.ts", import.meta.url),
        { type: "module" },
      ));
      $("report5").textContent = "検証中";
      w.onmessage = ({ data: r }: { data: Result }) => {
        w.terminate();
        data = {
          p,
          s,
          ...r,
          stages: r.move ? [1, 2, 3].map((k) => stage(r.move!, k)) : [],
        };
        $("report5").textContent = JSON.stringify(data, null, 2);
        $("picture5").innerHTML = grid(p.cells, s.parts);
      };
      w.postMessage({
        task: "lab",
        p: { ...expose(p), dual: p.dual },
        s: { ...blank(), parts: s.parts, edges: s.edges },
      });
    } catch {
      $("report5").textContent = "入力を確認してください";
    }
  };
}
