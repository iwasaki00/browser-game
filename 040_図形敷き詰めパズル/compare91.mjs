import fs from "node:fs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const root = "results/v091/";
const read = (d) => JSON.parse(fs.readFileSync(root + d + "/metrics.json"));
const old = read("before"),
  now = read("after");
const names = {
  home: "ホーム",
  play: "プレイ",
  mode0: "A ドラッグ",
  mode1: "B タップ",
  mode2: "C 図形配置",
  mode3: "D 境界線",
  theme0: "ステンドグラス",
  theme1: "木工",
  theme2: "パステル",
  theme3: "ネオン",
  hint: "推理ヒント",
  clear: "クリア",
  rating: "任意評価",
  list: "問題一覧",
  infinite: "無限",
  favorites: "お気に入り",
  journey: "JOURNEY",
  recommend: "おすすめ",
  challenge: "チャレンジ",
  dashboard: "達成記録・ダッシュボード",
  daily: "日替わり",
  records: "プレイ記録",
  school: "レッスン選択",
  lesson: "教材1",
  gallery: "ギャラリー",
  sheet: "コレクションボード",
  sheetOptions: "ボードの配置と表示",
  collectionLink: "図形図鑑",
  forge: "指定生成",
  settings: "設定",
  settings0: "設定・操作",
  settings1: "設定・表示",
  settings2: "設定・サウンド",
  settings3: "設定・データ管理",
};
const out = root + "compare/";
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
try {
  const page = await b.newPage({ viewport: { width: 816, height: 500 } });
  for (const key of Object.keys(names)) {
    const img = (d) =>
      "data:image/png;base64," +
      fs
        .readFileSync(
          root +
            d +
            "/" +
            (d === "before" && key === "sheetOptions" ? "sheet" : key) +
            ".png",
        )
        .toString("base64");
    await page.setContent(
      "<style>body{display:flex;gap:12px;margin:12px;background:#233446;color:white;font:16px system-ui}img{width:390px;display:block;margin-top:12px}</style>" +
        ["before", "after"]
          .map(
            (d, i) =>
              "<div>0.9." +
              i +
              "　" +
              names[key] +
              '<img src="' +
              img(d) +
              '"></div>',
          )
          .join(""),
    );
    await page.screenshot({ path: out + key + ".png", fullPage: true });
  }
} finally {
  await b.close();
}
const table = [
  "# 1画面レイアウト測定 v0.9.1",
  "",
  "ChromiumとWebKitで幅×高さを切り替え、実際の文書の幅と高さからビューポートを引いた。単位はCSS px。丸め許容は1px。390×650はアドレスバー展開を想定した短い表示域。設定の旧版は分割前の同じ画面で、任意評価は旧クリア画面に常設。比較画像はChromiumの文書全体。モーダル表示中は操作対象のダイアログ内を測定。閉じた詳細の内部は除外。旧測定の一部には折り畳み内の要素を含む。",
  "",
  "[変更前の測定値](../results/v091/before/metrics.json) ・ [変更後の測定値](../results/v091/after/metrics.json)",
  "",
  "## 全寸法の結果",
  "",
  "|エンジン|寸法|画面数|最大縦超過 前→後|最大横超過 後|最小操作域 後|画面外ボタン 後|",
  "|---|---|---:|---:|---:|---:|---:|",
];
const max = (a, k) => Math.max(...a.map((r) => r[k]));
for (const eng of ["chromium", "webkit"]) {
  const match = (r) => r.engine === eng;
  for (const id of new Set(now.filter(match).map((r) => r.w + "×" + r.h))) {
    const filter = (r) => match(r) && r.w + "×" + r.h === id;
    const a = old.filter(filter),
      c = now.filter(filter);
    assert.equal(c.length, Object.keys(names).length);
    table.push(
      "|" +
        [
          eng,
          id,
          c.length,
          max(a, "y") + " → " + max(c, "y"),
          max(c, "x"),
          Math.min(...c.map((r) => r.min)),
          c.flatMap((r) => r.off).length,
        ].join("|") +
        "|",
    );
  }
}
for (const eng of ["chromium", "webkit"]) {
  table.push(
    "",
    "## " + eng + " 390×844",
    "",
    "|画面・画像|縦超過 前→後|盤面 前→後|最小操作域 前→後|上端 前→後|通信欄 前→後|",
    "|---|---:|---:|---:|---:|---:|",
  );
  for (const [key, title] of Object.entries(names)) {
    const match = (r) =>
      r.engine === eng && r.w === 390 && r.h === 844 && r.name === key;
    const a = old.find(match),
      r = now.find(match);
    const pair = (f) => (a ? f(a) : "—") + " → " + f(r);
    table.push(
      "|" +
        [
          eng === "chromium"
            ? "[" + title + "](../results/v091/compare/" + key + ".png)"
            : title,
          pair((x) => x.y),
          pair((x) => (x.board[0] ? x.board.join("×") : "—")),
          pair((x) => x.min),
          pair((x) => x.head),
          pair((x) => x.foot),
        ].join("|") +
        "|",
    );
  }
}
table.push(
  "",
  "## 内部スクロールと検査の限界",
  "",
  "上端はheaderまたはmast、通信欄はavailabilityを測った。最小操作域は表示中のボタン、リンク、選択欄、開閉見出しの短辺。マスやチェックボックスは対象外。重なりは操作領域同士の交差、欠落は操作要素のスクロール寸法で検出。文字の全組み合わせや主観的な読みやすさは実機受入に残す。",
  "",
  "測定上の内部超過は以下の通り。拡大した盤面、長い解説や履歴、文字拡大と極小画面では必要な移動を許可する。",
);
const internal = now.filter((r) => r.internal.length);
table.push(
  ...(internal.length
    ? internal.map(
        (r) =>
          "- " +
          [r.engine, r.w + "×" + r.h, names[r.name], r.internal.join(",")].join(
            " ",
          ),
      )
    : ["- 標準状態での内部超過なし。"]),
);
fs.writeFileSync("docs/ONE_SCREEN_LAYOUT_REPORT.md", table.join("\n") + "\n");
const issues = now.filter(
  (r) =>
    r.x > 1 ||
    r.y > 1 ||
    r.min < 43.9 ||
    r.off.length ||
    r.overlap.length ||
    r.clip.length,
);
console.log(
  "rows",
  old.length,
  now.length,
  "internal",
  internal.length,
  "issues",
  issues.length,
  issues.slice(0, 3),
);
assert.equal(issues.length, 0);
