import {
  getTrial,
  trialSlot,
  trialKey,
  route,
  pool,
  nextRecommendation,
} from "./routes.ts";
import { advance, journey, modes7 } from "./journey.ts";
import { stopForge, discover } from "./workshop.ts";
import "./routes.css";
import { verify } from "./solver.ts";
import "./player.css";
import "./studio.css";
import { glyph, emblem } from "./art.ts";
import { gallery, collect, today, settings } from "./museum.ts";
import { completed, themes, dayJST } from "./progress.ts";
import { style, sound, sync } from "./sound.ts";
import {
  knownKeys,
  init,
  scan,
  insert,
  change,
  update,
  type Entry,
} from "./bank.ts";
import { playable, independent, validate } from "./asset.ts";
import { levels } from "./quality.ts";
import {
  blank,
  cleared,
  regions,
  stage,
  type Position,
  type Result,
  type Move,
} from "./guide.ts";
import { modes, extras } from "./analytics.ts";
import { illustrate, drawLines, nearest, candidates, mark } from "./visual.ts";
import {
  dualIntro,
  verifyDual,
  remaining,
  identify,
  safePosition,
  category,
  chooseBand,
} from "./dualPlay.ts";
import { lessons } from "./tutorial.ts";
const prefs = read("sb5-settings", { errors: 1, basic: true, record: true });
let dispose = () => {};

import { norm, variants, x, y, rotate, flip, type Cells } from "./geometry.ts";
import { session, tick, save, read } from "./metrics.ts";
import { desk, preferences, capacity, onResize, paginate } from "./screen.ts";
import "./screen.css";
const $ = (id: string) => document.getElementById(id)!;
document.title = "SHAPE BANK | 図形敷き詰めパズル";
document.body.innerHTML =
  '<main id="app"></main><div role="status" id="toast"></div>';
const app = $("app"),
  names = ["入門", "初級", "中級", "上級", "超上級"];
const label = (g: string) => names[levels.indexOf(g)];
const button = (id: string, name: string, primary = false) =>
  '<button id="' +
  id +
  '" class="' +
  (primary ? "accent" : "") +
  '">' +
  name +
  "</button>";
const on = (id: string, f: () => unknown) =>
  ($(id).onclick = () => Promise.resolve().then(f).catch(warn));
function warn(e: unknown) {
  $("toast").textContent = String(e);
  setTimeout(() => ($("toast").textContent = ""), 4000);
}
const head = (title: string) =>
  "<header>" + button("home", "‹ ホーム") + "<b>" + title + "</b></header>";
const time = (ms: number) =>
  Math.floor(ms / 60000) +
  ":" +
  String(Math.floor(ms / 1000) % 60).padStart(2, "0");
const slot = "sb4-current",
  hist = "sb4-history";
const store = (k: string, v: unknown) => {
  const ok = save(k, v);
  if (!ok) warn("保存できません。空き容量をご確認ください");
  return ok;
};
let mode = read("sb4-mode", 0),
  worker: Worker | undefined,
  run = 0;
function tiles(c: Cells, mini = false) {
  const w = Math.max(...c.map(x)) + 1,
    h = Math.max(...c.map(y)) + 1;
  return (
    '<div class="' +
    (mini ? "piece" : "board") +
    '" style="--w:' +
    w +
    ";--h:" +
    h +
    '">' +
    c
      .map(
        (q) =>
          '<i data-q="' +
          q +
          '" style="grid-area:' +
          (y(q) + 1) +
          "/" +
          (x(q) + 1) +
          '"></i>',
      )
      .join("") +
    "</div>"
  );
}
function fresh(a: Entry, infinite = false, source = "BANK") {
  return {
    a,
    infinite,
    sizeChoice: 0,
    candidateSize: 0,
    view: {
      zoom: false,
      left: 0,
      top: 0,
      index: 0,
      forms: a.dual?.pieces.map((t) => t.shape) ?? [],
    },
    ...blank(),
    format: 6,
    trial: "",
    day: "",
    past: [] as Position[],
    future: [] as Position[],
    s: {
      ...session(a, a.grade, false),
      rule: a.dual ? "DUAL" : "SINGLE",
      ...extras(a.shape.length, a.count, navigator.webdriver),
      lessons: read("sb5-school", { done: [] as number[] }).done,
      source,
      device: matchMedia("(pointer: coarse)").matches ? "touch" : "mouse",
      mode: modes[mode],
      usability: 0,
      again: 0,
    },
  };
}
type Game = ReturnType<typeof fresh>;
let game: Game | undefined,
  paused = false;
