# 1.3.0-F1 — MOVING ANCHOR LAB

| 受入項目 | 判定 |
| --- | --- |
| 動的アンカー基本実装 | **PASS（自動試験範囲）** |
| 固定アンカー回帰 | **PASS** |
| 動的アンカー長時間安全性 | **CONDITIONAL**。3兵科の600秒を確認。連続空中移動・乗り越え・落下や圧迫の反復は長時間の測定対象外 |
| PC実ブラウザ・iPhone Safari実機 | **NOT RUN** |
| F2への移行 | **CONDITIONAL GO（LAB限定）** |

## 実装と計測

TEST LABの「ステージ」にCOURSE15〜22とM04 AREA03の輸送足場を追加。地上3兵科のHYBRID／CLASSIC／PHYSICSで使える。A-BASELINEは固定地形専用。通常キャンペーン、`debug=2`、WINGには動的接続が発生しない。LAB設定・戦績・報酬は通常セーブに書き込まれない。 [操作](../../docs/WIRE_MOVING_ANCHOR_LAB.md) ／ [状態・物理の仕様](../../docs/WIRE_MOVING_ANCHOR_SPEC.md)

アンカーは対象ID・世代とローカル座標で管理する。射出は足場との相対掃引で判定し、追従は足場座標から再計算する。固定地形を含めた最初の衝突を採用する。ワールド速度から足場速度を引いて張力を計算し、余長がある場合の速度上乗せと、解除時の足場速度の再加算を防いだ。乗り越えの経由点も足場内座標で管理する。障害物・無効化・消失で安全解除し、JUMPの上昇補助は任意解除に限る。

| PHYSICS / RANGER（垂直足場） | アンカー速度 X/Y | 解除直前 X/Y | 解除直後 X/Y |
| --- | ---: | ---: | ---: |
| 繰り出しで余長あり | 0 / −40 | 0 / −12.91 | 0 / −12.91 |
| 巻き取りで張りあり | 0 / −40 | 0 / −140 | 0 / −140 |

上表は通常の物理更新を続ける直前、解除処理の前後を比較した値。静止した動的アンカーでは、中立長の固定アンカーと位置・速度が一致した。試験時の足場上の水平運搬4pxは一度だけ適用された。固定側の姿勢安定はRANGER 5.70秒、SCOUT 8.00秒、GUARDIAN 1.47秒でE5基準と一致した。 [テスト詳細](wire-tests.txt) ／ [固定アンカー比較](fixed-regression/class-stability-results.json)

## コースと重点回帰

| コース | 基本マトリクス | 追加確認と範囲 |
| --- | ---: | --- |
| 15 HORIZONTAL | 9/9 | 動く接点、伸縮、途中消失、死亡とリトライ |
| 16 VERTICAL | 9/9 | 上昇追従、両側の乗り越え、乗り越え中の対象消失 |
| 17 ACCELERATION | 9/9 | 加速・減速・停止・反転の速度を取得 |
| 18 TRANSFER | 9/9 | 基本は固定面。別の近接配置で3兵科の動的→動的の空中再接続を確認 |
| 19 CRUSH SAFETY | 9/9 | 基本は接続と有限値。壁への圧迫時の被弾、壁の横断防止、天井・床・別足場での補正拒否、ロープ交差解除を確認 |
| 20 RELEASE VELOCITY | 9/9 | 等速で接点追従。張りとたるみの解除速度は垂直側で測定 |
| 21 ANCHOR LOST | 9/9 | 予定消失、無効化、強制座標変化、同ID再生成を確認 |
| 22 MOVING COMBINED | 9/9 | 600秒の巡回、接続・解除、射撃、武器切替 |

3方式×3兵科の基本マトリクスは **72/72**。各行では実射出と対応する基本条件を検証した。人手攻略は未実施。新規107件にはM04、相対掃引、速度、空中再接続、隔離、戦闘、落下・死亡とリトライの回帰を含む。R-04、H-08、M-18、D-19の射撃・設置と、M04でのSW、PAUSE／RESUMEを確認。 [結果ログ](wire-tests.txt)

M04では本編と同じ座標・軌道を使用。transport-1は44px/s、transport-2は36px/s。全地上兵科でtransport-1への射出、巻き取りと繰り出し、追従、射撃を行った。別開始位置では乗り越え、上面での単一運搬、固定梁と同足場の双方向の掛け直しを確認した。既存落下復帰時にはLABの古いロープを破棄する。transport-2への実射出は未検証。

## 600ゲーム秒の連続試験

COURSE22、HYBRID、各36,000更新。同一状態で入力だけを更新。別アンカーへの接続を計数し、空中での掛け直しと接地経由の移動は区別する。

