# 1.3.0-F2 — BOSS ANCHOR LAB

| 受入項目 | 判定 |
|---|---|
| A 巨大ボスアンカー基本実装 | **PASS**（対応対象の自動試験） |
| B 部位追従・回転 | **PASS**（実ボスの並進、試験装甲の最大±180°/秒） |
| C 接続中の戦闘 | **CONDITIONAL**。攻撃・被弾・伸縮回避を確認。全実ボスの無敵なし回り込みは未確認 |
| D 破壊・形態切替・撃破 | **PASS**（COURSE28〜30、実B-08） |
| E 長時間安全性 | **CONDITIONAL**。空中連鎖の数値目標を達成。複合圧迫・部位消失・落下を含む連続反復は未実施 |
| F 固定・移動アンカー回帰 | **PASS** |
| G PC実ブラウザ受入 | **NOT RUN** |
| H iPhone実機受入 | **NOT RUN** |
| I F3への移行 | **CONDITIONAL GO**（設計・追加LAB検証のみ） |

## 実装と対応ボス

`debug=1` → TEST LAB → ステージ → BOSS ANCHOR LAB。COURSE23〜31とB-01／B-02／B-03／B-08を選択できる。実ボスの小さな外装面だけをワイヤー判定に加え、ボスの攻撃・接触・弱点や着地の判定から分離した。近景PNGでは候補矩形内の各論理画素が全フレームで不透明だった。B-04〜B-07は、既存の必須装置・コア・脈動を保護するため接続面を設定していない。地上3兵科、対応4ボスの12/12組で実射出。B-08の形態2・3を含め **18/18**。 [全8ボスの調査・対象表](../../docs/WIRE_BOSS_ANCHOR_MATRIX.md)

平行移動と回転の座標変換はボス個体UID、部位ID、世代、局所接続点から毎回計算する。実体の固定面・移動足場・ボス部位を同じ射出経路で比較し、最初の面で止める。速度とロープ拘束はF1の共通処理を使う。COURSE26の48×12px装甲は0・正負30／90／180°/秒で実射出し、回転中の接点速度と解除前後の世界速度を照合した。実ボスの姿勢は既存のAI更新順を維持するため、物理が直近の確定姿勢を使い、描画端点が戦闘後の最新姿勢を読む。 [技術仕様](../../docs/WIRE_BOSS_ANCHOR_SPEC.md)

## コース・戦闘・状態終了

3兵科×3方式×COURSE23〜31の基本マトリクスは **81/81**。左斜め・右斜め・真上の実射出、コアと手前の壁での遮断、静止した部位と固定面の中立PHYSICS比較、0〜180px/sの移動と回転方向の比較、爆発・誘導・マイン・設置武器、再射出、死亡・落下・リトライを関連試験で確認。

COURSE28はA-01の実弾で接続部位を破壊し、同IDの新世代への再射出を確認した。COURSE29は維持・回転・消失・同ID置換・不連続移動を個別に確認。COURSE30は2個のマインを実際に設置・起爆し、ボス撃破と参照解除を確認した。B-08は形態1→2と2→3を実弾で発生させ、最終形態も実弾で撃破した。形態試験は残HP1の局所試験で、第1形態のノードは既存ダメージ処理から解除した。全編の通常クリアは別検証。ロープと壁の交差は独立40回で安全解除し、数値異常と壁の向こう側への移動は0件。

COURSE27では無敵をOFFにし、同じ初期位置・既存弾を使った。射撃は継続し、巻き取りと繰り出しは接続を維持した。

| 操作 | 残HP | 検出した被弾 |
|---|---:|---|
| 中立 | 85 | 弾1回 |
| 巻き取り | 100 | 0 |
| 繰り出し | 100 | 0 |
| 右方向へ解除 | 75 | 敵弾0、本体接触25ダメージ |

[自動試験ログと実測速度](wire-tests.txt)

## 600ゲーム秒×3兵科

COURSE31をHYBRIDで36,000更新ずつ実行。ボスと試験装甲の耐久を上げ、LAB無敵を使用した。開始後は同じゲーム状態を維持し、毎回の射出・移動・解除は既存入力と更新を使用した。空中巡回では兵科別に振り子入力の時間を調整した。

| 兵科 | 実接続 | ボス部位→部位 | うち空中 | 最大連続空中 | 射撃／武器切替 |
|---|---:|---:|---:|---:|---:|
| RANGER | 250 | 37 | 22 | 2 | 205／246 |
| SCOUT | 415 | 72 | 31 | 2 | 268／383 |
| GUARDIAN | 181 | 33 | 11 | 1 | 115／179 |

