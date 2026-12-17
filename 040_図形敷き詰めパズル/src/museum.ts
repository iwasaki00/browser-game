import { scan, update, backup, restore, type Entry } from "./bank.ts";
import { playable } from "./asset.ts";
import { enumerate, key } from "./geometry.ts";
import { levels } from "./quality.ts";
import { themes, dayJST, streak, daily, collection } from "./progress.ts";
import { artwork, download, glyph, png } from "./art.ts";
import { style, sync, audition, defaults6 } from "./sound.ts";
import { read } from "./metrics.ts";
import { $, btn } from "./visual.ts";
const label = (a: Entry) =>
  ["入門", "初級", "中級", "上級", "超上級"][levels.indexOf(a.grade)] ?? "";
const options = (list: string[]) =>
  list.map((t, i) => '<option value="' + i + '">' + t + "</option>").join("");
const themeSelect = (id: string) =>
  '<select aria-label="テーマ" id="' +
  id +
  '">' +
  options(themes) +
  "</select>";
export function themeControl(id: string, onChange = () => {}) {
  const el = $(id) as HTMLSelectElement;
  el.value = String(style.theme);
  el.onchange = () => {
    style.theme = el.selectedIndex;
    sync();
    onChange();
  };
}
const safe = (fn: () => Promise<unknown>) => () =>
  fn().catch((e) => alert(String(e)));