| 兵科 | 実接続 | 動的→動的 | 動的→固定／固定→動的 | 最大世界速度／相対速度 px/s | 接続中射撃／武器切替 |
| --- | ---: | ---: | ---: | ---: | ---: |
| RANGER | 258 | 183 | 10／10 | 255.9／153.7 | 166／255 |
| SCOUT | 39 | 25 | 4／4 | 410.0／208.3 | 32／39 |
| GUARDIAN | 216 | 138 | 23／23 | 220.0／139.2 | 145／210 |

全兵科で異なる動的アンカー3つと固定梁1つ、停止1,389回、反転1,386回。計測した最大アンカー速度は80px/s。距離拘束誤差の最大は約2.85×10⁻¹⁴px、同時総オブジェクト最大12、数値異常・めり込み・画面外・通常セーブ書込は0。600秒試験は地上からの再射出で巡回し、空中再接続・乗り越え・落下復帰は0回。これらは別の短時間試験で確認した。 [測定JSON](long-duration-results.json)

## 固定アンカーと統合QA

- ワイヤー **300/300 PASS**（既存193＋F1新規107）。全40エリアの固定面接続 **120/120**、全8ミッションの補助付き通し攻略 **80/80**、E1反復 **900/900**。固定アンカーの600秒試験も3兵科が通過。 [回帰結果](fixed-regression/)
- `npm run qa:campaign` は **140 PASS・0 FAIL**、関連Node **846/846 PASS**。全8ボス撃破後の遷移、B-08の形態とエンディング、司令部復帰、再出撃、旧セーブ、報酬・実績、LABとdebug=2の隔離。無敵なし代表試験は8件未クリア。人手の通常攻略は未実施。 [統合QA](../campaign-integration/README.md)

## ブラウザ・残課題

Chrome 158.0.8127.89とEdge 158.0.4370.45をそれぞれ一時プロファイルで起動。プロセス、CDP、ページターゲットへの接続までは成功した。空ページで `6*7` を評価する最小ステップが両ブラウザで約12秒後にタイムアウト。最小HTML、Canvas、ゲームの起動・操作、スクリーンショット、FPSは未確認。iPhone Safari実機も未確認。 [Chrome診断](chrome-browser.json) ／ [Edge診断](edge-browser.json)

既存の無敵なし攻略失敗分析と人手試験はE5から継続。F1の残項目は実機操作、長時間の空中連鎖・復帰、M04の輸送足場2、壁・天井・別足場が複合する圧迫試験。F2はLABで部位ID・世代と破壊／形態変更時の解除から検証する。 [既知課題](../../docs/WIRE_KNOWN_ISSUES.md) ／ [F2事前調査](../../docs/WIRE_BOSS_ANCHOR_DESIGN_PLAN.md)

## 変更ファイル

- 実装・版情報：`index.html`、`js/game.js`、`js/wire.js`、`js/moving-anchor.js`、`js/data.js`、`package.json`
- 観測・テスト：`tests/helpers/runtime.mjs`、`tests/moving-anchor.test.mjs`、`tests/campaign-integration.test.mjs`、`tools/moving-anchor-f1-qa.mjs`、`tools/wire-campaign-e2-qa.mjs`、`tools/wire-campaign-e5-physics.mjs`、`tools/wire-campaign-stability.mjs`、`tools/wire-campaign-e5-browser.mjs`
- 資料：`README.md`、`docs/WIRE_ACTION_SPEC.md`、`docs/WIRE_KNOWN_ISSUES.md`、`docs/WIRE_MOVING_ANCHOR_DESIGN_PLAN.md`、`docs/WIRE_MOVING_ANCHOR_SPEC.md`、`docs/WIRE_MOVING_ANCHOR_LAB.md`、`docs/WIRE_BOSS_ANCHOR_DESIGN_PLAN.md`、`reports/moving-anchor-f1/`、`reports/campaign-integration/`

## 再実行

- `node --test tests/*wire*.test.mjs tests/moving-anchor.test.mjs`
- `node tools/moving-anchor-f1-qa.mjs`
- `node tools/wire-campaign-e5-physics.mjs --output=reports/moving-anchor-f1/fixed-regression`
- `node tools/wire-campaign-stability.mjs --e5 --output=reports/moving-anchor-f1/fixed-regression/e1-stability-regression.json`
- `node tools/wire-campaign-e2-qa.mjs --e5 --output=reports/moving-anchor-f1/fixed-regression`
- `npm run qa:campaign`
- `node tools/wire-campaign-e5-browser.mjs chrome --f1`。Edgeはブラウザ引数を `edge` に変える。
