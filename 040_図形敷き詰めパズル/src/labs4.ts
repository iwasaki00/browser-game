import { type Cells, metrics } from "./geometry.ts";
import { type Problem, defaults, expose } from "./generator.ts";
import { adapt, asset, states } from "./asset.ts";
import { solve } from "./solver.ts";
import { assess, type Candidate } from "./difficulty.ts";
import { catalog } from "./adaptive.ts";
import {
  init,
  insert,
  backup,
  restore,
  update,
  scan,
  migrate,
  type Entry,
} from "./bank.ts";
import { styles, structural, features } from "./structural.ts";
const $ = (k: string) => document.getElementById(k)!;
const val = (k: string) => ($(k) as HTMLInputElement).value;
const select = (k: string, options: readonly string[]) =>
  '<select id="' +
  k +
  '">' +
  options.map((v) => "<option>" + v + "</option>").join("") +
  "</select>";
const btn = (k: string, t: string) =>
  '<button type="button" id="' + k + '">' + t + "</button>";
let cancel = false;
export async function lab4(
  n: number,
  grid: (a: Cells, b?: Cells[], mini?: boolean) => string,
  current: () => Problem | undefined,
  play: (a: Candidate) => void,
  say: (s: string) => void,
) {
  const on = (k: string, f: () => unknown) =>
    ($(k).onclick = () =>
      Promise.resolve()
        .then(f)
        .catch((e) => say(String(e))));
  try {
    await init();
  } catch (e) {
    say(String(e));
    return;
  }
  if (n === 10) {
    if ($("bQuery")) {
      $("bSearch").click();
      return;
    }
    $("bank4").innerHTML =
      '<h1>PUZZLE BANK</h1><div class="panel"><input id="bQuery" placeholder="難易度 / 方式 / セット名">' +
      select("bState", ["全状態", ...states]) +
      select("bSort", ["created", "quality.score", "grade"]) +
      btn("bSearch", "検索") +
      btn("bPrev", "前") +
      btn("bNext", "次") +
      btn("bAdd", "現在の問題を登録") +
      btn("bVerify", "ページ一括検証") +
      '<input id="bName" placeholder="セット名">' +
      btn("bSet", "ページをセットに追加") +
      btn("bExport", "バックアップ JSONL") +
      '<input type="file" id="bFile">' +
      btn("bImport", "復元・インポート") +
      btn("bStop", "中断") +
      '<p id="bInfo"></p><div id="bRows"></div></div><div class="panel" id="bDetail"></div>';
    let page = 0,
      total = 0,
      items: Entry[] = [];
    async function search() {
      let count = 0;
      const result: Entry[] = [],
        t = performance.now(),
        q = val("bQuery").toLowerCase(),
        state = val("bState");
      await scan((a) => {
        if (
          (state === "全状態" || a.state === state) &&
          [a.id, a.mode, a.grade, ...a.sets].join(" ").toLowerCase().includes(q)
        ) {
          if (Math.floor(count / 10) === page) result.push(a);
          count++;
        }
      }, val("bSort"));
      total = count;
      items = result;
      $("bInfo").textContent =
        count +
        " 件　" +
        (page + 1) +
        " ページ　" +
        (performance.now() - t).toFixed(1) +
        " ms";
      $("bRows").innerHTML = items
        .map((a, i) =>
          btn(
            "row4" + i,
            (a.favorite ? "★ " : "") +
              a.grade +
              " " +
              a.quality.score +
              " L" +
              a.min +
              " " +
              a.state,
          ),
        )
        .join("");
      items.forEach((a, i) => on("row4" + i, () => detail(a)));
      $("bDetail").innerHTML = "";
    }
    function detail(a: Entry) {
      $("bDetail").innerHTML =
        (a.dual
          ? a.dual.pieces
              .map((t) => grid(t.shape, [], true) + " ×" + t.count)
              .join(" ")
          : grid(a.shape, [], true)) +
        '<p id="bSummary" style="overflow-wrap:anywhere"></p>' +
        grid(a.cells) +
        "<details><summary>正解</summary>" +
        grid(a.cells, a.parts) +
        "</details>" +
        btn("bFav", a.favorite ? "★ 解除" : "☆ お気に入り") +
        select("bStatus", states) +
        btn("bSave", "状態変更") +
        (a.dual ? btn("bDual", "DUAL SHAPE LAB") : btn("bPlay", "PLAY"));
      $("bSummary").textContent = [
        a.mode,
        a.grade,
        a.quality.score,
        "L" + a.min,
        a.uses.join("/"),
        a.state,
        a.sets.join(","),
        "評価 " + JSON.stringify(a.human.slice(-3)),
      ].join("　");
      ($("bStatus") as HTMLSelectElement).value = a.state;
      on("bFav", async () => {
        await update(a, { favorite: !a.favorite });
        await search();
      });
      on("bSave", async () => {
        const state = val("bStatus") as Entry["state"];
        if (
          ["APPROVED", "VERIFIED"].includes(state) &&
          migrate(a).grade === "UNRATED"
        )
          throw Error("要再検証");
        await update(a, { state });
        await search();
      });
      if (a.dual) {
        on("bDual", () => $("tab14").click());
        return;
      }
      on("bPlay", () =>
        play(
          assess(
            adapt(
              a,
              solve(a, defaults.limit),
              { ...defaults, ...expose(a), seed: a.seed, count: a.count },
              a.id,
            ),
            a.grade,
          ),
        ),
      );
    }
    on("bSearch", () => {
      page = 0;
      return search();
    });
    on("bNext", () => {
      if ((page + 1) * 10 < total) page++;
      return search();
    });
    on("bPrev", () => {
      page = Math.max(0, page - 1);
      return search();
    });
    on("bAdd", async () => {
      const p = current();
      if (!p) throw Error("問題なし");
      say(
        (await insert(asset(p, p.config.mode, p.config.seed)))
          ? "登録"
          : "重複",
      );
      await search();
    });
    on("bVerify", async () => {
      cancel = false;
      let ok = 0;
      for (const a of items) {
        if (cancel) break;
        let b;
        try {
          b = migrate(a);
          ok++;
        } catch {
          await update(a, { state: "NEEDS_REVIEW" });
          continue;
        }
        await update(a, b);
      }
      say("再検証 " + ok + " 件");
      await search();
    });
    on("bSet", async () => {
      const name = val("bName").trim();
      if (!name) throw Error("セット名が必要です");
      for (const a of items)
        await update(a, { sets: [...new Set([...a.sets, name])] });
      await search();
    });
    on("bExport", async () => {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await backup());
      link.download = "bank.jsonl";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    });
    on("bStop", () => (cancel = true));
    on("bImport", async () => {
      const f = ($("bFile") as HTMLInputElement).files?.[0];
      if (!f) return;
      cancel = false;
      say(
        JSON.stringify(
          await restore(f, (i) => {
            say("読込 " + i);
            return !cancel;
          }),
        ),
      );
      await search();
    });
    await search();
    return;
  }

  if ($("sStyle")) return;
  $("structure").innerHTML =
    '<h1>STRUCTURE LAB</h1><div class="panel">A8 対称 / A9 盤面先行 / A10 境界（現在の問題を親に使用）' +
    select("sStyle", styles) +
    [
      ["Id", "図形ID", 2],
      ["Count", "個数", 4],
      ["Seed", "Seed", 1],
      ["Ratio", "幅 / 高さ", 1],
      ["Batch", "件数", 1],
    ]
      .map(
        ([k, t, v]) =>
          "<label>" +
          t +
          '<input type="number" id="s' +
          k +
          '" value="' +
          v +
          '"></label>',
      )
      .join("") +
    btn("sRun", "生成・一括実験") +
    btn("sStop", "停止") +
    btn("sSave", "登録") +
    btn("sPlay", "PLAY") +
    '<p id="sLog"></p><div id="sView"></div><pre style="white-space:pre-wrap;overflow-wrap:anywhere" id="sData"></pre></div>';
  let chosen: Candidate | undefined,
    style = "",
    worker: Worker | undefined;
  function stop() {
    worker?.terminate();
    ($("sRun") as HTMLButtonElement).disabled = false;
  }
  on("sStop", stop);
  on("sRun", () => {
    chosen = undefined;
    style = val("sStyle");
    const parent = style.startsWith("境界") ? current() : undefined;
    const count = parent?.config.count ?? Number(val("sCount")),
      shape = parent?.shape ?? catalog[+val("sId") - 1],
      ratio = Number(val("sRatio")),
      seed = Number(val("sSeed")),
      n = Number(val("sBatch"));
    if (
      !shape ||
      !Number.isInteger(count) ||
      count < 2 ||
      count > 20 ||
      ratio < 0.25 ||
      ratio > 4 ||
      !Number.isInteger(seed) ||
      !Number.isInteger(n) ||
      n < 1 ||
      n > 100
    )
      throw Error("個数2〜20、比率0.25〜4、件数1〜100");
    const summary: Record<string, number> = {},
      seen = new Set<string>();
    const w = (worker = new Worker(
      new URL("./structureWorker.ts", import.meta.url),
      { type: "module" },
    ));
    ($("sRun") as HTMLButtonElement).disabled = true;
    w.onerror = (e) => {
      say(e.message);
      stop();
    };
    w.onmessage = (e) => {
      const { r, i }: { r: ReturnType<typeof structural>; i: number } = e.data;
      const key = r.status + " " + r.reason;
      summary[key] = (summary[key] ?? 0) + 1;
      if (r.p) seen.add(r.p.hash);
      $("sLog").textContent =
        JSON.stringify(summary) + " 異なる一意解 " + seen.size;
      if (!chosen) {
        chosen = r.analysis;
        $("sView").innerHTML =
          (parent ? "親" + grid(parent.cells) : "") +
          (r.board ? "生成盤面" + grid(r.board.cells) : "");
        $("sData").textContent = JSON.stringify(
          {
            seed: seed + i,
            exact: r.status,
            reason: r.reason,
            symmetry: r.sym,
            metrics: r.board && metrics(r.board.cells),
            parent: parent && {
              score: assess(parent, "NORMAL").score,
              ...features(parent),
            },
            features: r.p && features(r.p),
            logic: chosen?.info.tests,
            grade: chosen?.grade,
            quality: chosen?.score,
          },
          null,
          2,
        );
      }
      if (i === n - 1) stop();
    };
    w.postMessage({
      c: { ...defaults, ...parent?.config, count, shape, ratio, seed },
      parent: parent && expose(parent),
      style,
      n,
    });
  });
  on("sSave", async () => {
    if (!chosen) throw Error("一意解なし");
    say(
      (await insert(asset(chosen.p, style, chosen.p.config.seed)))
        ? "登録"
        : "重複",
    );
  });
  on("sPlay", () => {
    if (chosen) play(chosen);
    else say("一意解なし");
  });
}