export function settings() {
  $("preferences").innerHTML =
    "<h2>見た目</h2><label>テーマ" +
    themeSelect("theme") +
    '</label><label>演出<select id="motion">' +
    options(["オフ", "控えめ", "標準"]) +
    '</select></label><label>拡大時のマス幅<select id="zoomPref">' +
    options(["64 px", "76 px", "96 px"]) +
    '</select></label><label>配置プレビュー<select id="offset">' +
    options(["指の位置", "1マス上", "2マス上"]) +
    '</select></label><h2>サウンド</h2><label>全体ミュート<input id="mute" type="checkbox"></label><label>効果音<input id="sound" type="checkbox"></label><label>音量<input type="range" min="0" max="100" id="volume"></label><label>確定音<select id="tone">' +
    options(["テーマに合わせる", "グラス", "ウッド", "ドロップ", "電子音"]) +
    "</select></label>" +
    btn("listen", "試聴") +
    '<h2>保存と管理</h2><label>推理ヒントを表示<input type="checkbox" id="visibleHint"></label><p>問題・作品・収集状況を保存します。回答途中の盤面と端末の操作履歴は含みません。</p>' +
    btn("export6", "バックアップ") +
    '<label class="import">復元するファイル<input type="file" id="restore6"></label><p id="feedback6"></p>' +
    btn("default6", "表示・音の設定を初期化") +
    '<a href="?lab">DEBUG LAB ↗</a>';
  themeControl("theme");
  for (const k of ["mute", "sound", "hint"] as const) {
    const el = $(k === "hint" ? "visibleHint" : k) as HTMLInputElement;
    el.checked = style[k];
    el.onchange = () => {
      style[k] = el.checked;
      sync();
    };
  }
  for (const k of ["volume", "tone", "motion", "zoom", "offset"] as const) {
    const el = $(k === "zoom" ? "zoomPref" : k) as HTMLInputElement;
    el.value = String(
      k === "zoom" ? [64, 76, 96].indexOf(style.zoom) : style[k],
    );
    el.oninput = () => {
      style[k] =
        k === "zoom" ? [64, 76, 96][Number(el.value)] : Number(el.value);
      sync();
    };
  }
  $("listen").onclick = () => {
    const available = audition();
    $("listen").textContent =
      style.mute || !style.sound
        ? "消音中"
        : available
          ? "もう一度試聴"
          : "この環境では音声を利用できません";
  };
  $("default6").onclick = () => {
    Object.assign(style, defaults6);
    sync();
    settings();
  };
  $("export6").onclick = safe(async () =>
    download(await backup(), "SHAPE-BANK.jsonl"),
  );
  $("restore6").onchange = safe(async () => {
    const file = ($("restore6") as HTMLInputElement).files?.[0];
    if (!file) return;
    $("feedback6").textContent = "読み込み中…";
    const r = await restore(file, () => true, true);
    $("feedback6").textContent =
      "追加 " + r.added + " ・照合 " + r.duplicates + " ・無効 " + r.invalid;
  });
}
async function all() {
  const items: Entry[] = [];
  await scan((a) => {
    if ((playable(a) && a.count <= 20) || a.art) items.push(a);
  });
  return items;
}
function pager(id: string, n: number, draw: (page: number) => void, size = 12) {
  let page = 0;
  function show() {
    $(id).innerHTML =
      n > size
        ? btn("backPage", "‹ 前") +
          "　" +
          (page + 1) +
          " / " +
          Math.ceil(n / size) +
          "　" +
          btn("nextPage", "次 ›")
        : "";
    if (n > size) {
      $("backPage").onclick = () => {
        page = Math.max(0, page - 1);
        show();
      };
      $("nextPage").onclick = () => {
        page = Math.min(Math.ceil(n / size) - 1, page + 1);
        show();
      };
    }
    draw(page);
  }
  show();
}
export async function gallery() {
  const items = (await all()).filter((a) => a.art);
  const panel = $("hall");
  panel.innerHTML =
    '<div class="filters"><select id="order">' +
    options(["新しい順", "古い順", "お気に入り"]) +
    '</select><select id="area">' +
    options([
      "全サイズ",
      ...Array.from({ length: 6 }, (_, i) => i + 3 + "マス"),
    ]) +
    '</select><select id="rank">' +
    options(["全難易度", "入門", "初級", "中級"]) +
    '</select></div><div id="exhibit"></div><div class="cards" id="walls"></div><div id="pages"></div>';
  const idx = (id: string) => ($(id) as HTMLSelectElement).selectedIndex;
  function show() {
    const n = idx("area"),
      rank = idx("rank"),
      order = idx("order");
    const rows = items
      .filter(
        (a) =>
          (!n || n + 2 === a.shape.length) &&
          (!rank || a.grade === levels[rank - 1]) &&
          (order !== 2 || a.favorite),
      )
      .sort(
        (a, b) => (order === 1 ? 1 : -1) * (a.art!.last.at - b.art!.last.at),
      );
    $("exhibit").innerHTML = "";
    pager("pages", rows.length, (page) => {
      const group = rows.slice(page * 12, page * 12 + 12);
      $("walls").innerHTML =
        group
          .map((a, i) =>
            btn(
              "art" + i,
              "<canvas></canvas>" +
                (a.favorite ? "★ " : "") +
                label(a) +
                " #" +
                (a.number ?? "∞"),
            ),
          )
          .join("") || '<p class="wide">完成した作品がここに並びます。</p>';
      group.forEach((a, i) => {
        const b = $("art" + i);
        artwork(b.querySelector("canvas")!, a, a.art!.last.theme);
        b.onclick = () => detail(a);
      });
    });
  }
  function detail(a: Entry) {
    const art = a.art!,
      el = $("exhibit");
    el.innerHTML =
      '<canvas id="master"></canvas><p>' +
      label(a) +
      " #" +
      (a.number ?? "∞") +
      "　" +
      a.shape.length +
      "マス × " +
      a.count +
      "　" +
      a.clears +
      "回完成</p>" +
      themeSelect("previewTheme") +
      btn("artFav", a.favorite ? "★" : "☆") +
      btn("png", "PNG保存") +
      btn("closeArt", "閉じる") +
      "<details><summary>クリア履歴</summary>" +
      [...art.runs]
        .reverse()
        .map(
          (r) =>
            "<p>" +
            new Date(r.at).toLocaleString("ja-JP") +
            " ・" +
            Math.round(r.ms / 1000) +
            "秒 ・ヒント " +
            r.hints +
            "</p>",
        )
        .join("") +
      "</details>";
    const select = $("previewTheme") as HTMLSelectElement;
    select.selectedIndex = art.last.theme;
    const render = () =>
      artwork($("master") as HTMLCanvasElement, a, select.selectedIndex, 900);
    select.onchange = render;
    render();
    $("png").onclick = safe(() => png(a, select.selectedIndex));
    $("artFav").onclick = safe(async () => {
      await update(a, { favorite: !a.favorite });
      a.favorite = !a.favorite;
      show();
      if (a.favorite || idx("order") !== 2) detail(a);
    });
    $("closeArt").onclick = () => (el.innerHTML = "");
    el.scrollIntoView({ block: "start" });
  }
  for (const k of ["area", "rank", "order"]) $(k).onchange = show;
  show();
}
export async function collect() {
  const lib = enumerate(),
    items = (await all()).filter(playable);
  const states = collection(items, read("sb4-history", []));
  const last = read<{ a: Entry } | null>("sb4-current", null);
  if (last) {
    const k = key(last.a.shape);
    states.set(k, Math.max(1, states.get(k) ?? 0));
  }
  const found = [...states.values()].filter((n) => n > 0).length,
    done = [...states.values()].filter((n) => n >= 2).length;
  const sizes = [3, 4, 5, 6, 7, 8];
  $("hall").innerHTML =
    '<div class="figures"><strong>' +
    done +
    " <small>/ " +
    states.size +
    "</small></strong> 検証済みのうちクリア<br>全531種　・　発見 " +
    found +
    '種</div><p>初期セット85種。無限パズルなどで対象が増えます。</p><div class="sizes">' +
    sizes
      .map((n) =>
        btn(
          "size" + n,
          n +
            "マス<br>" +
            lib[n].filter((b) => (states.get(key(b)) ?? 0) >= 2).length +
            " / " +
            lib[n].length,
        ),
      )
      .join("") +
    '</div><div id="collection" class="cards"></div><div id="pages"></div>';
  function show(n: number) {
    for (const j of sizes) $("size" + j).classList.toggle("accent", j === n);
    pager(
      "pages",
      lib[n].length,
      (page) => {
        $("collection").innerHTML = lib[n]
          .slice(page * 18, page * 18 + 18)
          .map((b) => {
            const v = states.get(key(b));
            return (
              '<div class="specimen s' +
              (v ?? 0) +
              '">' +
              glyph(b) +
              "<small>" +
              (v === undefined
                ? "未発見・未検証"
                : ["未発見", "出題済み", "✓ クリア", "✧ ヒントなし"][v]) +
              "</small></div>"
            );
          })
          .join("");
      },
      18,
    );
  }
  sizes.forEach((n) => ($("size" + n).onclick = () => show(n)));
  show(3);
}
export async function today(
  begin: (a: Entry, day: string) => void,
  resume: () => void,
) {
  const day = dayJST(),
    { index } = daily(day);
  const entries = await all(),
    stock: Entry[] = await (await fetch("./set.json")).json();
  const target = stock[index],
    p = entries.find((a) => a.key === target.key);
  const done = [...new Set(entries.flatMap((a) => a.art?.days ?? []))]
    .sort()
    .reverse();
  const saved = read<{ a: Entry; day: string } | null>("sb6-daily", null);
  const continuing = saved?.day === day && saved.a.key === target.key;
  $("hall").innerHTML =
    '<article class="day"><small>' +
    day +
    "　JST</small><h2>" +
    label(target) +
    "　#" +
    (index + 1) +
    "</h2>" +
    glyph(target.cells) +
    "<p>" +
    target.shape.length +
    "マス × " +
    target.count +
    "個</p>" +
    btn(
      "dailyStart",
      continuing
        ? "続きから"
        : done.includes(day)
          ? "✓ もう一度遊ぶ"
          : "今日の問題を遊ぶ",
    ) +
    "</article><h3>" +
    streak(done, day) +
    "日連続クリア</h3><details><summary>過去のクリア日</summary>" +
    done.map((d) => "<p>" + d + "</p>").join("") +
    "</details>";
  $("dailyStart").onclick = () => {
    if (day !== dayJST()) {
      void today(begin, resume);
      return;
    }
    if (continuing) resume();
    else begin(p ?? { ...target, number: index + 1 }, day);
  };
}
