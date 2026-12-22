import { read, save } from "./metrics.ts";
import { type Public } from "./solver.ts";
import { type Move } from "./guide.ts";
import { rotate, flip, norm, type Cells } from "./geometry.ts";
import { $, btn, illustrate, mark, candidates } from "./visual.ts";
type Item = { number: number; p: Public; steps: Move[] };
const titles = [
  "基本操作とクリア",
  "回転と反転",
  "端・角に注目",
  "置けるのは1通り",
  "確定の連鎖",
  "置けない候補",
  "面積で考える",
  "同じ領域を探す",
  "市松の制約",
  "総合練習",
];
const intro = [
  "同じ形を繰り返し、重なりも隙間もなく全マスを埋めます。",
  "回転は右に90度。反転は鏡のように左右を入れ替えます。",
  "外側にはみ出す向きを除くと、候補が絞れます。",
  "注目マスを覆える置き方を数えます。",
  "決まった場所を除くと、次の1通りが見つかります。",
  "他のマスをふさぐ置き方は使えません。",
  "分かれた区画の広さは図形の面積の倍数になります。",
  "すべての候補に入るマスどうしは分けられません。",
  "白黒交互に塗り、図形ごとの黒マス数を足してみます。",
  "置けない候補を消し、最後まで埋めてみましょう。",
];
import { dualIntro } from "./dualPlay.ts";
export async function lessons(
  app: HTMLElement,
  tiles: (c: Cells, mini?: boolean) => string,
  home: () => void,
) {
  const data: Item[][] = await (await fetch("./lessons.json")).json();
  const state = read("sb5-school", {
    done: [] as number[],
    index: 0,
    practice: 0,
    step: 0,
    complete: false,
  });
  function choose() {
    app.innerHTML =
      btn("backHome", "‹ ホーム") +
      "<h2>遊び方・推理レッスン</h2>" +
      btn("continueLesson", "前回の続き") +
      "<p>各課のガイドに続き、練習に正解すると ✓ がつきます。</p><details><summary>DUALの遊び方</summary><p>" +
      dualIntro +
      "</p></details><details><summary>通常プレイの操作ガイド</summary><p>画面下の操作方法ボタンから4方式を選んで切り替えます。見本と同じ形なら置けますが、残りも埋まるとは限りません。</p><p>形が違うと置けません。先で行き詰まったら「推理ヒント」で注目・理由・結論の順に確認できます。</p><p>メモは仮の印。結合の●は同じ領域、境界の太線は別の領域という確定情報です。</p></details>" +
      '<div class="school">' +
      titles
        .map((v, i) =>
          btn(
            "lesson" + i,
            (state.done.includes(i) ? "✓ " : "") +
              String(i + 1).padStart(2, "0") +
              "　" +
              v,
          ),
        )
        .join("") +
      "</div>" +
      (state.complete ? "全レッスン修了" : "");
    $("backHome").onclick = home;
    $("continueLesson").onclick = () =>
      open(state.index, state.practice, state.step);
    titles.forEach((_, i) => ($("lesson" + i).onclick = () => open(i, 0)));
  }
  function open(i: number, j: number, step = 0) {
    if (i < 0 || i >= data.length) return choose();
    Object.assign(state, { index: i, practice: j, step });
    save("sb5-school", state);
    const { p, steps: all, number } = data[i][j],
      steps = i === 9 ? all.slice(0, step + 1) : all,
      m = steps[steps.length - 1];
    const more = i === 9 && steps.length < all.length;
    app.innerHTML =
      "<header>" +
      btn("choose", "‹ レッスン選択") +
      "<b>" +
      titles[i] +
      "</b></header><p>" +
      intro[i] +
      "</p><small>一意解 #" +
      number +
      (i === 9
        ? "　総合 " + steps.length + " / " + all.length
        : " の局所例　") +
      (j ? "練習" : "ガイド") +
      '</small><div id="lessonShape"></div><div id="lessonBoard">' +
      tiles(p.cells) +
      '</div><p id="ask"></p><div id="challenge"></div><p id="feedback" role="status"></p><div id="navigation">' +
      btn("before", "前へ") +
      btn("advance", "次へ") +
      btn("skipL", "スキップ") +
      btn("restart", "最初から") +
      "</div>";
    const board = $("lessonBoard"),
      panel = $("challenge"),
      next = $("advance") as HTMLButtonElement;
    next.disabled = true;
    $("choose").onclick = choose;
    $("before").onclick = () => open(j ? i : i - 1, j ? 0 : 1);
    $("skipL").onclick = () => open(i + 1, 0);
    $("restart").onclick = () => open(i, 0);
    next.onclick = () =>
      more ? open(i, j, step + 1) : open(j ? i + 1 : i, j ? 0 : 1);
    let shape = p.shape,
      finished = false;
    const display = () => {
      $("lessonShape").innerHTML = tiles(shape, true);
    };
    display();
    for (const b of m.fixed) for (const q of b) mark(board, q, "previous");
    if (steps.length > 1) {
      const details = document.createElement("details");
      details.innerHTML =
        "<summary>ここまでの推理</summary>" +
        steps
          .slice(0, -1)
          .map((t) => "<p>" + t.focus + t.detail + t.conclusion + "</p>")
          .join("");
      board.before(details);
    }
    function pass() {
      finished = true;
      next.disabled = false;
      next.className = "accent";
      $("feedback").textContent = "✓ 正解　" + m.detail + " " + m.conclusion;
      illustrate(board, m, 3);
      panel.className = "";
      panel.replaceChildren(candidates(board, m));
      if (!more && j && !state.done.includes(i)) state.done.push(i);
      state.complete = state.done.length === 10;
      if (more) state.step = step + 1;
      else if (!j) {
        state.practice = 1;
        state.step = 0;
      }
      save("sb5-school", state);
      next.scrollIntoView({ block: "nearest" });
    }
    function fail(el: HTMLElement) {
      el.classList.add("wrong");
      $("feedback").textContent =
        "もう一度、青枠と図形の向きを比べてみましょう。";
      setTimeout(() => el.classList.remove("wrong"), 650);
    }
    const ask = $("ask");
    if (i === 1) {
      const goal = norm(m.row);
      shape = j ? flip(rotate(goal)) : rotate(goal);
      display();
      for (const q of m.row) mark(board, q, "why");
      ask.textContent = "見本を青枠の向きに合わせて「重ねる」を押します。";
      panel.innerHTML =
        btn("spin", "回転") + btn("mirror", "反転") + btn("match", "重ねる");
      $("spin").className = "target";
      $("spin").onclick = () => {
        shape = rotate(shape);
        display();
      };
      $("mirror").onclick = () => {
        shape = flip(shape);
        display();
      };
      $("match").onclick = () =>
        String(shape) === String(goal) ? pass() : fail($("match"));
    } else if (m.level === 1) {
      const selected = new Set<number>();
      ask.textContent =
        "オレンジ枠を含む図形を1つ、マスごとにタップしましょう。";
      mark(board, m.cell, "target");
      board.onclick = (e) => {
        const el = e.target as HTMLElement,
          q = Number(el.dataset.q);
        if (finished || !Number.isFinite(q)) return;
        if (!m.row.includes(q)) return fail(el);
        selected.add(q);
        el.classList.add("yes");
        if (selected.size === m.row.length) pass();
      };
    } else {
      illustrate(board, m, 2);
      ask.textContent = m.focus + " 斜線の置き方は使える？";
      panel.innerHTML = btn("keep", "使える") + btn("reject", "除外する");
      panel.className = "target";
      panel.append(candidates(board, m));
      $("keep").onclick = () => fail($("keep"));
      $("reject").onclick = () => {
        const question =
          m.level === 7
            ? "黒マスの数が合わない"
            : m.level === 5
              ? "同じ領域を分ける"
              : m.level === 3
                ? "区画の面積が合わない"
                : "別のマスをふさぐ";
        ask.textContent = "その理由は？";
        panel.innerHTML =
          btn("reason" + j, question) +
          btn("reason" + (1 - j), "外側にはみ出す");
        if (j) panel.prepend($("reason0"));
        $("reason" + j).onclick = pass;
        $("reason" + (1 - j)).onclick = () => fail($("reason" + (1 - j)));
      };
    }
    app.scrollTop = 0;
  }
  choose();
}
