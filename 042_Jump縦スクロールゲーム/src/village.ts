import {
  type Town,
  foxes,
  names,
  rank,
  points,
  tiers,
  openLots,
  buildings,
  available,
  requirement,
  equipment,
  rewards,
} from "./fox.ts";
import { draw as drawGame } from "./art.ts";
import { worlds } from "./world.ts";
import { pairs, type SoundEvent } from "./action.ts";
import {
  type Story,
  record,
  snapshot,
  diary,
  publish,
  changes,
  state,
  past,
  festivals,
} from "./chronicle.ts";
import { archivePanel, postcard } from "./archive.ts";
import { policies } from "./replay.ts";
import { Mini } from "./mini.ts";
import { fresh, inherit } from "./fox.ts";
import { poses } from "./sprites.ts";
import { accents, paths, graph, gallery } from "./living-art.ts";
import { unlock, tone } from "./sound.ts";
import { scale } from "./catalog.ts";
import {
  sites,
  residents,
  period,
  phases,
  simulate,
  jobs,
  interests,
  temper,
  longStudy,
} from "./life.ts";
import { landscape, villagers } from "./village-art.ts";
import {
  plants,
  dna,
  seeds,
  breed,
  plant,
  crosses,
  school,
  swim,
  species,
  creature,
} from "./ecology.ts";
import { effects, paintFox } from "./sprites.ts";
import { saveTown } from "./village-save.ts";
import { museum } from "./world-lab.ts";
import { listen, stopPlayback } from "./sound.ts";
import { stars } from "./catalog.ts";
import { techs } from "./action.ts";
const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const btn = (id: string, label: string, extra = "") =>
  `<button id="${id}" ${extra}>${label}</button>`;
const select = (id: string, label: string, items: string[], value: number) =>
  `<label>${label}<select id="${id}">${items.map((s, i) => `<option value="${i}" ${i === value ? "selected" : ""}>${s}</option>`).join("")}</select></label>`;