const records = () => read<Game["s"][]>(hist, []);
const slotOf = (g: Game) => (g.trial ? trialSlot : g.day ? "sb6-daily" : slot);
function safeBoard(a: Entry) {
  if (a.dual || a.format === 5) {
    verifyDual(a);
    return;
  }
  validate(a);
  if (!playable(a) || !verify(a, a.parts) || independent(a) !== 1)
    throw Error("一意解を検証できない盤面は開けません");
}
function validateSaved(g: Game) {
  safeBoard(g.a);
  if (g.a.dual) {
    for (const s of [g, ...g.past, ...g.future]) safePosition(g.a.dual, s);
    if (
      g.s.id !== g.a.id ||
      ![0, 1].includes(g.view.index) ||
      typeof g.view.zoom !== "boolean" ||
      ![g.view.left, g.view.top].every(Number.isFinite) ||
      g.view.forms.length !== 2 ||
      g.view.forms.some((c, i) => identify(g.a.dual!, c) !== i)
    )
      throw Error("保存された図形が不正です");
  }
}
async function continueTrial() {
  const t = getTrial();
  if (!t || t.results.length === t.ids.length) {
    home();
    $("challenge").click();
    return;
  }
  const id = t.ids[t.results.length];
  const old = read<Game | null>(trialSlot, null);
  if (old?.trial === t.id && old.a.id === id && !old.s.end) {
    validateSaved(old);
    game = old;
    mode = Math.max(0, modes.indexOf(old.s.mode));
    old.s.last = Date.now();
    old.s.away = false;
    paused = false;
    play();
    return;
  }
  const a = (await pool()).find((a) => a.id === id);
  if (!a)
    throw Error("この問題は現在利用できません。バックアップを復元してください");
  await begin(a, false, "TRIAL");
}
function persist() {
  if (game && !game.s.end) store(slotOf(game), game);
}
function pauseClock(away: boolean) {
  if (game) {
    tick(game.s, away);
    persist();
  }
}
window.addEventListener("pagehide", () => pauseClock(true));
document.addEventListener("visibilitychange", () =>
  pauseClock(document.hidden || paused),
);
setInterval(() => {
  if (game && !paused && !document.hidden && !game.s.end) {
    tick(game.s, false);
    if ($("clock")) $("clock").textContent = time(game.s.active);
    persist();
  }
}, 1000);
function home() {
  stopForge();
  dispose();
  run++;
  worker?.terminate();
  pauseClock(true);
  game = undefined;
  const last = read<Game | null>(slot, null);
  const icon = (d: string) =>
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="' +
    d +
    '"/></svg>';
  app.innerHTML =
    '<div class="welcome"><div class="mast"><span>◆　図形敷き詰めパズル</span>' +
    button(
      "settings",
      icon(
        "M3 6h6m4 0h8M3 12h12m4 0h2M3 18h2m4 0h12M9 4h4v4H9zM15 10h4v4h-4zM5 16h4v4H5z",
      ),
    ) +
    '</div><div class="hero">' +
    emblem() +
    '<h1>SHAPE BANK</h1><p>見本の形で、すべてのマスを埋めよう。</p></div><div class="primary">' +
    button("resume", "続きから　→", true) +
    button("start", last ? "はじめから" : "はじめる　→", !last) +
    '</div><div class="ways">' +
    button("journey", "✧　旅を進める") +
    button("recommend", "おすすめ") +
    button("challenge", "チャレンジ") +
    button("dashboard", "達成状況") +
    '</div><div class="portals">' +
    button(
      "list",
      icon("M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z") + "問題を選ぶ",
    ) +
    button(
      "daily",
      icon("M3 5h18v16H3zM3 10h18M8 3v4M16 3v4M9 15l2 2 4-4") + "今日のパズル",
    ) +
    button(
      "infinite",
      icon("M12 12C4 -1 -3 18 6 18c5 0 7-12 12-12 9 0 2 19-6 6Z") +
        "無限パズル",
    ) +
    button(
      "school",
      icon("M12 6Q6 3 2 5v14q4-2 10 1 6-3 10-1V5q-4-2-10 1v14") +
        "遊び方・レッスン",
    ) +
    '</div><div class="shelf">' +
    button(
      "gallery",
      icon("M3 4h18v16H3zM4 17l5-6 4 4 3-3 5 5M15 8h1v1h-1z") + "ギャラリー",
    ) +
    button(
      "collectionLink",
      icon("M12 2l10 6-10 6L2 8zM2 12l10 6 10-6M2 16l10 6 10-6") + "図形収集",
    ) +
    button(
      "favorites",
      icon("M12 3l3 6 6 1-4.5 4.5 1 6-5.5-3-5.5 3 1-6L3 10l6-1Z") +
        "お気に入り",
    ) +
    button("records", icon("M3 5v5h5M3 10a9 9 0 1 1 2 8M12 7v6l4 2") + "記録") +
    '</div><footer>v1.0.0　<a href="?lab">DEBUG LAB ↗</a></footer></div>';
  $("settings").setAttribute("aria-label", "設定");
  $("resume").hidden = !last;
  scrollTo(0, 0);
  function hall(title: string) {
    app.innerHTML = head(title) + '<div id="hall"></div>';
    on("home", home);
    scrollTo(0, 0);
  }
  for (const [k, title] of Object.entries({
    journey: "JOURNEY",
    recommend: "おすすめ",
    challenge: "チャレンジ",
    dashboard: "ダッシュボード",
  })) {
    on(k, async () => {
      hall(title);
      await route(
        k,
        async (a, source) => {
          if (source !== "TRIAL" && last?.a.key === a.key) {
            last.s.source = source;
            resume(last);
            return;
          }
          if (source !== "TRIAL") {
            for (const sk of ["sb6-daily", trialSlot]) {
              const old = read<Game | null>(sk, null);
              if (
                old?.a.id === a.id &&
                confirm("同じ問題の途中データから再開しますか？")
              ) {
                resume(old);
                return;
              }
            }
          }
          await begin(a, false, source);
        },
        () => void continueTrial().catch(warn),
      );
    });
  }
  on("gallery", () => {
    hall("完成作品ギャラリー");
    return gallery();
  });
  on("collectionLink", () => {
    hall("図形コレクション");
    return collect((a) => begin(a, false, "SHAPE"));
  });
  on("daily", () => {
    hall("今日のパズル");
    return today(
      (entry, day) => void begin(entry, false, "DAILY", day).catch(warn),
      () => {
        const old = read<Game | null>("sb6-daily", null);
        if (old) resume(old);
      },
    );
  });
  on("school", () => lessons(app, tiles, home));
  function resume(old: Game) {
    validateSaved(old);
    game = old;
    mode = Math.max(0, modes.indexOf(old.s.mode));
    old.s.last = Date.now();
    old.s.away = false;
    paused = false;
    play();
  }
  if (last) {
    const migrate = (v: Position | Cells[]) =>
      Array.isArray(v) ? { ...blank(), parts: v } : v;
    last.past = last.past.map(migrate);
    last.future = last.future.map(migrate);
    last.s = Object.assign(
      extras(last.a.shape.length, last.a.count, navigator.webdriver),
      last.s,
    );
    Object.assign(last, { ...blank(), ...last, format: 6 });
  }
  ($("resume") as HTMLButtonElement).disabled = !last;
  on("resume", () => {
    if (last) {
      validateSaved(last);
      game = last;
      mode = Math.max(0, modes.indexOf(last.s.mode));
      last.s.last = Date.now();
      last.s.away = false;
      paused = false;
      play();
    }
  });
  on("start", async () => {
    const a = (await library()).find((a) => a.grade === "BEGINNER");
    if (a) await begin(a);
    else warn("入門問題がありません");
  });
  on("list", () => list());
  on("infinite", () => list(false, true));
  on("favorites", () => list(true));
  on("settings", () => {
    app.innerHTML =
      head("設定") +
      "<h2>操作方法</h2>" +
      modes.map((v, i) => button("m" + i, v, mode === i)).join("") +
      '<h2>ヒントと記録</h2><label>矛盾のお知らせ<select id="errors"><option>オフ</option><option>ヒント時のみ</option><option>確定時</option></select></label><label>基本の推理を優先<input type="checkbox" id="basic"></label><label>プレイ履歴を残す<input type="checkbox" id="record"></label><small>途中の盤面は常に端末内に保存します。</small><div id="preferences"></div>';
    settings();
    preferences();
    $("default6").addEventListener("click", () => {
      home();
      $("settings").click();
    });
    scrollTo(0, 0);
    const errors = $("errors") as HTMLSelectElement;
    errors.selectedIndex = prefs.errors;
    errors.onchange = () => {
      prefs.errors = errors.selectedIndex;
      store("sb5-settings", prefs);
    };
    for (const key of ["basic", "record"] as const) {
      const box = $(key) as HTMLInputElement;
      box.checked = prefs[key];
      box.onchange = () => {
        prefs[key] = box.checked;
        store("sb5-settings", prefs);
      };
    }
    on("home", home);
    modes.forEach((_, i) =>
      on("m" + i, () => {
        mode = i;
        store("sb4-mode", i);
        modes.forEach((_, j) => $("m" + j).classList.toggle("accent", i === j));
      }),
    );
  });
  on("records", () => {
    app.innerHTML =
      head("プレイ記録") +
      '<details><summary>プレイ集計</summary><pre id="analysis"></pre></details>' +
      '<div id="logs"></div><small>直近200件・端末内のみ</small>';
    const logs = records();
    paginate("history", $("logs"), logs.length, "rows", (first, size) => {
      $("logs").innerHTML =
        logs
          .slice(first, first + size)
          .map(
            (s) =>
              "<p>" +
              label(s.grade) +
              "　" +
              time(s.active) +
              "　" +
              s.mode +
              "　" +
              (s.answer
                ? "解答参照"
                : s.clear
                  ? s.hints?.some(Boolean)
                    ? "ヒントあり"
                    : "クリア"
                  : "中断") +
              "</p>",
          )
          .join("") || "<p>まだ記録がありません</p>";
    });
    $("analysis").textContent =
      logs.length +
      " 件 ・ クリア " +
      logs.filter((r) => r.clear).length +
      " 件 ・ 実操作 " +
      time(logs.reduce((sum, r) => sum + r.active, 0));
    on("home", home);
  });
}
async function library() {
  const a: Entry[] = [];
  await scan((p) => {
    if (
      p.count <= 20 &&
      playable(p) &&
      (p.number || p.favorite || p.sets.length || p.state === "APPROVED")
    )
      a.push(p);
  });
  return a.sort((a, b) => (a.number ?? 9999) - (b.number ?? 9999));
}
const shelfState = { grade: 0, page: 0, y: 0 };
const favState = { grade: -1, page: 0 };
function fitsSize(a: Entry, size: number) {
  return category(a, size);
}
async function list(fav = false, infinite = false, choice = 0) {
  const items = (await library()).filter(
      (a) => (!fav || a.favorite) && fitsSize(a, choice),
    ),
    old = read<Game | null>(slot, null);
  app.innerHTML =
    head(infinite ? "無限パズル" : fav ? "お気に入り" : "問題を選ぶ") +
    '<div class="grades">' +
    names
      .map((name, i) => {
        const pool = items.filter((a) => a.grade === levels[i]);
        return (
          '<button id="g' +
          i +
          '" ' +
          (i >= 3 || (!infinite && !pool.length) ? "disabled" : "") +
          ">" +
          (choice >= 10 && i < 3 ? ["D-A", "D-B", "D-C"][i] : name) +
          "<small>" +
          (i >= 3
            ? "研究中"
            : infinite
              ? "生成"
              : pool.filter((a) => a.clears).length + " / " + pool.length) +
          "</small></button>"
        );
      })
      .join("") +
    '</div><div id="choices" class="cards"></div><div id="turn"></div>';
  on("home", home);
  if (!fav) {
    const filter = document.createElement("select");
    filter.id = "baseSize";
    filter.setAttribute("aria-label", "ベース図形のサイズ");
    const names = [
      infinite ? "おまかせ" : "すべて",
      "MINI 2～5マス",
      ...Array.from({ length: 7 }, (_, i) => i + 2 + "マス"),
    ];
    filter.add(new Option(names[0], "0"));
    filter.add(new Option("SINGLE", "-2"));
    filter.add(new Option(names[1], "1"));
    ["DUAL 全組", "DUAL 3＋3", "DUAL 3＋4", "DUAL 4＋4", "DUAL その他"].forEach(
      (v, i) => filter.add(new Option(v, String(i + 10))),
    );
    names
      .slice(2)
      .forEach((name, i) => filter.add(new Option(name, String(i + 2))));
    if (!infinite) filter.add(new Option("MINI 70問", "-1"));
    filter.value = String(choice);
    filter.onchange = () => {
      shelfState.page = 0;
      void list(false, infinite, Number(filter.value));
    };
    app.querySelector("header")!.append(filter);
  }
  const history = records();
  const shelf = fav ? favState : shelfState;
  if (!infinite) onResize($("choices"), () => draw(shelf.grade, shelf.page));
  function draw(i: number, page: number) {
    const pool = items.filter((a) => a.grade === levels[i]);
    const size = capacity("list");
    page = Math.max(0, Math.min(page, Math.ceil(pool.length / size) - 1));
    Object.assign(shelf, { grade: i, page });
    const row = pool.slice(page * size, (page + 1) * size);
    for (let k = 0; k < 5; k++) $("g" + k).classList.toggle("accent", k === i);
    $("choices").innerHTML =
      row
        .map((a, j) => {
          const clean =
            a.art?.clean ||
            history.some(
              (s) =>
                s.id === a.id &&
                s.clear &&
                !s.answer &&
                s.hints &&
                !s.hints.some(Boolean),
            );
          const state =
            old?.a.key === a.key
              ? "途中"
              : clean
                ? "✧ ヒントなし"
                : a.clears
                  ? "✓ 完成"
                  : a.plays
                    ? "挑戦済み"
                    : "未プレイ";
          return button(
            "p" + j,
            "<span>" +
              (a.dual
                ? "D-" + "ABC"[i]
                : a.sets.some((s) => s.startsWith("MINI "))
                  ? "MINI"
                  : label(a.grade)) +
              " #" +
              (a.number ?? page * size + j + 1) +
              (a.favorite ? " ★" : "") +
              "</span>" +
              glyph(a.cells) +
              "<small>" +
              (a.dual
                ? a.dual.pieces.map((t) => glyph(t.shape)).join("")
                : glyph(a.shape)) +
              state +
              "</small>",
          );
        })
        .join("") || '<p class="wide">該当する問題がありません。</p>';
    row.forEach((a, j) =>
      on("p" + j, () => {
        if (!fav) Object.assign(shelfState, { grade: i, page, y: scrollY });
        if (old?.a.key === a.key) {
          if (!fav && old.s.source === "BANK") {
            old.sizeChoice = choice;
            store(slot, old);
          }
          $("home").click();
          queueMicrotask(() => $("resume").click());
          return;
        }
        return begin(a, false, "BANK", "", choice);
      }),
    );
    $("turn").innerHTML =
      (page ? button("prevP", "‹ 前") : "") +
      "　" +
      (page + 1) +
      " / " +
      Math.max(1, Math.ceil(pool.length / size)) +
      "　" +
      ((page + 1) * size < pool.length ? button("nextP", "次 ›") : "");
    if ($("prevP"))
      on("prevP", () => {
        draw(i, page - 1);
        scrollTo(0, 0);
      });
    if ($("nextP"))
      on("nextP", () => {
        draw(i, page + 1);
        scrollTo(0, 0);
      });
  }
  names.forEach((_, i) =>
    on("g" + i, () => (infinite ? endless(levels[i], choice) : draw(i, 0))),
  );
  if (!infinite) {
    draw(
      shelf.grade < 0 || !items.some((a) => a.grade === levels[shelf.grade])
        ? Math.max(0, levels.indexOf(items[0]?.grade))
        : shelf.grade,
      shelf.page,
    );
    scrollTo(0, fav ? 0 : shelfState.y);
  } else
    $("choices").innerHTML =
      '<p class="wide">' +
      (choice >= 10
        ? "D-A〜C はDUAL専用の暫定難易度です。"
        : choice === 0
          ? "難易度を選択。DUALは同じ順の暫定区分 D-A〜C で出題します。"
          : "遊びたい難易度を選んでください。") +
      "</p>";
}
async function endless(grade: string, choice = 0) {
  const candidate = chooseBand(choice);
  const low = candidate === 1 ? 2 : candidate === 9 ? 6 : candidate;
  const high = candidate === 1 ? 5 : candidate === 9 ? 8 : candidate;
  const token = ++run;
  app.innerHTML = head(label(grade)) + "<h2>新しい盤面を作っています…</h2>";
  on("home", home);
  const last = read("sb4-last", "");
  const seen = await knownKeys();
  if (token !== run) return;
  const result = await new Promise<Entry | null>((ok) => {
    const w = (worker = new Worker(new URL("./infinite.ts", import.meta.url), {
      type: "module",
    }));
    const finish = (a: Entry | null) => {
      clearTimeout(timer);
      w.terminate();
      ok(a);
    };
    const timer = setTimeout(() => finish(null), 2500);
    w.onmessage = (e) => finish(e.data);
    w.onerror = () => finish(null);
    w.postMessage({
      grade,
      last,
      seen,
      low,
      high,
      band: candidate,
      url: new URL("./dual94.json", location.href).href,
    });
  });
  if (token !== run) return;
  if (
    result &&
    result.grade === grade &&
    fitsSize(result, candidate) &&
    result.key !== last &&
    playable(result) &&
    (await insert(result))
  ) {
    if (token === run)
      await begin(
        result,
        true,
        result.dual ? result.mode : "A7",
        "",
        choice,
        candidate,
      );
  } else {
    let fallback: Entry | undefined;
    await scan((a) => {
      if (
        (!fallback || (!a.plays && fallback.plays)) &&
        fitsSize(a, candidate) &&
        a.count <= 20 &&
        a.key !== last &&
        a.grade === grade &&
        playable(a)
      )
        fallback = a;
    });
    if (token !== run) return;
    if (fallback)
      await begin(fallback, true, "FALLBACK", "", choice, candidate);
    else
      app.innerHTML =
        head(label(grade)) +
        "<p>指定条件に合う問題が見つかりませんでした。</p>" +
        button("retry", "同じ条件で再試行");
    if ($("retry")) {
      on("home", home);
      on("retry", () => endless(grade, choice));
    }
  }
}
async function begin(
  a: Entry,
  infinite = false,
  source = "BANK",
  day = "",
  choice = 0,
  candidate = 0,
) {
  safeBoard(a);
  await change(
    a.key,
    (b) =>
      b && { ...b, plays: prefs.record ? b.plays + 1 : Math.max(1, b.plays) },
  );
  game = fresh(a, infinite, source);
  game.day = day;
  game.sizeChoice = choice;
  game.candidateSize = candidate;
  discover(a);
  if (source === "TRIAL") game.trial = getTrial()!.id;
  scrollTo(0, 0);
  paused = false;
  store("sb4-last", a.key);
  persist();
  play();
}
function play() {
  dispose();
  const g = game!,
    { a, s } = g;
  const dual = a.dual;
  let selected: Cells = [],
    piece = dual ? g.view.forms[g.view.index] : a.shape,
    drag = false,
    last: number | undefined,
    show = false;
  const forms = dual
    ? dual.pieces.flatMap((t) =>
        variants(t.shape, t.rotate, t.flip).map(String),
      )
    : variants(a.shape, a.r, a.f).map(String);
  const maxCells = dual
    ? Math.max(...dual.pieces.map((t) => t.shape.length))
    : a.shape.length;
  function allowed(c: Cells) {
    if (!dual) return forms.includes(String(norm(c)));
    const i = identify(dual, c);
    return (
      i >= 0 &&
      remaining(dual, regions(a, g))[i] > 0 &&
      c.every(
        (q) => a.cells.includes(q) && !regions(a, g).flat().includes(q),
      ) &&
      Object.entries(g.edges).every(([k, v]) => {
        const [l, r] = k.split(",").map(Number);
        return v === "JOIN"
          ? c.includes(l) === c.includes(r)
          : !(c.includes(l) && c.includes(r));
      })
    );
  }
  app.innerHTML =
    head(
      (g.day
        ? "今日の問題 "
        : g.infinite
          ? "∞ "
          : "#" + (a.number ?? "–") + " ") +
        (dual ? "DUAL D-" + "ABC"[levels.indexOf(a.grade)] : label(a.grade)),
    ) +
    '<select id="liveTheme" aria-label="テーマ">' +
    themes.map((t) => "<option>" + t + "</option>").join("") +
    '</select><div class="info"><div id="sample"></div><div><strong id="progress"></strong><br><span id="clock">' +
    time(s.active) +
    "</span></div>" +
    button("star", a.favorite ? "★" : "☆") +
    button("pause", "休止") +
    '</div><progress id="meter"></progress><div class="tools quick">' +
    button("hint", "推理ヒント") +
    button("note", "メモ") +
    button("zoom", "拡大") +
    '</div><div id="picker"></div><div id="surface">' +
    tiles(a.cells) +
    '</div><div id="guide" aria-live="polite"></div><p id="tip"></p><div id="extra"></div><div class="tools">' +
    ["undo", "redo", "cancel", "reset", "answer", "next"]
      .map((id, i) =>
        button(
          id,
          ["戻す", "やり直す", "選択解除", "最初から", "正解", "次へ"][i],
        ),
      )
      .join("") +
    '</div><div class="tools four">' +
    modes.map((v, i) => button("mode" + i, v, i === mode)).join("") +
    '</div><div id="learn"></div><div id="finish"></div>';
  const trial = g.trial ? getTrial() : null;
  if (s.source === "JOURNEY") $("next").textContent = "章へ";
  if (trial) {
    $("next").textContent = "中断";
    document
      .querySelector("header")!
      .insertAdjacentHTML(
        "afterend",
        '<small class="sessionTag">' +
          modes7[trial.mode] +
          "　" +
          (trial.results.length + 1) +
          " / " +
          trial.ids.length +
          (trial.mode === 6 && !trial.normal
            ? button("normalPlay", "通常に切替")
            : "") +
          "</small>",
      );
    if ($("normalPlay"))
      on("normalPlay", () => {
        trial.normal = true;
        store(trialKey, trial);
        play();
      });
  }
  const board = document.querySelector<HTMLElement>(".board")!;
  const cells = Array.from(board.querySelectorAll("i"));
  if (mode === 1)
    cells.forEach((tile, i) => {
      tile.tabIndex = 0;
      tile.setAttribute("role", "button");
      const q = a.cells[i];
      tile.setAttribute("aria-label", y(q) + 1 + "行 " + (x(q) + 1) + "列");
      tile.onkeydown = (e) => {
        if (
          ["Enter", " "].includes(e.key) &&
          !paused &&
          !show &&
          !s.end &&
          !e.repeat
        ) {
          e.preventDefault();
          invalidate();
          pick(q, true);
        }
      };
    });
  const chooser = $("liveTheme") as HTMLSelectElement;
  desk(mode, a.shape.length, a.count);
  if (dual) {
    $("sample").classList.add("dualSamples");
    if (!read("sb95-intro", false)) {
      const dlg = document.createElement("dialog");
      dlg.id = "dualIntro";
      dlg.innerHTML =
        "<h2>DUAL</h2><p>" +
        dualIntro +
        "</p>" +
        button("introSkip", "スキップ") +
        button("introOK", "はじめる", true);
      app.append(dlg);
      dlg.onclose = () => {
        store("sb95-intro", true);
        dlg.remove();
      };
      on("introSkip", () => dlg.close());
      on("introOK", () => dlg.close());
      dlg.showModal();
    }
  }
  chooser.selectedIndex = style.theme;
  chooser.onchange = () => {
    style.theme = chooser.selectedIndex;
    sync();
  };
  $("hint").hidden = !style.hint;
  const meter = $("meter") as HTMLProgressElement;
  meter.max = a.cells.length;
  let ghost: Cells = [],
    okGhost = false;
  function clearGhost() {
    ghost = [];
    okGhost = false;
    $("lift")?.remove();
  }
  function showGhost(q: number) {
    ghost = piece.map((z) => z - piece[0] + q);
    okGhost =
      (!dual || allowed(ghost)) &&
      ghost.every(
        (z) => a.cells.includes(z) && !regions(a, g).flat().includes(z),
      );
    paint(okGhost ? "✓ 離して配置" : "× ここには置けません");
  }
  let lastSample = "";
  function paint(msg = "") {
    const settled = regions(a, g),
      parts = preview ?? (show ? a.parts : settled),
      n = settled.flat().length;
    meter.value = n;
    $("regions").textContent = settled.length + " / " + a.count + " 領域";
    if (dual) g.view.forms[g.view.index] = piece;
    const sample = dual
      ? dual.pieces
          .map((t, i) => {
            const n = remaining(dual, parts)[i],
              chosen = mode === 2 && g.view.index === i;
            return (
              '<button id="piece' +
              i +
              '" aria-pressed="' +
              chosen +
              '" ' +
              (mode !== 2 || !n || s.end ? "disabled" : "") +
              ' class="' +
              (chosen ? "accent " : "") +
              (!n ? "used" : "") +
              '">' +
              tiles(g.view.forms[i], true) +
              "<span>" +
              "AB"[i] +
              " " +
              n +
              "/" +
              t.count +
              "</span></button>"
            );
          })
          .join("")
      : tiles(piece, true);
    if (sample !== lastSample) {
      if (dual && lastSample) {
        const temp = document.createElement("div");
        temp.innerHTML = sample;
        dual.pieces.forEach((_, i) => {
          const b = $("piece" + i) as HTMLButtonElement,
            next = temp.children[i] as HTMLButtonElement;
          b.disabled = next.disabled;
          b.className = next.className;
          b.setAttribute(
            "aria-pressed",
            String(i === g.view.index && mode === 2),
          );
          if (
            b.firstElementChild!.outerHTML !== next.firstElementChild!.outerHTML
          )
            b.firstElementChild!.replaceWith(
              next.firstElementChild!.cloneNode(true),
            );
          b.lastElementChild!.textContent = next.lastElementChild!.textContent;
        });
      } else $("sample").innerHTML = sample;
      lastSample = sample;
      if (dual)
        dual.pieces.forEach((_, i) =>
          on("piece" + i, () => {
            if (!paused && !show && !s.end && mode === 2) {
              g.view.index = i;
              piece = g.view.forms[i];
              clearGhost();
              paint();
            }
          }),
        );
    }
    $("progress").textContent =
      n +
      " / " +
      a.cells.length +
      "　" +
      Math.floor((n / a.cells.length) * 100) +
      "%";
    $("tip").textContent =
      msg ||
      (memo ? "仮メモです。確定やヒントには使いません。" : "") ||
      (show
        ? "正解を表示中"
        : [
            "形をなぞる ・ 確定済みをタップで削除",
            "マスを選び「確定」 ・ 確定済みをタップで削除",
            "形の最上段の左端をタップ",
            "辺をタップ ・ 太線は境界、●は結合",
          ][mode]);
    const match = allowed(selected);
    if (selected.length && !memo && !msg)
      $("tip").textContent =
        selected.length +
        " / " +
        (dual
          ? dual.pieces.map((t) => t.shape.length).join("・")
          : a.shape.length) +
        " マス　" +
        (match
          ? "✓ 形が一致"
          : selected.length >= maxCells
            ? "形を見直そう"
            : "選択中");
    if ($("confirm"))
      ($("confirm") as HTMLButtonElement).disabled = !match || memo;
    cells.forEach((el, i) => {
      const q = a.cells[i],
        k = parts.findIndex((b) => b.includes(q)),
        b = parts[k];
      if (mode === 1) {
        el.setAttribute("aria-pressed", String(selected.includes(q)));
        el.setAttribute(
          "aria-label",
          y(q) +
            1 +
            "行 " +
            (x(q) + 1) +
            "列" +
            (b ? " ・ 図形 " + (k + 1) : ""),
        );
      }
      el.style.border = "";
      el.textContent = b && Math.min(...b) === q ? String(k + 1) : "";
      el.className = selected.includes(q) ? "selected" : b ? "fixed" : "";
      if (ghost.includes(q)) el.classList.add(okGhost ? "ghost" : "impossible");
      el.style.setProperty("--tile", "var(--c" + (Math.max(0, k) % 8) + ")");
      el.style.setProperty("--order", String(Math.max(0, k)));
      el.style.borderWidth = b
        ? [-1024, 1, 1024, -1]
            .map((d) => (b.includes(q + d) ? "0" : "2px"))
            .join(" ")
        : "";
    });
    if (!show && !preview) drawLines(board, a.cells, g);
    persist();
  }
  let memo = false,
    pen = "WALL",
    stroke: Position | null = null,
    preview: Cells[] | undefined;
  const newGuide = () =>
    new Worker(new URL("./guideWorker.ts", import.meta.url), {
      type: "module",
    });
  let idle: Worker | undefined;
  // Prepare only the module. No puzzle state is sent until a request.
  let preloadMs: number | null = null;
  const warm = window.setTimeout(() => {
    if (
      !board.isConnected ||
      job ||
      idle ||
      s.end ||
      !style.hint ||
      document.hidden
    )
      return;
    try {
      const started = performance.now();
      const w = (idle = newGuide());
      w.onmessage = (e) => {
        if (e.data.ready) preloadMs = performance.now() - started;
      };
      w.postMessage({ task: "warm" });
      w.onerror = () => {
        w.terminate();
        if (idle === w) idle = undefined;
      };
    } catch {
      /* An unavailable Worker must not block normal play. */
    }
  }, 0);
  let job: Worker | undefined,
    auto = 0,
    revision = 0,
    checkTimer = 0;
  const box = $("guide");
  function snapshot(): Position {
    return {
      parts: g.parts,
      edges: g.edges,
      notes: g.notes,
      excluded: g.excluded,
    };
  }
  function invalidate() {
    revision++;
    job?.terminate();
    job = undefined;
    clearTimeout(checkTimer);
    clearInterval(auto);
    auto = 0;
    preview = undefined;
    box.innerHTML = "";
    if (box.parentElement?.id === "dock") $("tip").before(box);
  }
  dispose = () => {
    clearTimeout(warm);
    invalidate();
    idle?.terminate();
    idle = undefined;
  };
  function apply(pos: Position, check = true) {
    invalidate();
    g.past.push(snapshot());
    if (g.past.length > 100) g.past.shift();
    g.future = [];
    const original = regions(a, g),
      before = original.length;
    Object.assign(g, pos);
    selected = [];
    if (s.firstPlacement < 0 && regions(a, g).length > before) {
      tick(s, false);
      s.firstPlacement = s.active;
    }
    paint();
    const after = regions(a, g);
    if (after.length > before) {
      sound("fit");
      const added = after
        .filter((b) => !original.some((c) => String(b) === String(c)))
        .flat();
      cells.forEach((el, i) => {
        if (added.includes(a.cells[i])) el.classList.add("snap");
      });
    } else if (after.length < before) sound("remove");
    if (cleared(a, g)) finish();
    else if (check && prefs.errors === 2)
      checkTimer = window.setTimeout(() => request("check"), 300);
  }
  function commit(parts: Cells[]) {
    apply({
      ...snapshot(),
      parts,
      excluded: parts.length < g.parts.length ? [] : g.excluded,
    });
  }
  function picker() {
    $("modeRow").classList.toggle("memo", memo);
    $("note").classList.toggle("accent", memo);
    const names = memo
      ? ["注目", "同じ？", "別？", "候補", "除外", "消去"]
      : mode === 3
        ? ["境界", "結合", "未定"]
        : [];
    const values = memo
      ? ["☆", "＝", "≠", "○", "×", "erase"]
      : ["WALL", "JOIN", "erase"];
    $("picker").innerHTML =
      names.map((n, i) => button("pen" + i, n, pen === values[i])).join("") +
      (memo ? button("clearNotes", "全消去") : "");
    names.forEach((_, i) =>
      on("pen" + i, () => {
        pen = values[i];
        selected = [];
        picker();
        paint();
      }),
    );
    if (memo)
      on("clearNotes", () => {
        if (!paused && !show && !s.end)
          apply({ ...snapshot(), notes: {} }, false);
      });
  }
  picker();
  on("note", () => {
    if (paused || show || s.end) return;
    invalidate();
    memo = !memo;
    pen = memo ? "☆" : "WALL";
    selected = [];
    picker();
    paint();
  });
  on("zoom", () => {
    const original = board.getBoundingClientRect().width / a.metrics.w;
    const big = board.classList.toggle("large");
    if (big)
      board.style.setProperty("--magnified", Math.ceil(original * 1.2) + "px");
    if (big) {
      const center = document.createElement("button");
      center.id = "center";
      center.textContent = "中央へ";
      $("zoomBar").append(center);
      center.onclick = () => {
        const v = $("surface");
        v.scrollTo(
          (v.scrollWidth - v.clientWidth) / 2,
          (v.scrollHeight - v.clientHeight) / 2,
        );
      };
    } else $("center")?.remove();
    if (big) {
      const pan = document.createElement("button");
      pan.id = "pan";
      pan.textContent = "スクロールに切替";
      $("zoomBar").append(pan);
      pan.onclick = () => {
        const active = board.classList.toggle("panning");
        pan.textContent = active ? "入力に戻る" : "スクロールに切替";
      };
    } else {
      $("pan")?.remove();
      board.classList.remove("panning");
    }
    $("zoom").textContent = big ? "縮小" : "拡大";
    $("surface").classList.toggle("expanded", big);
    if (dual) {
      g.view.zoom = big;
      persist();
    }
  });
  if (dual) {
    const v = $("surface");
    if (g.view.zoom) {
      $("zoom").click();
      requestAnimationFrame(() => v.scrollTo(g.view.left, g.view.top));
    }
    v.onscroll = () => {
      if (g.view.zoom && !s.end) {
        g.view.left = v.scrollLeft;
        g.view.top = v.scrollTop;
        persist();
      }
    };
  }
  let previous: { clientX: number; clientY: number } | undefined;
  function line(e: PointerEvent) {
    const dx = e.clientX - (previous?.clientX ?? e.clientX),
      dy = e.clientY - (previous?.clientY ?? e.clientY);
    const n = Math.max(1, Math.min(60, Math.ceil(Math.hypot(dx, dy) / 8)));
    for (let i = 1; i <= n; i++)
      stamp(
        {
          clientX: e.clientX - dx * (1 - i / n),
          clientY: e.clientY - dy * (1 - i / n),
        },
        dx,
        dy,
      );
    previous = { clientX: e.clientX, clientY: e.clientY };
    if (stroke) drawLines(board, a.cells, stroke);
  }
  function stamp(
    e: { clientX: number; clientY: number },
    dx: number,
    dy: number,
  ) {
    const k = nearest(board, a.cells, e, dx, dy);
    if (!k || !stroke) return;
    if (memo) {
      if (pen === "erase") delete stroke.notes[k];
      else stroke.notes[k] = pen;
    } else if (pen === "erase") delete stroke.edges[k];
    else stroke.edges[k] = pen === "JOIN" ? "JOIN" : "WALL";
  }
  function endStroke() {
    if (!stroke) return;
    const t = stroke;
    stroke = null;
    if (
      JSON.stringify(t.edges) === JSON.stringify(g.edges) &&
      JSON.stringify(t.notes) === JSON.stringify(g.notes)
    )
      return;
    if (memo) s.memos++;
    else t.excluded = [];
    apply(t, !memo);
  }
  function special(e: PointerEvent) {
    invalidate();
    const q = Number((e.target as HTMLElement).dataset.q);
    if (
      memo &&
      (!["＝", "≠", "erase"].includes(pen) ||
        (pen === "erase" && !nearest(board, a.cells, e)))
    ) {
      if (!Number.isFinite(q)) return true;
      const notes = { ...g.notes };
      if (pen === "erase") {
        for (const k of Object.keys(notes))
          if (
            k === String(q) ||
            (k.startsWith("p") && k.slice(1).split(",").includes(String(q)))
          )
            delete notes[k];
      } else if (pen === "☆") notes[q] = pen;
      else {
        if (selected.includes(q)) selected = selected.filter((p) => p !== q);
        else selected.push(q);
        if (
          selected.length < maxCells &&
          (!dual || identify(dual, selected) < 0)
        ) {
          paint("仮候補　" + selected.length + " / " + maxCells);
          return true;
        }
        if (!forms.includes(String(norm(selected)))) {
          selected = [];
          paint("見本と同じ形でメモできます");
          return true;
        }
        notes["p" + selected.sort((a, b) => a - b).join()] = pen;
      }
      s.memos++;
      apply({ ...snapshot(), notes }, false);
      return true;
    }
    board.setPointerCapture(e.pointerId);
    previous = undefined;
    stroke = structuredClone(snapshot());
    line(e);
    return true;
  }
  function close() {
    invalidate();
    paint();
  }
  function hint(m: Move, k: number) {
    sound("hint");
    s.hints[k - 1]++;
    paint();
    illustrate(board, m, k);
    const v = stage(m, k);
    if (v.apply) $("dock").append(box);
    box.innerHTML =
      "<b>ヒント " +
      k +
      " / 3　" +
      ["注目", "理由", "結論"][k - 1] +
      "</b><p>" +
      v.text +
      "</p>" +
      (v.apply
        ? button("applyHint", "盤面に反映", true)
        : button("more", "次のヒント", true)) +
      button("dismiss", "閉じる");
    if (k === 2) {
      box.append(candidates(board, m));
      if (m.proof?.length) {
        const d = document.createElement("details");
        d.innerHTML = "<summary>仮置きの手順</summary>" + m.proof.join("<br>");
        box.append(d);
      }
    }
    on("dismiss", close);
    if (k < 3) on("more", () => hint(m, k + 1));
    else
      on("applyHint", () => {
        if (m.level === 1) commit([...g.parts, m.row]);
        else {
          apply({ ...snapshot(), excluded: [...g.excluded, String(m.row)] });
          $("tip").textContent = "候補を1つ除外しました。次の推理に使います。";
        }
      });
  }
  function alertConflict(r: Result) {
    s.contradictions++;
    persist();
    box.innerHTML =
      "<b>今の確定内容では埋め切れません。</b>" +
      button("cause", "見直す場所") +
      button("dismiss", "閉じる");
    on("dismiss", close);
    on("cause", () => {
      const repairs = r.repair ?? [];
      box.innerHTML =
        "<p>" +
        (repairs.length
          ? "1つ取り消すと解が残る候補です。原因とは限りません。"
          : "単独の原因は特定できません。直近の確定や線から見直してください。") +
        "</p>" +
        repairs.map((v, i) => button("fix" + i, v.key)).join("") +
        button("dismiss", "閉じる");
      on("dismiss", close);
      repairs.forEach((v, i) =>
        on("fix" + i, () => {
          paint("赤枠の入力を消すか「戻す」で見直しましょう。");
          for (const q of v.cells) mark(board, q, "wrong");
        }),
      );
      if (repairs.length) $("fix0").click();
    });
  }
  function learn() {
    $("learn").innerHTML = button("study", "解き方を見る");
    on("study", () => {
      if (!paused) {
        s.replays++;
        if (s.end) record();
        request("replay");
      }
    });
  }
  function replay(moves: Move[]) {
    let i = 0;
    box.innerHTML =
      '<p>解き方の一例です。別の順番でも正解です。</p><p id="why"></p>' +
      button("prevMove", "前へ") +
      button("nextMove", "次へ") +
      button("auto", "自動") +
      '<select id="speed"><option value="2000">ゆっくり</option><option value="900">標準</option><option value="400">速い</option></select><div id="choices5"></div>' +
      button("final", "正解盤面") +
      button("dismiss", "終了");
    function frame() {
      const m = moves[i];
      preview = m?.fixed ?? a.parts;
      paint();
      $("choices5").innerHTML = "";
      if (!m) {
        $("why").textContent = "正解盤面";
        clearInterval(auto);
        auto = 0;
        $("auto").textContent = "自動";
        return;
      }
      illustrate(board, m, 3);
      $("why").textContent =
        i + 1 + " / " + moves.length + "　" + m.detail + " " + m.conclusion;
      $("choices5").append(candidates(board, m));
    }
    const advance = () => {
      i = Math.min(moves.length, i + 1);
      frame();
    };
    on("prevMove", () => {
      i = Math.max(0, i - 1);
      frame();
    });
    on("nextMove", advance);
    on("final", () => {
      i = moves.length;
      frame();
    });
    on("dismiss", close);
    function start() {
      auto = window.setInterval(
        advance,
        Number(($("speed") as HTMLSelectElement).value),
      );
    }
    $("speed").onchange = () => {
      if (auto) {
        clearInterval(auto);
        start();
      }
    };
    on("auto", () => {
      if (auto) {
        clearInterval(auto);
        auto = 0;
      } else {
        if (i === moves.length) {
          i = 0;
          frame();
        }
        start();
      }
      $("auto").textContent = auto ? "停止" : "自動";
    });
    frame();
    $("guide").scrollTop = 0;
  }
  function request(task: string) {
    const requested = performance.now();
    invalidate();
    paint();
    const id = revision,
      started = performance.now();
    if (task !== "check") {
      box.innerHTML = "推理中…" + button("stopHint", "中止");
      on("stopHint", close);
    }
    const reuse = !!idle;
    const w = (job = idle ?? newGuide());
    idle = undefined;
    const prepared = performance.now();
    let sent = 0,
      posted = 0;
    w.onerror = () => {
      w.terminate();
      if (revision === id) box.textContent = "推理を開始できませんでした";
    };
    w.onmessage = ({
      data: r,
    }: {
      data: Result & { logicMs: number; startAt: number; replyAt: number };
    }) => {
      if ("ready" in r) return;
      const received = performance.now();
      if (id !== revision || !board.isConnected) {
        w.terminate();
        return;
      }
      job = undefined;
      idle = w;
      w.onmessage = null;
      if (r.move) hint(r.move, 1);
      else if (r.moves?.length) replay(r.moves);
      else if (r.status === "CONTRADICTION" && prefs.errors) alertConflict(r);
      else if (task !== "check")
        box.textContent =
          r.status === "STALLED"
            ? "推理が止まりました。"
            : "今はヒントを提示できません。";
      if (task === "hint") {
        const dom = performance.now();
        void board.offsetWidth;
        const end = performance.now();
        window.dispatchEvent(
          new CustomEvent("hintTiming", {
            detail: {
              status: r.status,
              preloadMs,
              reuse,
              requested,
              started,
              prepared,
              sent,
              posted,
              workerStart: r.startAt - performance.timeOrigin,
              logicEnd: r.startAt - performance.timeOrigin + r.logicMs,
              reply: r.replyAt - performance.timeOrigin,
              received,
              dom,
              end,
              visibility: document.visibilityState,
              total: end - started,
              worker: r.startAt - performance.timeOrigin - started,
              logic: r.logicMs,
              render: end - received,
            },
          }),
        );
      }
    };
    sent = performance.now();
    w.postMessage({
      task,
      p: { cells: a.cells, shape: a.shape, r: a.r, f: a.f, dual },
      s: snapshot(),
      basic: prefs.basic,
    });
    posted = performance.now();
  }
  function allowHelp() {
    if (trial?.mode !== 6 || trial.normal) return true;
    if (!window.confirm("通常プレイに切り替えて続けますか？ 進捗は残ります。"))
      return false;
    trial.normal = true;
    store(trialKey, trial);
    $("normalPlay")?.remove();
    return true;
  }
  on("hint", () => {
    if (!allowHelp()) return;
    if (!s.end && !paused && !show && !stroke) {
      selected = [];
      request("hint");
    }
  });

  function confirm() {
    if (!allowed(selected)) {
      s.invalid++;
      sound("invalid");
      s.errors[mode]++;
      if (mode !== 1) selected = [];
      paint("形をもう一度確認しよう");
      return;
    }
    tick(s, false);
    s.confirmed++;
    if (
      s.first < 0 &&
      a.parts.some(
        (b) => String(b) === String([...selected].sort((a, b) => a - b)),
      )
    )
      s.first = s.active;
    commit([...g.parts, selected]);
  }
  function pick(q: number, start = false) {
    if (s.end || paused || show || !a.cells.includes(q)) return;
    const k = g.parts.findIndex((b) => b.includes(q));
    if (k >= 0) {
      if (start) {
        drag = false;
        s.deleted++;
        commit(g.parts.filter((_, i) => i !== k));
      }
      return;
    }
    if (mode === 2) {
      selected = piece.map((z) => z - piece[0] + q);
      if (
        selected.some((z) => !a.cells.includes(z) || g.parts.flat().includes(z))
      ) {
        s.invalid++;
        sound("invalid");
        s.errors[mode]++;
        selected = [];
        paint("ここには置けません");
        return;
      }
      confirm();
      return;
    }
    if (selected.includes(q)) {
      if (mode === 1) selected = selected.filter((z) => z !== q);
    } else {
      selected.push(q);
      sound("select");
    }
    paint();
    if (!dual && !mode && selected.length === a.shape.length) {
      drag = false;
      confirm();
    }
  }
  board.oncontextmenu = (e) => e.preventDefault();
  board.onpointerdown = (e) => {
    if (
      board.classList.contains("panning") ||
      !e.isPrimary ||
      e.button !== 0 ||
      paused ||
      s.end ||
      show
    )
      return;
    s.ops[mode]++;
    if ((mode === 3 || memo) && special(e)) return;
    invalidate();
    const q = Number((e.target as HTMLElement).dataset.q);
    if (!Number.isFinite(q)) return;
    board.setPointerCapture(e.pointerId);
    if (mode === 2 && !g.parts.flat().includes(q)) {
      showGhost(q - style.offset * 1024);
      return;
    }
    drag = mode === 0;
    last = q;
    if (drag && selected.includes(q)) selected = [];
    pick(q, true);
  };
  board.onpointermove = (e) => {
    if (ghost.length && e.isPrimary) {
      moveGhost(e);
      return;
    }
    if (stroke && e.isPrimary) {
      line(e);
      return;
    }
    if (!drag || !e.isPrimary || last === undefined) return;
    const el = document.elementFromPoint(
      e.clientX,
      e.clientY,
    ) as HTMLElement | null;
    if (!el || !board.contains(el)) {
      drag = false;
      selected = [];
      paint("盤面外のため選択解除");
      return;
    }
    const q = Number(el.dataset.q);
    if (!Number.isFinite(q) || q === last) return;
    const d = x(q) === x(last) ? 1024 : y(q) === y(last) ? 1 : 0;
    if (d)
      for (
        let z = last + Math.sign(q - last) * d;
        z !== q && drag;
        z += Math.sign(q - last) * d
      )
        pick(z);
    if (drag) pick(q);
    last = q;
  };
  function moveGhost(e: PointerEvent) {
    const rect = board.getBoundingClientRect(),
      unit = rect.width / a.metrics.w;
    const i = Math.floor((e.clientX - rect.left) / unit),
      j = Math.floor((e.clientY - rect.top) / unit);
    showGhost(i + (j - style.offset) * 1024);
    if (i < 0 || j < 0 || i >= a.metrics.w || j >= a.metrics.h) okGhost = false;
    let lift = $("lift");
    if (!lift) {
      lift = document.createElement("div");
      lift.id = "lift";
      app.append(lift);
    }
    lift.innerHTML = glyph(piece) + (okGhost ? "✓" : "×");
    lift.style.left =
      Math.max(0, Math.min(innerWidth - 74, e.clientX - 34)) + "px";
    lift.style.top = Math.max(0, e.clientY - 102) + "px";
  }
  board.onpointerup = (e) => {
    if (!e.isPrimary) return;
    if (ghost.length) {
      moveGhost(e);
      const target = ghost[0],
        ok = okGhost;
      clearGhost();
      if (ok) pick(target, true);
      else {
        s.invalid++;
        s.errors[mode]++;
        sound("invalid");
        paint("配置を取り消しました");
      }
      return;
    }
    if (dual && drag && selected.length) {
      if (board.contains(document.elementFromPoint(e.clientX, e.clientY)))
        confirm();
      else {
        selected = [];
        paint();
      }
    }
    endStroke();
    drag = false;
  };
  board.onpointercancel = (e) => {
    if (!e.isPrimary) return;
    clearGhost();
    stroke = null;
    drag = false;
    selected = [];
    paint();
  };
  on("home", home);
  on("star", async () => {
    a.favorite = !a.favorite;
    await update(a, { favorite: a.favorite });
    $("star").setAttribute("aria-pressed", String(!!a.favorite));
    $("star").textContent = a.favorite ? "★" : "☆";
  });
  on("pause", () => {
    if (s.end) return;
    invalidate();
    paused = !paused;
    pauseClock(paused);
    board.style.visibility = paused ? "hidden" : "";
    $("pause").textContent = paused ? "再開" : "休止";
  });
  function action(id: string, fn: () => void) {
    on(id, () => {
      if (!s.end && !paused && !show) {
        invalidate();
        fn();
      }
    });
  }
  action("cancel", () => {
    selected = [];
    paint();
  });
  action("undo", () => {
    if (g.past.length) {
      g.future.push(snapshot());
      Object.assign(g, g.past.pop()!);
      s.undo++;
      sound("undo");
      selected = [];
      paint();
    }
  });
  action("redo", () => {
    if (g.future.length) {
      g.past.push(snapshot());
      Object.assign(g, g.future.pop()!);
      s.redo++;
      sound("undo");
      selected = [];
      paint();
      if (cleared(a, g)) finish();
    }
  });
  action("reset", () => {
    if (!window.confirm("この問題の盤面とメモを最初からやり直しますか？"))
      return;
    s.reset++;
    apply(blank());
  });
  on("answer", () => {
    if (
      paused ||
      s.end ||
      (!show &&
        !window.confirm("正解を表示しますか？ 解答参照として記録されます。")) ||
      !allowHelp()
    )
      return;
    invalidate();
    show = !show;
    if (show) {
      s.assists++;
      learn();
    } else $("learn").innerHTML = "";
    s.answer = true;
    selected = [];
    $("answer").textContent = show ? "閉じる" : "正解";
    paint();
  });
  modes.forEach((_, i) =>
    action("mode" + i, () => {
      if (mode === i) return;
      if (
        selected.length &&
        !window.confirm(
          "選択途中のマスを解除して操作を切り替えますか？ 確定済みの領域とメモは残ります。",
        )
      )
        return;
      s.switches++;
      mode = i;
      store("sb4-mode", i);
      s.mode = modes[i];
      play();
    }),
  );
  if (mode === 1) {
    $("extra").innerHTML = button("confirm", "確定", true);
    action("confirm", confirm);
  }
  if (mode === 2) {
    $("extra").innerHTML =
      (a.r ? button("rotate", "回転") : "") +
      (a.f ? button("flip", "反転") : "");
    if (a.r)
      action("rotate", () => {
        piece = rotate(piece);
        paint();
      });
    if (a.f)
      action("flip", () => {
        piece = flip(piece);
        paint();
      });
  }
  function record() {
    if (!prefs.record) return false;
    return store(
      hist,
      [s, ...records().filter((t) => t.start !== s.start)].slice(0, 200),
    );
  }
  let saving = Promise.resolve();
  let advancing = false;
  async function next() {
    if (advancing || !board.isConnected) return;
    advancing = true;
    const trigger = $("skip") as HTMLButtonElement | null;
    if (trigger) trigger.disabled = true;
    try {
      await advanceGame();
    } finally {
      if (board.isConnected) {
        advancing = false;
        if (trigger) trigger.disabled = false;
      }
    }
  }
  async function advanceGame() {
    if (g.trial && !s.end) return home();
    if (s.source === "JOURNEY" && !s.end) {
      home();
      $("journey").click();
      return;
    }
    await saving;
    if (!board.isConnected) return;
    dispose();
    if (g.trial) return continueTrial();
    if (s.source === "RECOMMEND" && s.end) {
      const candidate = await nextRecommendation(a);
      if (!board.isConnected) return;
      if (candidate) return begin(candidate, false, "RECOMMEND");
      home();
      $("recommend").click();
      return;
    }
    if (s.source === "JOURNEY" && s.end) {
      const stages = journey(await pool()).flat(),
        idx = stages.findIndex((b) => b.id === a.id);
      const next = [...stages.slice(idx + 1), ...stages.slice(0, idx)].find(
        (b) => !b.clears,
      );
      if (!board.isConnected) return;
      if (next) return begin(next, false, "JOURNEY");
      home();
      $("journey").click();
      return;
    }
    if (!s.end) {
      tick(s, false);
      s.end = Date.now();
      record();
      store(slotOf(g), null);
    }
    if (g.day) return home();
    if (g.infinite) return endless(a.grade, g.sizeChoice);
    const items = (await library()).filter((b) => fitsSize(b, g.sizeChoice));
    if (!board.isConnected) return;
    if (items.length)
      await begin(
        items[(items.findIndex((p) => p.key === a.key) + 1) % items.length],
        false,
        "BANK",
        "",
        g.sizeChoice,
      );
    else home();
  }
  on("next", () =>
    g.trial ||
    s.source === "JOURNEY" ||
    window.confirm(
      g.day
        ? "この問題を終了しますか？"
        : "現在の問題を終了し、次へ進みますか？",
    )
      ? next()
      : undefined,
  );
  function finish() {
    if (s.end) return;
    tick(s, false);
    s.end = Date.now();
    s.clear = true;
    $("clock").textContent = time(s.active);
    meter.classList.add("done");
    learn();
    record();
    const parts = regions(a, g),
      hints = s.hints.reduce((n, v) => n + v, 0);
    const result = {
      ms: s.active,
      at: s.end,
      theme: style.theme,
      hints,
      answer: s.answer,
      day: g.day || "",
    };
    const event = {
      a,
      parts,
      result,
      keep: prefs.record,
      trial: g.trial,
      slot: slotOf(g),
      start: s.start,
    };
    store("sb7-pending", event);
    saving = commitEvent(event);
    saving
      .then(() => {
        if (board.isConnected && $("writeState"))
          $("writeState").textContent = "作品を保存しました";
      })
      .catch((e) => {
        if (board.isConnected && $("writeState"))
          $("writeState").textContent =
            "保存失敗 ・ 空き容量を確認し、再起動してください";
        warn(e);
      });
    sound("clear");
    board.classList.add("finished");
    board.classList.remove("panning");
    board.inert = true;
    $("sample").inert = true;
    $("optionsPanel").append($("star"), $("learn"));
    $("star").setAttribute("aria-pressed", String(!!a.favorite));
    for (const id of [
      "commands",
      "modeRow",
      "zoomBar",
      "pause",
      "zoom",
      "normalPlay",
      "reset",
      "answer",
      "next",
    ])
      if ($(id)) $(id).inert = true;
    $("finish").innerHTML =
      '<strong role="status">クリア！</strong>' +
      button(
        "skip",
        g.day
          ? "ホームに戻る"
          : trial && trial.results.length + 1 === trial.ids.length
            ? "結果へ"
            : "次の問題へ",
        true,
      ) +
      '<span id="writeState" role="status">保存中…</span>';
    on("skip", next);
  }
  paint();
}
type Completion = {
  a: Entry;
  parts: Cells[];
  result: import("./progress.ts").Run;
  keep: boolean;
  trial: string;
  slot: string;
  start: number;
};
async function commitEvent(e: Completion) {
  const { a, parts, result } = e;
  safeBoard(a);
  await change(a.key, (b) => completed(b ?? a, parts, result, e.keep));
  const t = getTrial();
  if (t && e.trial === t.id) {
    const updated = advance(t, { ...result, id: a.id });
    if (!save(trialKey, updated))
      throw Error("チャレンジの保存容量が不足しています");
  }
  if (
    [slot, trialSlot, "sb6-daily"].includes(e.slot) &&
    read<Game | null>(e.slot, null)?.s.start === e.start
  )
    if (!store(e.slot, null)) throw Error("途中盤面の更新失敗");
  if (read<Completion | null>("sb7-pending", null)?.start === e.start)
    if (!store("sb7-pending", null)) throw Error("完了記録の更新失敗");
}
init()
  .then(async () => {
    const pending = read<Completion | null>("sb7-pending", null);
    if (pending) await commitEvent(pending).catch(warn);
    home();
  })
  .catch(warn);