いずれも異なるボス部位3つ以上。固定・移動足場・ボス部位間の全9方向は、地上巡回と空中巡回の記録全体で確認した。最大速度はプレイヤー451.8px/s、アンカー80.0px/s、相対434.7px/s。最大誤差2.85×10⁻¹⁴px、同時オブジェクト22。数値異常、めり込み、画面外、例外、通常セーブ書き込みは0。交差等による強制解除は計48回で、うち1件はSCOUTの拘束不成立。長時間巡回の部位破壊と落下復帰は0回で、対応の確認は局所試験で行った。 [空中巡回](long-duration-air-results.json) ／ [地上巡回](long-duration-results.json)

## F1残課題と回帰

- **SCOUTの25回の再現**。COURSE22の旧QA入力では射出39/39成功後に落下区画の底、X412／Y188で左入力が続き、最長32,101更新で新規接続がなかった。試験ループは通常のフレーム側にある落下リトライを呼ばない。QA入力だけを変更し、穴手前で接地を待つ前に減速すると動的間移動は **25→228回**、最長間隔は **32,101→157更新**。既存兵科性能で再現できた。 [SCOUT分析](scout-analysis.json)
- **M04輸送足場2**。3兵科で既存M04上のX3515・Y116、足場上端120、初期距離7pxから右斜め上の実射出を確認。実速度36px/s、接続点追従・繰り出し・解除を確認した。輸送足場1／固定梁までの連続経路は未確認。
- **固定・移動回帰**。ワイヤー **427/427 PASS**（既存300＋新規127）。固定面120/120、全8ミッション補助付き80/80、E1反復900/900、固定・移動600秒。GUARDIAN静止判定1.47秒、B-08既存の形態切替22件を維持。 [固定回帰](fixed-regression/) ／ [関連ログ](wire-tests.txt)
- **統合QA**。`npm run qa:campaign` は **140 PASS・0 FAIL**、関連Node **846/846 PASS**。既存のC4／C5配列回帰、8ボス遷移、B-08エンディング6場面と再出撃、旧セーブ、通常・LAB・debug=2隔離を確認。通常難易度の無敵なし代表8件は未クリア。 [統合QA](../campaign-integration/README.md)

## ブラウザと残課題

一時プロファイルでChrome、Edge、キャッシュ済みChromium Headless Shellを順次起動。3者ともCDPでページへ接続できたが、最小JavaScript評価が約12秒でタイムアウト。ChromeのWebSocket経路も接続後の同じ段階で切断。PlaywrightのNodeパッケージはこのプロジェクトから解決できなかった。最小HTML以降、ゲーム画面・入力・スクリーンショット・実FPSはNOT RUN。iPhone実機・人手操作感も未実施。 [Chrome](chrome-browser.json) ／ [Edge](edge-browser.json) ／ [Chromium](shell-browser.json) ／ [Chrome WebSocket](chrome-websocket-browser.json)

実ボスの全攻撃での無敵なし回り込み、M04輸送足場2を含む連続経路、複数地形での圧迫と部位消失・落下の長時間反復を引き継ぐ。F3はブラウザ受入前まで設計とLAB検証に限定する。 [残課題](../../docs/WIRE_KNOWN_ISSUES.md) ／ [F3方針](../../docs/WIRE_DYNAMIC_CAMPAIGN_INTEGRATION_PLAN.md)

## 変更と再実行

- 実装・版情報は `index.html`、`js/game.js`、`js/wire.js`、`js/moving-anchor.js`、`js/boss-anchor.js`、`js/data.js`、`package.json`。既存ミッション定義、アート、武器・兵科設定とArcade031の差分はなし。
- 検証は `tests/boss-anchor.test.mjs`、`tests/helpers/runtime.mjs`、`tests/campaign-integration.test.mjs`、`tools/boss-anchor-f2-qa.mjs`、`tools/moving-anchor-f1-qa.mjs`、`tools/wire-campaign-e5-browser.mjs`、F2・統合QAの報告。
- 操作と仕様は `README.md`、`docs/WIRE_ACTION_SPEC.md`、`docs/WIRE_KNOWN_ISSUES.md`、`docs/WIRE_BOSS_ANCHOR_DESIGN_PLAN.md`、`docs/WIRE_BOSS_ANCHOR_SPEC.md`、`docs/WIRE_BOSS_ANCHOR_LAB.md`、`docs/WIRE_BOSS_ANCHOR_MATRIX.md`、`docs/WIRE_DYNAMIC_CAMPAIGN_INTEGRATION_PLAN.md`。
- `node --test tests/*wire*.test.mjs tests/moving-anchor.test.mjs tests/boss-anchor.test.mjs`
- `node tools/boss-anchor-f2-qa.mjs --air`、`node tools/moving-anchor-f1-qa.mjs --scout-analysis`、`npm run qa:campaign`
- `node tools/wire-campaign-e5-browser.mjs chrome --f2`、`--websocket` で別経路。引数を `edge` または `shell` に変えると対応環境を診断する。
