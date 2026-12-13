# 1.3.0-RC1-A — EFFECT ENGINE & GAME FEEL

**演出実装と自動回帰の判定はPASS。公開および本編ボス接続の判定はCONDITIONAL。** RC1-AとF3DのiPhone Safari受入、人手の通常難易度評価が残る。通常キャンペーンと `debug=2` は固定梁とM04の輸送足場2基に対応し、巨大ボスへの直接接続は無効。LABと隔離診断の許可対象は既存どおり。

## 実装と証拠

| 項目 | 結果 |
|---|---|
| 乱数分離と演出の独立性 | 旧式の揺れで乱数列の変化を再現。修正後、通常地上戦・固定梁・輸送足場・B-04撃破と報酬・B-08形態移行の5ケースでゲーム状態と乱数列が一致 |
| LEVEL1〜3 | 既存のSTANDARD／POWERFUL／EXTREMEを使用。結合点の発光、軌跡、リング、1／3／5粒の火花を段階化 |
| 射出、接続、解除、失敗、乗り越え | 実状態の変化に同期。固定梁・移動足場・ボス外装を色と音で識別。後退、通常・強制解除は既存診断で理由を確認できる |
| 巻き取り・繰り出し | 実際にロープ長が変わると反対方向へ点が流れ、開始時に短く鳴る。範囲端、停止、PAUSE、画面切替で伸縮音を終了 |
| 音声 | 既存Web Audioで生成。模擬音声で一度だけの発火、上限、停止を確認。Chromeで再生ボイスを観測。音の聞こえ方は未評価 |
| 高速と兵科 | 実速度による残像と速度線。SCOUTは軽い音と早めの高速演出、GUARDIANは低い音と高めの速度閾値、WINGは既存飛行 |
| ボス破壊 | 既存の部位破壊と崩壊へ局所火花・リング・LEVEL3の煙を追加。既存の崩壊タイマーとクリア確定処理を使用 |
| 面の表示とカメラ | 接続属性に従って小さな目印を表示。画面揺れを背景に限定し、照準、接続点、警告、敵弾、弱点、HUDは同じ座標を使用 |
| 予算 | 粒子96／LAB多数時48、全エフェクト80、既存の爆発8／4、音声8ボイス／毎秒24開始。視界外のワイヤー粒子を抑え、混雑時のスプライト残像を省略 |
| iPhone Safari・本編ボス接続 | 実機NOT RUN。本編有効化NOT RUN。F3Dの判定手順を継続 |

[画面・LEVEL詳細](../../docs/WIRE_ACTION_EFFECTS.md) · [音声仕様](../../docs/WIRE_SOUND_DESIGN.md) · [乱数の呼び出し一覧](../../docs/GAME_FX_RANDOM_SEPARATION.md)

## F3D実機受入を再開する

[F3DランタイムZIP](f3d-acceptance-runtime.zip)を別のフォルダーに展開し、展開先で `npm run selftest` を実行する。同一LANで受入を行う場合は `npm run selftest -- --lan=192.168.x.x` のIPをPCのプライベートIPv4に置き換える。WIRE FINAL CHECKの見出しが **1.3.0-F3D-ACCEPTANCE** であることを確認する。JSON検証も展開先で `npm run selftest:validate -- <result.json>` を使う。同梱ランチャーのHTTP 200と旧版の識別子を確認し、同梱の検証器で旧Chrome FULL JSONの18 PASS・2 NOT RUNを検証済み。

SHA-256 `ACD3CFA68DA9459BED8814F8097D3F5DA211419C673923ADA36860E398C6307F`。RC1-Aの診断結果はこのフォルダーへ保存する。[F3D受入記録](../wire-campaign-f3d/README.md) · [有効化手順](../../docs/WIRE_CAMPAIGN_ACTIVATION.md)

## PC Chromeの比較画像と診断

[B-04 LEVEL1](wire-b04-level-1.png) · [LEVEL2](wire-b04-level-2.png) · [LEVEL3](wire-b04-level-3.png) · [B-08](wire-final-check-b08.png) · [M04輸送足場](wire-final-check-transport.png) · [横844×390](wire-final-check-844x390.png) · [縦390×844](wire-final-check-390x844.png)

画像は隔離診断の実際のCanvas。B-04は同じ外装への接続を比較した。SCOUTの高速移動、GUARDIANのぶら下がり射撃、ボス崩壊の専用画像は未取得。

[QUICK](chrome-selftest-quick.json) は13 PASS、[FULL](chrome-selftest-full.json) は18 PASS。FULLは起動、CanvasとRAF、固定・移動接続、ボス形態変化と撃破、リトライ、保存隔離を確認した。[WIRE FINAL CHECKの12試行](final-check-menu-results.json)および2画面サイズのChromeタッチエミュレーションに未処理ゲーム例外はなかった。初回の連続ハーネスは30秒測定を保存した後、60秒測定の段階でタイムアウトした。再試行はDevToolsの描画プローブで停止したため、60秒は有効な計測なし。画像と30秒値は視界外粒子のクリッピング条件を詰める前の同版試行。iPhone Safariのハードウェア・音声・操作性は未確認。[連続試験ログ](chrome-websocket-browser.json) · [60秒再試行ログ](chrome-foreground-browser.json)