const num = (id: string) => Number(($(id) as HTMLSelectElement).value);
const needs = [
  "",
  "村 Lv.2",
  "村 Lv.2",
  "空中花園に到達",
  "天空の海に到達",
  "音楽の島を攻略",
  "星座を完成",
  "村 Lv.2",
  "村 Lv.2",
  "高度の記録を残す",
];
const signs = [
  "家",
  "役場",
  "博物館",
  "庭園",
  "水族館",
  "音楽堂",
  "天文台",
  "洋服店",
  "郵便局",
  "広場",
];
const preview = '<canvas id="view" width="300" height="110"></canvas>';
const context = () => ($("view") as HTMLCanvasElement).getContext("2d")!;
export function village(
  v: Town,
  title: () => void,
  play: () => void,
  volume: () => number,
  practice: (id: number) => void,
  results: () => {
    combo: number;
    perfect: number;
    saves: number;
    echoes: Record<string, SoundEvent[]>;
  },
  bgm: () => number,
) {
  const root = $("town"),
    top = $("vTop"),
    foot = $("vFoot"),
    sheet = $("vSheet"),
    body = $("vBody");
  const canvas = $("map") as HTMLCanvasElement,
    c = canvas.getContext("2d")!;
  const bg = document.createElement("canvas");
  bg.width = 360;
  bg.height = 680;
  const base = bg.getContext("2d")!;
  let people = residents(v),
    lots = openLots(v),
    level = rank(v),
    phase = -1,
    time = 0,
    lastSave = 0;
  const real = v;
  let labMode = false,
    mini = new Mini(),
    fishLimit = 0,
    speed = 1,
    routes = false,
    updateMs = 0,
    drawMs = 0,
    carry = 0,
    observing = false,
    zoom = 1,
    focus = -1,
    lastSound = -1;
  let animate: ((t: number, dt: number) => void) | undefined;
  function store() {
    if (labMode) return;
    $("vWarning").textContent = saveTown(v)
      ? ""
      : "保存できません。変更はページを再読み込みするまで有効です。";
  }
  function header() {
    $("guide")?.remove();
    top.innerHTML =
      `<div><strong>Lv.${level}　${tiers[level - 1]}</strong><br>住人 ${people.length} / 8　◆ ${points(v)} pt　<span id="phase"></span></div>` +
      btn("vTime", "時間") +
      btn("vExit", "戻る");
    $("vExit").onclick = () => (labMode ? switchLab(false) : leave(title));
    $("vTime").onclick = () => show(11);
    foot.innerHTML =
      `<div id="vWarning" role="status"></div><div class="vNav">${btn("vFox", "住人")}${btn("vList", "施設")}${btn("living", "くらし")}${btn("vWear", "着替え")}</div>` +
      btn(
        "vPlay",
        labMode ? "VILLAGE LAB" : "▶　" + names[v.id] + "で冒険",
        'class="gold"',
      );
    $("living").onclick = () => show(12);
    $("vList").onclick = () => show(10);
    $("vFox").onclick = () => show(0);
    $("vWear").onclick = () => show(7);
    $("vPlay").onclick = () => (labMode ? show(21) : leave(play));
    root.querySelectorAll(".lot").forEach((el) => el.remove());
    sites.forEach(([x, y], i) => {
      if (!lots[i]) return;
      const b = document.createElement("button");
      b.className = "lot";
      b.dataset.site = String(i);
      b.setAttribute("aria-label", buildings[i]);
      b.style.left = x / 3.6 + "%";
      b.style.top = (y - 55) / 6.8 + "%";
      b.innerHTML =
        "<span>" +
        signs[i] +
        (i === 8 && [...v.mail, ...v.life.posts].some((m) => !m.read)
          ? " ●"
          : "") +
        "</span>";
      b.onclick = () => show(i);
      root.insertBefore(b, sheet);
    });
    if (level === 1)
      top.insertAdjacentHTML(
        "afterend",
        '<div id="guide">「救出」のキツネにふれて仲間にしよう</div>',
      );
    if (!$("guide"))
      top.insertAdjacentHTML("afterend", '<button id="guide"></button>');
    $("guide").onclick = () => show(mini.active ? 16 : 15);
    if (labMode) $("vExit").textContent = "終了";
    phase = -1;
  }
  function open() {
    carry = 0;
    unlock();
    root.hidden = false;
    time = v.life.time;
    sheet.hidden = true;
    people = residents(v);
    if (mini.active && !mini.replay) {
      const p = people.find((q) => q.id === mini.active!.report.id);
      if (p) p.away = true;
      const mate = people.find((q) => q.id === mini.active!.report.partner);
      if (mate) mate.away = true;
    }
    lots = openLots(v);
    level = rank(v);
    header();
    store();
    draw(0);
  }
  function close() {
    stopObserver();
    animate = undefined;
    stopPlayback();
    sheet.hidden = true;
    body.replaceChildren();
    header();
    store();
    draw(0);
  }
  function leave(done: () => void) {
    close();
    root.hidden = true;
    done();
  }
  function back() {
    if (observing) {
      stopObserver();
      return;
    }
    sheet.hidden ? (labMode ? switchLab(false) : leave(title)) : close();
  }
  let cx = 180,
    cy = 340,
    observerSpeed = 1;
  const actualMini = mini;
  let realPeople = people;
  function fixture(n: number) {
    v = fresh();
    if (n >= 2) {
      inherit(v, { "world/0": new Date().toISOString() }, [1]);
      v.best = 62;
    }
    if (n >= 3) {
      inherit(v, { "world/1": "", "world/2": "", "world/3": "" }, [2, 3]);
      v.plants.fill(2, 0, 3);
    }
    if (n >= 4) {
      inherit(
        v,
        {
          "world/4": "",
          "world/5": "",
          "star/0": "",
          "star/1": "",
          "actor/0": "",
          "actor/1": "",
          "island/0": "",
          "island/2": "",
          "tech/0": "",
          "title/relay": "",
        },
        [4, 5],
      );
      v.best = 3280;
      v.coins = 100;
      v.plants.fill(3, 0, 8);
      v.tank.fill(new Date().toISOString());
    }
    v.plants.forEach((n, j) => {
      if (n) v.life.genes[j] = dna(5701, j);
    });
    v.life.history = labHistory;
    snapshot(v, "LAB Lv." + n);
    time = lastSave = carry = 0;
    mini = new Mini();
    people = residents(v);
    lots = openLots(v);
    level = rank(v);
    phase = -1;
  }
  let labHistory: Town["life"]["history"] = [];
  function switchLab(on: boolean) {
    if (on) {
      store();
      realPeople = people;
      labMode = true;
      labHistory = [];
      for (let n = 1; n <= 4; n++) fixture(n);
    } else {
      v = real;
      mini = actualMini;
      labMode = false;
      speed = 1;
      fishLimit = 0;
      routes = false;
      time = v.life.time;
      carry = 0;
      lastSave = time;
      people = realPeople;
      lots = openLots(v);
      level = rank(v);
    }
    close();
  }
  function stopObserver() {
    if (!observing) return;
    observing = false;
    zoom = 1;
    focus = -1;
    speed = observerSpeed;
    root.classList.remove("watching", "clean");
    $("observer")?.remove();
    if (document.fullscreenElement === $("game"))
      void document.exitFullscreen();
  }
  function observer() {
    observing = true;
    observerSpeed = speed;
    root.classList.add("watching");
    root.insertAdjacentHTML(
      "beforeend",
      '<section id="observer">' +
        select(
          "follow",
          "視点",
          ["村全体", "自動", ...people.map((p) => names[p.id])],
          0,
        ) +
        '<label>拡大<input type="range" id="zoom" min="1" max="2.8" step=".1" value="1"></label>' +
        select("pace", "時間", ["停止", "×1", "×4", "×12"], 1) +
        '<div class="choices">' +
        btn("toGarden", "庭園", lots[3] ? "" : "disabled") +
        btn("toTank", "水族館", lots[4] ? "" : "disabled") +
        btn("full", "全画面") +
        btn("hideUI", "表示を隠す") +
        btn("obsExit", "村へ戻る") +
        "</div><small>画面をタップして表示を戻す</small></section>",
    );
    $("follow").onchange = () => {
      focus = num("follow") - 1;
      zoom = focus < 0 ? 1 : 1.9;
      ($("zoom") as HTMLInputElement).value = String(zoom);
    };
    $("zoom").oninput = () => (zoom = num("zoom"));
    $("pace").onchange = () => (speed = [0, 1, 4, 12][num("pace")]);
    $("full").onclick = () => {
      if ($("game").requestFullscreen)
        void $("game")
          .requestFullscreen()
          .catch(() => root.classList.add("clean"));
      else root.classList.add("clean");
    };
    $("hideUI").onclick = () => root.classList.add("clean");
    $("obsExit").onclick = stopObserver;
    $("toGarden").onclick = () => show(3);
    $("toTank").onclick = () => show(4);
  }
  canvas.onclick = (e) => {
    if (observing) {
      root.classList.toggle("clean");
      return;
    }
    const p = people.find(
      (q) =>
        !q.away &&
        Math.hypot(
          q.x - (e.offsetX * 360) / canvas.clientWidth,
          q.y - 15 - (e.offsetY * 680) / canvas.clientHeight,
        ) < 21,
    );
    if (p) {
      p.chat = 2;
      p.speech = "こんにちは！";
      show(0, p.id);
    }
  };
  function draw(dt: number) {
    if (root.hidden) return;
    const start = performance.now();
    const delta = dt * speed;
    time += delta;
    const day = period(v.clock, time);
    carry += delta;
    const before = v.life.serial;
    while (carry >= 0.1) {
      simulate(v, people, day, 0.1, level, lots);
      carry -= 0.1;
    }
    if (speed && mini.tick(v, people, delta)) store();
    const l = v.life;
    if (before !== l.serial && l.events[0]?.weight >= 3) {
      phase = -1;
      store();
    }
    updateMs = performance.now() - start;
    if (sheet.hidden) {
      if (phase !== day) {
        phase = day;
        landscape(base, v, phase, lots, level);
        $("phase").textContent = phases[phase];
      }
      const text =
        l.festival >= 0
          ? "✦ " + festivals[l.festival] + " ✦"
          : mini.active
            ? "▶ " + names[mini.active.g.fox.id] + "の冒険を観る"
            : l.events[0]?.result ||
              (level === 1
                ? "「救出」のキツネにふれて仲間にしよう"
                : "くらしから日記や新聞を読めます");
      if ($("guide").textContent !== text) $("guide").textContent = text;
      c.save();
      if (observing && zoom > 1) {
        let x = 180,
          y = 340;
        const recent = l.events[0];
        const p =
          focus > 0
            ? people[focus - 1]
            : focus === 0
              ? (people.find((p) => p.chat && !p.away) ??
                people[Math.floor(time / 7) % people.length])
              : undefined;
        if (
          focus === 0 &&
          recent &&
          l.time - recent.time < 5 &&
          [3, 4, 5, 9].includes(recent.site)
        )
          [x, y] = sites[recent.site];
        else if (p) {
          x = p.x;
          y = p.y - 14;
        }
        cx += (x - cx) * 0.05;
        cy += (y - cy) * 0.05;
        c.translate(180, 340);
        c.scale(zoom, zoom);
        c.translate(
          -Math.max(180 / zoom, Math.min(360 - 180 / zoom, cx)),
          -Math.max(340 / zoom, Math.min(680 - 340 / zoom, cy)),
        );
      }
      c.drawImage(bg, 0, 0);
      accents(c, v, time);
      if (routes) paths(c, people);
      villagers(c, v, people, time);
      c.restore();
      const step = l.festival >= 0 ? 0.31 : worlds[day].beat * 2;
      const beat = Math.floor(time / step);
      if (l.ambient && speed && lastSound !== beat) {
        lastSound = beat;
        const w = worlds[l.festival >= 0 ? 2 : day];
        tone(
          scale[w.notes[beat % 8]] / (l.festival >= 0 ? 1 : 2),
          bgm() * 0.6,
          step * 1.25,
        );
        if (beat % 5 === 0)
          tone(
            day === 3 ? 930 : 1200,
            bgm() * 0.15,
            0.32,
            day === 3 ? 1020 : 1660,
          );
      }
    }
    animate?.(time, dt);
    drawMs = performance.now() - start - updateMs;
    if (time - lastSave > 30) {
      lastSave = time;
      store();
    }
  }
  const dayNow = () => period(v.clock, time);
  function show(i: number, id = v.id) {
    stopObserver();
    stopPlayback();
    animate = undefined;
    sheet.hidden = false;
    body.scrollTop = 0;
    function panel(html: string) {
      body.innerHTML =
        `<div class="vBar"><h2>${titleNames[i - 12] || buildings[i] || (i === 10 ? "施設一覧" : "村の時間")}</h2>${btn("vClose", "閉じる")}</div>` +
        html;
      $("vClose").onclick = close;
      if (i >= 13 && i <= 21) {
        const b = document.createElement("button");
        b.id = "desk";
        b.textContent = "‹";
        b.setAttribute("aria-label", "くらしに戻る");
        b.onclick = () => show(12);
        body.querySelector(".vBar")!.prepend(b);
      }
    }
    const l = v.life;
    const ids = v.joined.flatMap((d, k) => (d ? [k] : []));
    const titleNames = [
      "村のくらし",
      "相関図",
      "キツネの日記",
      "村の新聞",
      "キツネの冒険隊",
      "発展の記録",
      "空の地図",
      "動作図鑑",
      "記録の管理",
      "VILLAGE LAB",
    ];
    const view = (w = 300, h = 300) =>
      '<canvas id="view" width="' + w + '" height="' + h + '"></canvas>';
    const who = () =>
      select(
        "who",
        "住人",
        ids.map((i) => names[i]),
        Math.max(0, ids.indexOf(id)),
      );
    const stamp = (e: Story) =>
      esc(e.at.slice(0, 10)) +
      "　村の" +
      (1 + Math.floor(e.time / 200)) +
      "日目";
    if (i === 12) {
      panel(
        '<div class="choices">' +
          titleNames
            .slice(1)
            .map((s, j) => btn("page" + (13 + j), s))
            .join("") +
          btn("observe", "観察モード") +
          "</div>" +
          btn("photo", "村の記念写真を保存") +
          '<label>打ち上げ花火<input id="fire" type="checkbox" ' +
          (l.fireworks ? "checked" : "") +
          '></label><label>村のBGM・環境音<input id="amb" type="checkbox" ' +
          (l.ambient ? "checked" : "") +
          "></label>",
      );
      titleNames
        .slice(1)
        .forEach((_, j) => ($("page" + (13 + j)).onclick = () => show(j + 13)));
      $("observe").onclick = () => {
        close();
        observer();
      };
      $("photo").onclick = () => void postcard(v, canvas);
      $("fire").onchange = () => {
        l.fireworks = !l.fireworks;
        store();
      };
      $("amb").onchange = () => {
        l.ambient = !l.ambient;
        store();
      };
      return;
    }
    if (i === 13) {
      const others = ids
        .filter((j) => j !== id)
        .sort((a, b) => v.friend[id][b] - v.friend[id][a]);
      panel(
        view() +
          who() +
          "<p>線が太いほど親密。金色は親密度8以上</p>" +
          (others
            .map((j, index) => {
              const common = interests(id).filter((x) =>
                interests(j).includes(x),
              );
              return (
                "<p>" +
                (!index && v.friend[id][j] ? "★ " : "") +
                names[j] +
                "　♥ " +
                v.friend[id][j] +
                "　" +
                l.meetings[id][j] +
                " 回<br>共通の趣味　" +
                (common.join("・") || "なし") +
                "</p>"
              );
            })
            .join("") || "冒険で仲間を探そう") +
          "<h3>最近の交流</h3>" +
          l.events
            .filter((e) => e.kind === "交流" && e.who.includes(id))
            .slice(0, 6)
            .map((e) => esc(e.result))
            .join("<br>"),
      );
      $("who").onchange = () => show(i, ids[num("who")]);
      const ctx = context();
      animate = (t) => graph(ctx, v, t);
      return;
    }
    if (i === 14) {
      const rows = l.diary[id];
      panel(
        who() +
          (rows
            .map(
              (e) =>
                '<section class="letter">' +
                stamp(e) +
                "<p>" +
                esc(diary(e, id)) +
                "</p>" +
                btn(
                  "pin" + e.id,
                  l.pinned.includes(e.id) ? "★ 解除" : "☆ 残す",
                  !l.pinned.includes(e.id) && l.pinned.length >= 16
                    ? "disabled"
                    : "",
                ) +
                "</section>",
            )
            .join("") || "出来事を待っています"),
      );
      $("who").onchange = () => show(i, ids[num("who")]);
      rows.forEach(
        (e) =>
          ($("pin" + e.id).onclick = () => {
            if (l.pinned.includes(e.id))
              l.pinned = l.pinned.filter((n) => n !== e.id);
            else l.pinned.push(e.id);
            store();
            show(i, id);
          }),
      );
      return;
    }
    if (i === 15) {
      publish(v);
      panel(
        '<div class="paper"><strong>✦ FOX NEWS ✦</strong>' +
          (l.issues
            .map(
              (rows) =>
                "<section>" +
                stamp(rows[0]) +
                "<h3>" +
                esc(rows[0].result) +
                "</h3>" +
                rows
                  .slice(1)
                  .map((e) => "<p>" + esc(e.result) + "</p>")
                  .join("") +
                "</section>",
            )
            .join("") || "<p>出来事があれば村の45秒ごとに発行します。</p>") +
          "</div>",
      );
      return;
    }
    if (i === 16) {
      const trip = mini.active;
      const targets = worlds.flatMap((_, j) =>
        j === 0 ||
        v.seen["world/" + j] ||
        (j >= 6 && !!(v.relics & (1 << (j - 6))))
          ? [j]
          : [],
      );
      const roster = people.map((a) => a.id);
      panel(
        (trip
          ? "<p>" +
            names[trip.report.id] +
            (trip.report.partner === undefined
              ? ""
              : " ＋ " + names[trip.report.partner]) +
            "　" +
            policies[trip.report.policy] +
            "　#" +
            trip.report.seed +
            "</p>" +
            view(360, 680)
          : "<p>隊長と行き先を選択。仲間がいれば1匹同行して旗を集めます。新世界を測量し、秘宝と合わせて空を復元しよう。</p>" +
            select(
              "leader",
              "隊長",
              roster.map((k) => names[k]),
              0,
            ) +
            select(
              "destination",
              "行き先",
              targets.map(
                (k) =>
                  worlds[k].name +
                  (k >= 6 && v.surveyed & (1 << (k - 6)) ? " ✓" : ""),
              ),
              targets.length - 1,
            ) +
            btn("depart", "冒険を見送る")) +
          "<h3>村の旗　" +
          l.prizes.length +
          "/" +
          worlds.length * names.length +
          "</h3>" +
          l.reports
            .map(
              (r, j) =>
                '<section class="letter">' +
                names[r.id] +
                (r.partner === undefined ? "" : " ＋ " + names[r.partner]) +
                "　" +
                policies[r.policy] +
                "　#" +
                r.seed +
                "<br>" +
                esc(r.worlds.join(" → ")) +
                "　" +
                r.height +
                " m<p>生物　" +
                esc(r.actors.join("・") || "なし") +
                "<br>浮島　" +
                esc(r.isles.join("・") || "なし") +
                "<br>" +
                esc(r.highlights.join(" / ") || "通常の旅") +
                "</p>" +
                esc(r.prize) +
                (trip ? "" : btn("repro" + j, "この旅を再生")) +
                "</section>",
            )
            .join(""),
      );
      if (trip) {
        const ctx = context();
        animate = () => {
          if (!mini.active) {
            show(i);
            return;
          }
          drawGame(trip.g, trip.g.time, false, []);
          ctx.drawImage(
            document.querySelector<HTMLCanvasElement>("#game>canvas")!,
            0,
            0,
          );
        };
      } else {
        $("depart").onclick = () => {
          mini.start(
            v,
            people,
            undefined,
            targets[($("destination") as HTMLSelectElement).selectedIndex],
            roster[($("leader") as HTMLSelectElement).selectedIndex],
          );
          store();
          show(i);
        };
        l.reports.forEach(
          (r, j) =>
            ($("repro" + j).onclick = () => {
              mini.start(v, people, r);
              show(i);
            }),
        );
      }
      return;
    }
    if (i === 17) {
      const rows = l.history.slice();
      let pos = 0,
        rate = 0,
        elapsed = 0;
      panel(
        view(360, 680) +
          '<p id="era"></p>' +
          select(
            "eraChoice",
            "年月順",
            rows.map((s, k) => k + 1 + " " + esc(s.reason)),
            0,
          ) +
          '<div class="vNav">' +
          btn("prevEra", "前へ") +
          btn("nextEra", "次へ") +
          "</div>" +
          select("rate", "自動再生", ["停止", "×1", "×2", "×4"], 0),
      );
      const ctx = context();
      function render(k: number) {
        pos = (rows.length + k) % rows.length;
        const s = rows[pos],
          copy = past(s);
        landscape(ctx, copy, s.day, s.lots, s.level);
        accents(ctx, copy, 0);
        villagers(ctx, copy, residents(copy), 0);
        $("era").textContent =
          s.at.slice(0, 10) + "　Lv." + s.level + "　" + s.reason;
        ($("eraChoice") as HTMLSelectElement).value = String(pos);
      }
      render(0);
      $("prevEra").onclick = () => render(pos - 1);
      $("nextEra").onclick = () => render(pos + 1);
      $("eraChoice").onchange = () => render(num("eraChoice"));
      $("rate").onchange = () => (rate = [0, 1, 2, 4][num("rate")]);
      animate = (_, dt) => {
        elapsed += dt * rate;
        if (elapsed >= 2) {
          elapsed = 0;
          render(pos + 1);
        }
      };
      return;
    }
    if (i === 18) {
      panel(
        '<p>訪問済みの世界で練習できます。練習は記録・報酬の対象外です。</p><div class="choices">' +
          worlds
            .map((w, j) =>
              btn(
                "zoneVisit" + j,
                v.seen["world/" + j] ? w.name + "へ" : w.m + " m ？",
                !labMode && v.seen["world/" + j] ? "" : "disabled",
              ),
            )
            .join("") +
          "</div><h3>SKY DNA・星雲色</h3>" +
          (v.dna.map((n) => "#" + n).join(" / ") || "未発見") +
          v.routes
            .map(
              (r, j) =>
                '<section class="letter">' +
                (j ? "過去" : "最新") +
                "　#" +
                r.seed +
                "　" +
                esc(r.version) +
                '<div class="route">' +
                r.steps
                  .map(
                    (s) =>
                      "<p>" +
                      (s.gate ? "◇ 分岐　" : "● ") +
                      esc(s.world) +
                      "　" +
                      s.h +
                      " m<br>" +
                      esc(s.finds?.join("・") || "") +
                      "</p>",
                  )
                  .join("") +
                "</div>" +
                btn("card" + j, "旅の葉書を保存") +
                "</section>",
            )
            .join(""),
      );
      worlds.forEach(
        (_, j) => ($("zoneVisit" + j).onclick = () => leave(() => practice(j))),
      );
      v.routes.forEach(
        (_, j) => ($("card" + j).onclick = () => void postcard(v, canvas, j)),
      );
      return;
    }
    if (i === 19) {
      panel(
        select("actor", "キツネ", names, id) +
          select("pose", "動作", poses, 0) +
          view(300, 154) +
          btn("allFrames", "全員 × 全動作") +
          '<p>一覧は左右にスクロールできます。</p><div class="atlas"><canvas id="atlas" width="720" height="980"></canvas></div>',
      );
      const ctx = context(),
        atlas = ($("atlas") as HTMLCanvasElement).getContext("2d")!;
      $("allFrames").onclick = () =>
        $("atlas").scrollIntoView({ block: "nearest" });
      animate = (t) => {
        gallery(ctx, t, num("pose"), num("actor") % 8, v.gear);
        gallery(atlas, t);
      };
      return;
    }
    if (i === 20) {
      panel(labMode ? "LABでは保存・復元できません。" : "");
      if (!labMode) archivePanel(v, body);
      return;
    }
    if (i === 21) {
      if (!labMode) {
        panel(
          "<p>試験専用の村で試します。通常のセーブには反映されません。</p>" +
            btn("beginLab", "LAB を開始"),
        );
        $("beginLab").onclick = () => {
          switchLab(true);
          show(i);
        };
        return;
      }
      panel(
        "<p>試験データのみ　通常記録には反映しません</p>" +
          btn("endLab", "LAB を終了") +
          '<div class="choices">' +
          [1, 2, 3, 4].map((n) => btn("lv" + n, "Lv." + n)).join("") +
          "</div>" +
          select(
            "population",
            "住人",
            [1, 5, 8, 10, 20, 50].map(String),
            [1, 5, 8, 10, 20, 50].indexOf(people.length),
          ) +
          select("trait", "先頭の性格", temper, people[0].trait) +
          '<label>親密度 1 ↔ 2<input id="bond" type="range" min="0" max="100" value="' +
          v.friend[0][1] +
          '"></label>' +
          select(
            "speed",
            "時間",
            ["停止", "×1", "×4", "×12", "×30"],
            [0, 1, 4, 12, 30].indexOf(speed),
          ) +
          select(
            "fishCount",
            "生物数",
            ["通常", "10", "30", "50"],
            [0, 10, 30, 50].indexOf(fishLimit),
          ) +
          select(
            "growth",
            "成長段階",
            ["種", "若芽", "開花", "成長", "満開"],
            Math.max(0, v.plants[0] - 1),
          ) +
          select("party", "祭り", festivals, 0) +
          btn("fest", "開催") +
          '<label>経路を描画<input type="checkbox" id="paths" ' +
          (routes ? "checked" : "") +
          "></label>" +
          '<div class="choices">' +
          btn("demoTrip", "冒険試験") +
          btn("demoMail", "手紙・日記・新聞") +
          btn("study30", "30日間") +
          btn("study100", "100日間") +
          '</div><output id="study"></output><pre id="labInfo"></pre>',
      );
      $("endLab").onclick = () => switchLab(false);
      for (let j = 1; j < 5; j++)
        $("lv" + j).onclick = () => {
          fixture(j);
          close();
        };
      $("population").onchange = () => {
        people = residents(v, [1, 5, 8, 10, 20, 50][num("population")]);
        show(i);
      };
      $("trait").onchange = () => (people[0].trait = num("trait"));
      $("bond").oninput = () => (v.friend[0][1] = v.friend[1][0] = num("bond"));
      $("speed").onchange = () => (speed = [0, 1, 4, 12, 30][num("speed")]);
      $("fishCount").onchange = () =>
        (fishLimit = [0, 10, 30, 50][num("fishCount")]);
      $("growth").onchange = () => {
        const old = state(v);
        v.plants.fill(num("growth") + 1, 0, 8);
        changes(v, old, 0);
        store();
      };
      $("fest").onclick = () => {
        l.festival = -1;
        l.until = 0;
        l.queue = [num("party")];
        close();
      };
      $("paths").onchange = () => (routes = !routes);
      $("demoTrip").onclick = () => {
        mini.start(v, people);
        show(16);
      };
      $("demoMail").onclick = () => {
        record(
          v,
          "演奏会",
          [0],
          5,
          "lab/" + l.serial,
          "旅人キツネが演奏会を開いた",
          4,
        );
        l.lastPrint = -60;
        publish(v);
        show(15);
      };
      for (const days of [30, 100])
        $("study" + days).onclick = () => {
          const target = $("study");
          target.textContent = "計測中…";
          setTimeout(() => {
            if (target.isConnected)
              target.textContent = JSON.stringify(
                longStudy(structuredClone(v), people.length, days),
                null,
                2,
              );
          }, 50);
        };
      let previous = -1;
      animate = (t) => {
        if (previous === Math.floor(t * 3)) return;
        previous = Math.floor(t * 3);
        $("labInfo").textContent =
          "更新 " +
          updateMs.toFixed(2) +
          " ms / 描画 " +
          drawMs.toFixed(2) +
          " ms\nヒープ " +
          ((performance as any).memory?.usedJSHeapSize || "未取得") +
          " B　イベント " +
          l.serial +
          " 件 / " +
          Math.floor(l.time) +
          " 秒\n" +
          people
            .map(
              (p) =>
                names[p.id] +
                "　" +
                jobs[p.action] +
                " → " +
                Math.round(p.dx) +
                "," +
                Math.round(p.dy) +
                "　" +
                p.reason,
            )
            .join("\n");
      };
      return;
    }
    if (i === 10) {
      panel(
        (level === 1
          ? `<p>あと ${5 - points(v)} pt で村 Lv.2<br>冒険を終えると1 pt、初めて訪れた世界ごとに3 pt増えます。</p>`
          : "") +
          buildings
            .map((s, j) =>
              btn(
                "site" + j,
                s + (lots[j] ? "" : "　" + needs[j]),
                lots[j] ? "" : "disabled",
              ),
            )
            .join(""),
      );
      buildings.forEach((_, j) => ($("site" + j).onclick = () => show(j)));
      return;
    }
    if (i === 11) {
      panel(
        select("clock", "時間帯", ["自動", "端末の時刻", ...phases], v.clock) +
          "<p>自動では50秒ごとに時間が進みます。</p>",
      );
      $("clock").onchange = () => {
        v.clock = num("clock");
        store();
      };
      return;
    }
    if (!lots[i] && i !== 7) {
      panel(needs[i]);
      return;
    }
    if (i === 0) {
      const f = foxes[id],
        s = v.stats[id],
        p = people.find((q) => q.id === id);
      panel(
        select(
          "resident",
          "キツネ",
          names.map((s, j) => s + (v.joined[j] ? "" : "　未加入")),
          id,
        ) +
          preview +
          `<p>${f[2]}　好きなことは${f[3]}<br>個性　${f[4]}</p>` +
          (p
            ? `<p>${v.joined[id].slice(0, 10)} からの仲間　<span id="job"></span><br>冒険 ${s.runs} 回　コイン ${s.coins} 枚<br>標準 ${s.best[0]} m　個性あり ${s.best[1]} m<br>交流 ${v.life.meetings[id].reduce((a, b) => a + b, 0)} 回</p>` +
              btn(
                "choose",
                v.id === id ? "選択中" : "この子を選ぶ",
                v.id === id ? "disabled" : "",
              )
            : `<p>参加条件　${f[6]}</p>`) +
          `<label>個性を使う<input type="checkbox" id="personal" ${v.personal ? "checked" : ""}></label><small>オフなら全員同じ性能です。足元の判定は共通です。</small>`,
      );
      $("resident").onchange = () => show(i, num("resident"));
      $("personal").onchange = () => {
        v.personal = ($("personal") as HTMLInputElement).checked;
        store();
      };
      if (p)
        $("choose").onclick = () => {
          v.id = id;
          close();
        };
      const ctx = context();
      animate = (t) => {
        ctx.clearRect(0, 0, 300, 110);
        paintFox(ctx, id, 0, t, 150, 100, 4, 1, v.gear);
        if (p) $("job").textContent = p.moving ? "移動中" : jobs[p.action];
      };
    }
    if (i === 1) {
      const next = [0, 5, 20, 45][level];
      const awards = Object.entries(rewards)
        .filter(([k]) => v.seen[k])
        .map(([, name]) => name);
      panel(
        `<h3>${tiers[level - 1]}　${points(v)} pt</h3><p>${next ? "次のレベルまで " + (next - points(v)) + " pt" : "最高レベル"}<br>冒険、初発見、救出で村が育ちます。</p><p>冒険 ${v.runs} 回　救出 ${v.rescued.length} 匹<br>最高 ${v.best} m　コイン ${v.coins} 枚</p><h3>復元した空</h3>${
          worlds
            .slice(6)
            .filter((_, i) => v.relics & v.surveyed & (1 << i))
            .map((w) => w.name)
            .join(" ・ ") || "秘宝を集めて冒険隊を送ろう"
        }<h3>村の宝物</h3>${awards.join(" ・ ") || "新しい世界を探しに行こう"}<h3>最近の出来事</h3>${v.growth.map(esc).join("<br>") || "まだ記録はありません"}`,
      );
    }
    if (i === 2) {
      museum(body, close, volume(), "村に戻る");
    }
    if (i === 3) {
      panel(
        '<canvas id="view" width="300" height="210"></canvas><p>冒険を終えると成長。段階3から交配できます。</p>' +
          '<output id="plantInfo">花をタップして個体を観察</output>' +
          crosses
            .map(([a, b], j) =>
              btn(
                "breed" + j,
                seeds[j + 8] + (v.plants[j + 8] ? "　交配済" : "　交配"),
                v.plants[j + 8] || v.plants[a] < 3 || v.plants[b] < 3
                  ? "disabled"
                  : "",
              ),
            )
            .join("") +
          plants
            .map(
              (n, j) =>
                `<p>${j + 1}. ${n}　${v.plants[j] ? v.plants[j] + "/5" : seeds[j]}</p>`,
            )
            .join(""),
      );
      crosses.forEach(
        (_, j) =>
          ($("breed" + j).onclick = () => {
            const old = state(v);
            if (breed(v, j, v.routes[0]?.seed ?? v.runs)) {
              changes(v, old, v.id);
              store();
              show(i);
            }
          }),
      );
      const ctx = context();
      ctx.canvas.onclick = (e) => {
        const j =
          Math.floor((e.offsetX * 4) / ctx.canvas.clientWidth) +
          4 * Math.floor((e.offsetY * 3) / ctx.canvas.clientHeight);
        if (j >= 11 || !v.plants[j]) return;
        const gene = l.genes[j];
        $("plantInfo").textContent =
          plants[j] +
          "　世代 " +
          (j < 8 ? 1 : 2) +
          "　" +
          (j >= 8
            ? "親 " + crosses[j - 8].map((k) => plants[k]).join("＋")
            : "原種") +
          "　DNA " +
          gene +
          (gene % 11 === 0 ? " ★ 希少" : "") +
          "\n" +
          l.events
            .filter((e) => e.kind === "開花" && e.result.includes(plants[j]))
            .map((e) => stamp(e))
            .join(" ");
        if (j === 3 || j === 10) {
          unlock();
          tone(scale[gene % 6], volume(), 0.7);
        }
      };
      animate = (t) => {
        ctx.clearRect(0, 0, 300, 210);
        v.plants.forEach((n, j) => {
          const x = 38 + (j % 4) * 74,
            y = 54 + Math.floor(j / 4) * 69;
          plant(
            ctx,
            j,
            n,
            x,
            y,
            t,
            dayNow(),
            j >= 8 ? v.pollen[j - 8] : l.genes[j] % 11 === 0 ? 3 : 0,
          );
          if (n >= 3) {
            ctx.fillStyle = ["#ffda54", "#ff7a70", "#783295"][l.genes[j] % 3];
            ctx.fillRect(x - 3, y - n * 6 - 17, 3, 3);
          }
          ctx.fillStyle = "white";
          ctx.textAlign = "center";
          ctx.fillText(String(j + 1), x, y + 12);
        });
      };
    }
    if (i === 4) {
      const fish = school(
        v.tank.flatMap((d, j) => (d ? [j] : [])),
        fishLimit,
      );
      let selected = -1;
      panel(
        '<canvas id="view" class="tank" width="300" height="300"></canvas>' +
          '<output id="fishInfo">タップで拡大</output>' +
          select(
            "aquatime",
            "時間",
            ["村と同じ", "早朝", "昼", "夕方", "夜"],
            0,
          ) +
          species
            .map(
              (s, j) =>
                `<p>${s[1]}　${v.tank[j] ? v.tank[j].slice(0, 10) : s[7]}</p>`,
            )
            .join(""),
      );
      const ctx = context();
      ctx.canvas.onclick = (e) => {
        const k = fish.findIndex(
          (f) =>
            Math.hypot(
              f.x - (e.offsetX * 300) / ctx.canvas.clientWidth,
              f.y - (e.offsetY * 300) / ctx.canvas.clientHeight,
            ) < 23,
        );
        selected = selected === k ? -1 : k;
        if (selected >= 0) {
          const id = fish[selected].id,
            s = species[id];
          l.observations[id]++;
          $("fishInfo").textContent =
            s[1] +
            "　" +
            s[5] +
            "　" +
            s[7] +
            "　観察 " +
            l.observations[id] +
            " 回";
        } else $("fishInfo").textContent = "タップで拡大";
      };
      animate = (t, dt) => {
        const night = (num("aquatime") || dayNow() + 1) === 4;
        swim(fish, Math.min(dt * speed, 0.1), t);
        ctx.clearRect(0, 0, 300, 300);
        for (let j = 0; j < 32; j++) {
          ctx.fillStyle = j % 2 ? "#1a4261" : "#295276";
          ctx.fillRect(j * 10, 286 + Math.sin(j) * 4, 10, 22);
          if (j % 4 === 0) {
            ctx.fillStyle = "#45beab";
            for (let k = 0; k < 9; k++)
              ctx.fillRect(
                j * 10 + Math.round(4 * Math.sin(t + j + k * 0.4)),
                287 - k * 4,
                5,
                5,
              );
            ctx.strokeStyle = "#b1f8ff88";
            ctx.beginPath();
            ctx.arc(
              j * 10 + 9 + Math.sin(t * 1.7 + j) * 7,
              272 - ((t * 16 + j * 23) % 280),
              2 + (j % 3),
              0,
              Math.PI * 2,
            );
            ctx.stroke();
          }
        }
        if (night) {
          ctx.fillStyle = "#0a124ea8";
          ctx.fillRect(0, 0, 300, 300);
        }
        fish.forEach((f, j) => {
          if (night && (f.id === 5 || f.id === 2)) {
            ctx.fillStyle = "#a3fff448";
            ctx.beginPath();
            ctx.arc(f.x, f.y, 21, 0, 7);
            ctx.fill();
          }
          creature(
            ctx,
            f.id,
            f.x,
            f.y,
            t,
            species[f.id][2] *
              (j === selected ? 3 : 1.4 + (dna(j, 1) % 5) / 10),
            f.dir,
          );
        });
      };
    }
    if (i === 5) {
      panel(
        preview +
          worlds
            .map((w, j) =>
              v.seen["world/" + j] ? btn("tune" + j, w.name + "のテーマ") : "",
            )
            .join("") +
          "<p>最近の冒険で奏でた音を再生します。</p>" +
          (v.songs
            .map((s, j) =>
              btn("song" + j, "♪　" + (j + 1) + "　" + s.length + "音"),
            )
            .join("") || "まだ演奏がありません"),
      );
      const ctx = context();
      animate = (t) => {
        ctx.clearRect(0, 0, 300, 110);
        paintFox(ctx, 6, 16, t, 150, 96, 4);
      };
      worlds.forEach((w, j) => {
        if (v.seen["world/" + j])
          $("tune" + j).onclick = () =>
            listen(
              w.notes.map((note, k) => ({
                at: k * w.beat,
                d: w.beat * 1.3,
                hz: scale[note] / 2,
              })),
              bgm(),
            );
      });
      body.insertAdjacentHTML(
        "beforeend",
        stars
          .map((s, k) => (results().echoes[k] ? btn("echo" + k, "♫ " + s) : ""))
          .join(""),
      );
      stars.forEach((_, k) => {
        if (results().echoes[k])
          $("echo" + k).onclick = () => listen(results().echoes[k], volume());
      });
      v.songs.forEach(
        (s, j) => ($("song" + j).onclick = () => listen(s, volume())),
      );
    }
    if (i === 6) {
      panel(
        stars
          .map(
            (s, j) =>
              `<p>★　${s}　${v.seen["star/" + j]?.slice(0, 10) || "未発見"}</p>`,
          )
          .join("") + btn("night", "夜空を見る"),
      );
      stars.forEach((s, k) => {
        if (results().echoes[k]) {
          body.insertAdjacentHTML("beforeend", btn("echo" + k, "♫ " + s));
          $("echo" + k).onclick = () => listen(results().echoes[k], volume());
        }
      });
      $("night").onclick = () => {
        v.clock = 5;
        close();
      };
    }
    if (i === 7) {
      panel(
        preview +
          select("fitting", "試着動作", poses, 2) +
          equipment
            .map(
              ([label, ...items], j) =>
                `<label>${label}<select id="gear${j}">${["標準", ...items].map((s, k) => `<option value="${k}" ${v.gear[j] === k ? "selected" : ""} ${labMode || available(v, j, k) ? "" : "disabled"}>${s}${labMode || available(v, j, k) ? "" : " / " + requirement(j, k)}</option>`).join("")}</select></label>`,
            )
            .join("") +
          (lots[7]
            ? btn("keep", "今の衣装を保存（最新3着）") +
              v.sets
                .map((_, j) =>
                  btn("load" + j, "保存した衣装 " + (j + 1) + " を着る"),
                )
                .join("")
            : "<p>村 Lv.2 で洋服店が開き、衣装を保存できます。</p>"),
      );
      equipment.forEach(
        (_, j) =>
          ($("gear" + j).onchange = () => {
            const k = num("gear" + j);
            if (labMode || available(v, j, k)) {
              v.gear[j] = k;
              store();
            }
          }),
      );
      if (lots[7]) {
        $("keep").onclick = () => {
          v.sets.unshift(v.gear.slice());
          v.sets.splice(3);
          store();
          show(i);
        };
        v.sets.forEach(
          (set, j) =>
            ($("load" + j).onclick = () => {
              v.gear = set.slice();
              store();
              show(i);
            }),
        );
      }
      const ctx = context();
      animate = (t) => {
        ctx.clearRect(0, 0, 300, 110);
        effects(ctx, v.gear, 150, 86, t, t % 1);
        paintFox(ctx, v.id, num("fitting"), t, 150, 96, 4, 1, v.gear);
      };
    }
    if (i === 8) {
      panel(
        [...v.mail, ...v.life.posts]
          .map(
            (m, j) =>
              `<section class="letter"><b>${esc(m.id)}${m.read ? "" : "　新着"}</b><p>${esc(m.text)}</p>${btn("fav" + j, m.fav ? "★ お気に入り解除" : "☆ お気に入り")}</section>`,
          )
          .join("") || "次の冒険を終えると手紙が届きます。",
      );
      [...v.mail, ...v.life.posts].forEach((m, j) => {
        m.read = true;
        $("fav" + j).onclick = () => {
          m.fav = !m.fav;
          store();
          show(i);
        };
      });
      store();
    }
    if (i === 9) {
      panel(
        `<h3>★ BEST　${v.best} m</h3>` +
          techs
            .map((s, j) => (v.seen["tech/" + j] ? "🏆 " + s + "<br>" : ""))
            .join("") +
          "<p>最大 " +
          results().combo +
          " CHAIN　PERFECT " +
          results().perfect +
          "<br>生還 " +
          results().saves +
          " 回</p>" +
          pairs
            .map((p, k) => (v.seen["fusion/" + k] ? p[2] + "<br>" : ""))
            .join("") +
          (v.seen["title/relay"] ? "彗星リレー達成" : "") +
          btn("skyMap", "空の地図・練習旅行") +
          "<h3>最近の旅路</h3>" +
          v.routes
            .map(
              (r) =>
                `<section class="letter">${r.at.slice(0, 10)}　#${r.seed}<p>${r.steps.map((s) => (s.gate ? "◇ " : "") + esc(s.world) + " " + s.h + " m").join(" → ")}</p></section>`,
            )
            .join(""),
      );
      $("skyMap").onclick = () => show(18);
    }
  }
  sheet.onclick = (e) => {
    if (e.target === sheet) close();
  };
  window.addEventListener("pagehide", () => {
    if (!root.hidden) store();
  });
  return {
    open,
    back,
    draw,
    get active() {
      return !root.hidden;
    },
  };
}
