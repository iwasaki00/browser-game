import { key, type Cells } from "./geometry.ts";
import { shapeId, grade } from "./journey.ts";
import { insert, type Entry } from "./bank.ts";
import type { Order } from "./forge.ts";
import { glyph } from "./art.ts";
import { $, btn } from "./visual.ts";
import { read, save } from "./metrics.ts";
type Rank = {
  id: number;
  size: number;
  key: string;
  mode: Order["mode"];
  position: number;
  n: number;
  success: number;
  unique: number;
  distinctRate: number;
  old: number[];
};
export const ranks = async (): Promise<Rank[]> =>
  (await fetch("./ranks.json")).json();
export type Open = (a: Entry) => Promise<void>;
let cancel = () => {};
export function stopForge() {
  cancel();
}
async function generate(order: Order, items: Entry[]) {
  cancel();
  const w = new Worker(new URL("./forgeWorker.ts", import.meta.url), {
    type: "module",
  });
  return new Promise<Entry | null>((resolve, reject) => {
    function end(a: Entry | null) {
      clearTimeout(timer);
      w.terminate();
      cancel = () => {};
      resolve(a);
    }
    const timer = setTimeout(() => end(null), order.budget);
    cancel = () => {
      end(null);
    };
    w.onmessage = (e) => end(e.data);
    w.onerror = () => {
      clearTimeout(timer);
      w.terminate();
      reject(Error("生成処理を開始できません"));
    };
    w.postMessage({ order, seen: items.map((a) => a.key) });
  });
}
export async function hunt(
  items: Entry[],
  states: Map<string, number>,
  count: number,
  host: HTMLElement,
) {
  const rows = (await ranks())
    .filter((a) => !states.has(a.key))
    .slice(0, Math.min(10, count + 5));
  const found: Entry[] = [];
  for (const a of rows) {
    if (!host.isConnected || found.length === count) break;
    host.textContent = "未収集の図形 #" + a.id + " を検証中…";
    const item = await generate(
      {
        id: a.id,
        size: a.size,
        grade: "EASY",
        count: 5,
        r: true,
        f: true,
        mode: a.mode,
        attempts: 12,
        budget: 1300,
      },
      items,
    );
    if (host.isConnected && item && (await insert(item))) {
      items.push(item);
      found.push(item);
      states.set(a.key, 0);
    }
  }
  return found;
}
export function discover(a: Entry) {
  if (a.dual) {
    for (const t of a.dual.pieces)
      discover({ ...a, dual: undefined, shape: t.shape });
    return;
  }
  const id = shapeId(a),
    recent = read<number[]>("sb7-recent", []);
  const seen = read<number[]>("sb7-seen", []);
  if (!seen.includes(id)) {
    save("sb7-seen", [...seen, id]);
    if (a.plays || a.clears) return;
    save("sb7-recent", [id, ...recent].slice(0, 6));
  }
}
export const options = (arr: string[]) =>
  arr.map((v, i) => '<option value="' + i + '">' + v + "</option>").join("");
import { paginate } from "./screen.ts";
export async function workshop(
  shape: Cells,
  items: Entry[],
  open: Open,
  back: () => void,
) {
  const id = shapeId({ shape }),
    host = $("hall");
  const matches = items
    .filter(
      (a) => shapeId(a) === id || a.dual?.pieces.some((t) => t.shapeId === id),
    )
    .sort((a, b) => Number(!a.number) - Number(!b.number));
  const modes = [
    "指定なし",
    "COMPACT",
    "RECTANGLE",
    "IRREGULAR",
    "RANDOM",
    "HYBRID",
  ];
  host.innerHTML =
    btn("backShapes", "‹ 図鑑") +
    '<div class="specimen">' +
    glyph(shape) +
    "図形 #" +
    id +
    " ・ " +
    shape.length +
    'マス</div><details id="matches"><summary>既存の問題と生成実績</summary><p id="prior"></p><div id="matched"></div></details><form id="forge"><label>難易度<select id="want">' +
    options(["入門", "初級", "中級"]) +
    '</select></label><label>図形数<input id="copies" type="number" min="2" max="20" required value="3"></label><label>回転<input id="allowR" type="checkbox" checked></label><label>反転<input id="allowF" type="checkbox" checked></label><label>盤面の生成方式<select id="formMode">' +
    options(modes) +
    '</select></label><label>最大試行数<input type="number" required min="1" max="500" value="50" id="tries"></label><label>制限秒数<input type="number" required min="1" max="30" value="5" id="budget"></label><button class="accent" id="produce">指定条件で生成</button></form><p role="status" id="outcome"></p>';
  scrollTo(0, 0);
  $("backShapes").onclick = () => {
    cancel();
    back();
  };
  const list = $("matched");
  function draw() {
    paginate("matched" + id, list, matches.length, "list", (first, size) => {
      const visible = matches.slice(first, first + size);
      list.innerHTML =
        visible
          .map((a, i) =>
            btn(
              "found" + i,
              grade(a) +
                " #" +
                (a.number ?? "∞" + (i + 1)) +
                " ×" +
                a.count +
                (a.clears ? " ✓" : ""),
            ),
          )
          .join("") || "未検証";
      visible.forEach(
        (a, i) =>
          ($("found" + i).onclick = () => {
            cancel();
            void open(a);
          }),
      );
    });
  }
  draw();
  const prior = $("prior");
  void ranks()
    .then((rows) => {
      const r = rows.find((a) => a.id === id);
      if (!r) {
        prior.textContent = "旧実験の対象外";
        return;
      }
      prior.textContent =
        "旧実験 " +
        r.n +
        "回 ・ 生成 " +
        r.success +
        " ・ 一意 " +
        r.unique +
        " ・ 非重複一意 " +
        (100 * r.distinctRate).toFixed(1) +
        "% ・ 推奨 " +
        r.mode +
        "（現行の出題保証なし）";
    })
    .catch(() => (prior.textContent = "旧実験の読み込みに失敗"));
  const num = (id: string) => Number(($(id) as HTMLInputElement).value);
  $("forge").onsubmit = async (e) => {
    e.preventDefault();
    const out = $("outcome"),
      button = $("produce") as HTMLButtonElement;
    button.disabled = true;
    out.textContent = "一意性を検証中…";
    try {
      const a = await generate(
        {
          id,
          size: shape.length,
          grade: ["BEGINNER", "EASY", "NORMAL"][num("want")],
          count: num("copies"),
          r: ($("allowR") as HTMLInputElement).checked,
          f: ($("allowF") as HTMLInputElement).checked,
          attempts: num("tries"),
          budget: num("budget") * 1000,
          mode: (num("formMode")
            ? modes[num("formMode")]
            : undefined) as Order["mode"],
        },
        items,
      );
      if (!out.isConnected) return;
      if (!a || !(await insert(a))) {
        out.textContent =
          "指定条件で新しい一意解を取得できませんでした。試行数や条件を変更して再試行できます。";
        return;
      }
      matches.unshift(a);
      items.push(a);
      draw();
      ($("matches") as HTMLDetailsElement).open = false;
      out.innerHTML = btn("generated", "検証済み ・ 今すぐ遊ぶ →");
      $("generated").onclick = () => void open(a);
    } catch (err) {
      out.textContent = String(err);
    } finally {
      button.disabled = false;
    }
  };
}