## 前景性能

Chrome Headless 158、Windows、60Hz相当、ゲームCanvas 320×180。30秒各行は有効1,798〜1,800フレーム、除外0。LAB200は計測開始時の体数。クリア・撃破によるゲーム内の敵数変化を含む。TRANSPORTとFINALは接続を成立させて計測を開始した。

| 30秒条件 | 平均FPS L1／L2／L3 | 描画CPU平均ms L1／L2／L3 | F3D描画CPU平均ms |
|---|---|---|---:|
| M04輸送足場 | 59.97／60.00／60.00 | 1.043／1.079／1.032 | 1.046 |
| B-08 | 60.00／60.00／60.00 | 1.187／1.172／0.992 | 1.262 |
| LAB200・射撃あり | 60.00／60.00／60.00 | 1.139／1.199／1.190 | 0.988 |

P95は16.70〜16.80ms。観測の最大粒子は5、最大同時音声は5。LAB200はF3Dより描画CPU平均が0.15〜0.21ms高く、LEVEL3の更新CPU平均は1.061msだった。時刻の異なる独立セッションによる参考比較。揃ったフレーム列でのゲーム結果比較は固定ステップ試験を参照する。固定梁単独の30秒比較は未実施。

[RC1-Aの有効サンプル詳細](performance-30sec.json)にはP99、最大、長いフレーム数、処理時間、敵・弾・FX、粒子、ボイス、開始／終了条件を収録。[F3Dの前景30秒基準](../wire-campaign-f3d/foreground/performance-30sec.json)

## 自動回帰

- ワイヤー関連Node 673／673。F3Bの圧迫、F3Cの外装、I1入力、保存の隔離を含む。接続中に実射撃で撃破し、その後に出撃する7／7も確認。[ワイヤー関連ログ](wire-tests.txt) · [演出専用8件](presentation-tests.txt) · [乱数監査](rng-audit.json) · [有効化状態](campaign-activation-status.json)
- キャンペーン統合QAは140 PASS、0 FAIL。関連エンジン847件。NORMAL_SIM 8件は未クリア、人手8件は未実施。全8ミッション補助付きクリア、M08終幕6場面、再視聴・再出撃、保存互換と隔離を確認。[統合QA](campaign/README.md)
- 固定地形120／120、独立反復900／900、補助付き全編80／80。[固定地形](fixed-regression/qa-matrix.json) · [反復](fixed-regression/e1-stability-regression.json) · [全編](fixed-regression/runs.json)
- 巨大ボス接続54／54、比較135、隔離B-08通しで3形態と終幕を確認。[接続](boss-combat/boss-damage-matrix.json) · [攻撃と回避](boss-combat/boss-attack-evasion-results.json) · [B-08](boss-combat/b08-continuous-results.json)
- 600ゲーム秒の安全試験。固定地形、COURSE31、COURSE36、移動足場を再確認。COURSE31の全兵科とCOURSE36のRANGER・GUARDIANは一部の負荷目標未達。観測した安全性と達成回数を別に記録。[COURSE31](course31/long-duration-results.json) · [COURSE36](course36/long-duration-results.json) · [移動足場](moving-600sec/long-duration-results.json)

## 変更箇所と次の受入

- 実行コードは `js/wire-presentation.js`、`js/wire.js`、`js/game.js`、`js/impact.js`、`js/combat-audio.js`。版識別は `js/data.js`、`js/boss-anchor.js`、`js/browser-diagnostics-report.js`、`package.json`、`index.html`。診断は `selftest.html`、`js/browser-selftest.js`、`js/wire-final-check.js`、`js/wire-final-scenarios.js`、`js/wire-final-telemetry.js`。
- 試験は `tests/rc1-a-presentation.test.mjs`、`tests/helpers/runtime.mjs`、`tests/campaign-integration.test.mjs`。出力先の分離は `tools/browser-selftest-local.mjs`、`tools/wire-campaign-e5-browser.mjs`、`tools/boss-anchor-f2-qa.mjs`、`tools/moving-anchor-f1-qa.mjs`、`tools/f3d-boss-combat.mjs`。補足はルートREADMEと指定のワイヤー関連ドキュメント。
- 次回はF3Dの別ビルドで実機受入を行い、RC1-AではLEVELごとの体感・音量、前景負荷、複数指操作と端末中断後の復帰を確認する。通常難易度の人手攻略と、空中乗り継ぎの負荷目標の確認も残る。
