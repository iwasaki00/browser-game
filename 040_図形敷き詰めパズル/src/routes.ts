import { medals } from "./badges.ts";
import { scan, type Entry } from "./bank.ts";
import { playable } from "./asset.ts";
import {
  journey,
  status,
  chapters,
  types,
  modes7,
  validLogs,
  shapeId,
  grade,
  tier,
  recommend,
  challenge,
  type Trial,
  type Log,
} from "./journey.ts";
import { read, save } from "./metrics.ts";
import { collection } from "./progress.ts";
import { hunt, options } from "./workshop.ts";
import { glyph } from "./art.ts";
import { $, btn } from "./visual.ts";
export const trialKey = "sb7-trial",
  trialSlot = "sb7-board";
export function getTrial() {
  const t = read<Trial | null>(trialKey, null);
  return t &&
    Array.isArray(t.ids) &&
    Array.isArray(t.results) &&
    t.results.length <= t.ids.length &&
    new Set(t.ids).size === t.ids.length &&
    t.results.every((r, i) => r.id === t.ids[i])
    ? t
    : null;
}
export async function pool() {
  const bank: Entry[] = [];
  await scan((a) => {
    if (playable(a) && a.count <= 20 && tier(a) >= 0) bank.push(a);
  });
  return bank.sort((a, b) => (a.number ?? 9999) - (b.number ?? 9999));
}
const summary = (t: Trial) =>
  t.results.length +
  " / " +
  t.ids.length +
  " 問 ・ " +
  Math.round(t.results.reduce((s, r) => s + r.ms, 0) / 1000) +
  " 秒 ・ ヒント " +
  t.results.reduce((s, r) => s + r.hints, 0) +
  "回";
const num = (id: string) => Number(($(id) as HTMLSelectElement).value);
import { paginate } from "./screen.ts";
let chapter = -1,
  pick = 0;
export async function nextRecommendation(current: Entry) {
  const history = read<Log[]>("sb4-history", []);
  const { picks } = recommend(
    (await pool()).filter((a) => !!a.dual === !!current.dual),
    history,
    pick === 8 ? 0 : pick,
    read("sb7-min", 10),
  );
  const busy = [trialSlot, "sb6-daily"].map(
    (key) => read<{ a: Entry } | null>(key, null)?.a.id,
  );
  return picks.find(({ a }) => a.key !== current.key && !busy.includes(a.id))
    ?.a;
}
export async function route(
  name: string,
  open: (a: Entry, source: string) => Promise<void>,
  resume: () => void,
) {
  const root = $("hall"),
    bank = await pool();
  if (!root.isConnected) return;
  const history = read<Log[]>("sb4-history", []),
    human = validLogs(bank, history);
  const current = ["sb4-current", "sb6-daily", trialSlot].map(
    (k) => read<{ a: Entry } | null>(k, null)?.a.id ?? "",
  );
  const state = (a: Entry) => status(a, history, current);
  const groups = journey(bank),
    states = collection(bank, history);
  const guard = (f: () => Promise<void>) => () =>
    f().catch((e) => alert(String(e)));
  const label = (a: Entry) =>
    grade(a) +
    " #" +
    (a.number ?? "∞") +
    " ・ 図形 " +
    (a.dual ? a.dual.pieces.map((t) => t.shapeId).join("＋") : shapeId(a));
  root.className = "routes";
  function cards(list: Entry[], source: string, notes: string[]) {
    paginate(
      source + chapter + ":" + pick,
      $("stages"),
      list.length,
      "rows",
      (first, size) => {
        const visible = list.slice(first, first + size);
        $("stages").innerHTML =
          visible
            .map((a, i) =>
              btn(
                "stage" + i,
                glyph(a.shape) +
                  "<span>" +
                  (source === "JOURNEY"
                    ? String(first + i + 1).padStart(2, "0") + "　"
                    : "") +
                  label(a) +
                  "<small>" +
                  notes[first + i] +
                  "</small></span>›",
              ),
            )
            .join("") || "対象の問題はありません";
        visible.forEach(
          (a, i) => ($("stage" + i).onclick = guard(() => open(a, source))),
        );
      },
    );
  }
  if (name === "journey" || name === "dashboard") {
    const dashboard = name === "dashboard";
    const n = groups.flat().filter((a) => state(a) >= 2).length;
    const values = [...states.values()];
    root.innerHTML =
      '<div class="figures"><strong>' +
      n +
      " <small>/ 130</small></strong>　旅の進捗</div>" +
      (dashboard
        ? "<p>図形 " +
          values.filter((x) => x >= 2).length +
          " / " +
          states.size +
          " 種クリア ・ 作品 " +
          bank.filter((a) => a.art).length +
          " 点</p><p>有効記録 " +
          human.length +
          " 件 ・ 実操作 " +
          Math.round(human.reduce((s, r) => s + r.active, 0) / 60000) +
          " 分" +
          " ・ おすすめ " +
          ["入門", "初級", "中級"][
            recommend(
              bank.filter((a) => !a.dual),
              history,
              0,
              read("sb7-min", 10),
            ).target
          ] +
          "</p>" +
          medals(bank, history, read("sb5-school", { done: [] }).done)
        : "") +
      '<div id="chapters">' +
      groups
        .map((g, i) => {
          const done = g.filter((a) => state(a) >= 2).length;
          return btn(
            "chapter" + i,
            "0" +
              (i + 1) +
              "<small>" +
              done +
              "/" +
              g.length +
              "</small>" +
              '<progress value="' +
              done +
              '" max="' +
              g.length +
              '"></progress>',
          );
        })
        .join("") +
      '</div><div id="chapterTitle"></div><div id="stages"></div>';
    if (dashboard) {
      const toggle = document.createElement("button");
      toggle.textContent = "章の進捗を見る";
      $("badges").after(toggle);
      const change = () => {
        root.classList.toggle("summaryView");
        toggle.textContent = root.classList.contains("summaryView")
          ? "章の進捗を見る"
          : "達成記録を見る";
      };
      toggle.onclick = change;
      change();
    }
    function select(i: number) {
      chapter = i;
      const list = groups[i],
        next = list.find((a) => state(a) < 2);
      groups.forEach((_, j) =>
        $("chapter" + j).classList.toggle("accent", i === j),
      );
      $("chapterTitle").innerHTML =
        "<h2>0" +
        (i + 1) +
        "　" +
        chapters[i] +
        " ・ " +
        Math.round(
          (list.filter((a) => state(a) >= 2).length / list.length) * 100,
        ) +
        "%" +
        "</h2>" +
        (next ? btn("suggest", "次のおすすめ　" + label(next)) : "全問完成 ✧");
      if (next) $("suggest").onclick = guard(() => open(next, "JOURNEY"));
      cards(
        list,
        "JOURNEY",
        list.map(
          (a) =>
            [
              "未プレイ",
              current.includes(a.id) ? "途中 ・ 再開可能" : "プレイ済み",
              "✓ クリア",
              "✧ ヒントなし",
            ][state(a)],
        ),
      );
    }
    groups.forEach(
      (_, i) =>
        ($("chapter" + i).onclick = () => {
          select(i);
          root.scrollTop = 0;
        }),
    );
    select(
      chapter >= 0
        ? chapter
        : Math.max(
            0,
            groups.findIndex((g) => g.some((a) => state(a) < 2)),
          ),
    );
  } else if (name === "recommend") {
    root.innerHTML =
      '<label>選び方<select id="pick">' +
      options([...types, "DUAL（暫定）"]) +
      '</select></label><label>個人向け推薦を始める件数<input id="minimum" type="number" min="1" max="200" value="10"></label><p id="why"></p><div id="stages"></div><div id="moreShapes"></div>';
    const input = $("minimum") as HTMLInputElement;
    ($("pick") as HTMLSelectElement).selectedIndex = pick;
    input.value = String(read("sb7-min", 10));
    function draw() {
      const threshold = Math.max(
        1,
        Math.min(200, Math.round(num("minimum") || 10)),
      );
      input.value = String(threshold);
      save("sb7-min", threshold);
      const type = (pick = num("pick")),
        { personal, n, picks, target } = recommend(
          bank.filter((a) => !!a.dual === (type === 8)),
          history,
          type === 8 ? 0 : type,
          threshold,
        );
      $("why").textContent =
        (type === 8 ? "DUAL 暫定 ・ " : "") +
        (personal ? "個人向け" : "一般推薦 ・ 個人化は限定的") +
        "（有効 " +
        n +
        "件 / 暫定目安 " +
        threshold +
        "件）　目安 " +
        (type === 8 ? ["D-A", "D-B", "D-C"] : ["入門", "初級", "中級"])[target];
      cards(
        picks.map((p) => p.a),
        "RECOMMEND",
        picks.map((p) => p.reason),
      );
      $("moreShapes").innerHTML =
        type === 6 ? btn("seek", "未検証の図形を探す") : "";
      if ($("seek"))
        $("seek").onclick = guard(async () => {
          const box = $("moreShapes");
          const fresh = await hunt(bank, states, 1, box);
          if (!box.isConnected || num("pick") !== 6) return;
          if (fresh.length) {
            cards(fresh, "RECOMMEND", ["新たに一意性を検証した未収集の図形"]);
            box.textContent = "";
          } else
            box.textContent = "今回の条件では新しい問題を取得できませんでした";
        });
    }
    input.onchange = draw;
    $("pick").onchange = draw;
    draw();
  } else {
    const t = getTrial(),
      active = t && t.results.length < t.ids.length;
    root.innerHTML =
      (t
        ? '<section class="figures"><small>' +
          modes7[t.mode] +
          " ・ " +
          (active ? "中断中" : "結果") +
          "</small><p>" +
          summary(t) +
          "</p>" +
          (active ? btn("continueTrial", "再開する") : "") +
          "<details><summary>セッション " +
          t.id.replace(/[^a-z0-9-]/gi, "") +
          "</summary>" +
          t.results
            .map(
              (r, i) =>
                "<p>" +
                (i + 1) +
                "　" +
                Math.round(r.ms / 1000) +
                "秒 ・ ヒント " +
                r.hints +
                "回" +
                (r.answer ? " ・ 正解参照" : "") +
                "</p>",
            )
            .join("") +
          "</details></section>"
        : "") +
      '<label>チャレンジ<select id="trialMode">' +
      options(modes7) +
      '</select></label><label id="tech">技法<select id="technique">' +
      options(["L1 唯一候補", "L2 候補消去"]) +
      '</select></label><p id="brief"></p>' +
      btn("launch", "開始する →") +
      '<p id="notice"></p>';
    if (active) $("continueTrial").onclick = resume;
    const launch = $("launch") as HTMLButtonElement;
    function preview() {
      const m = num("trialMode"),
        rows = challenge(bank, m, history, num("technique") + 1);
      $("tech").style.display = m === 4 ? "" : "none";
      $("brief").textContent =
        [
          "小さな盤面で気軽に",
          "推理手数や難易度を段階的に",
          "ひとつの図形、異なる盤面",
          "未クリアの図形を集めよう。不足分は生成を試みます",
          "選んだ技法の使用実績あり",
          "充填率・縦横比・対称性で選出",
          "ヒントなしが目標。いつでも通常に切替可能",
        ][m] +
        " ・ " +
        rows.length +
        "問 / 目標" +
        (m === 1 ? 10 : 5) +
        "問";
      launch.disabled = !rows.length && m !== 3;
    }
    $("trialMode").onchange = preview;
    $("technique").onchange = preview;
    preview();
    launch.onclick = guard(async () => {
      if (
        active &&
        !confirm("中断中のチャレンジを新しいセットで置き換えますか？")
      )
        return;
      const mode = num("trialMode"),
        level = num("technique") + 1;
      const rows = challenge(bank, mode, history, level);
      launch.disabled = true;
      try {
        if (mode === 3 && rows.length < 5)
          rows.push(
            ...(await hunt(bank, states, 5 - rows.length, $("notice"))),
          );
        if (!root.isConnected) return;
        $("notice").textContent = "提供可能 " + rows.length + "問";
        if (
          !rows.length ||
          (rows.length < (mode === 1 ? 10 : 5) &&
            !confirm(rows.length + "問で開始しますか？"))
        )
          return;
        const trial: Trial = {
          id:
            Date.now().toString(36) +
            "-" +
            Math.random().toString(36).slice(2, 8),
          mode,
          level,
          ids: rows.map((a) => a.id),
          results: [],
          normal: false,
        };
        if (!save(trialKey, trial)) throw Error("セッションを保存できません");
        save(trialSlot, null);
        await open(rows[0], "TRIAL");
      } finally {
        launch.disabled = false;
      }
    });
  }
}
