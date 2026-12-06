# 1.3.0-F3A2-I1 検証結果

## 原因の切り分け

F3A2では、表示されている8方向パッド本体が親の `pointer-events: none` を継承し、ヒット可能な子ボタンも非表示だった。修正版のChrome自己診断で旧CSSと同じヒット条件を再現すると、パッド中央で `elementFromPoint` がパッドを返さない。指定を戻すと中央と8方向すべてでパッド本体がヒットした。iPhone実機で同じイベント経路を採取した結果は未入手。

別の再現テストでは、キャプチャ要求が例外になると旧処理は方向をセットする前に終了していた。修正版では同じIDの座標と解除を追跡する。キャプチャ失敗がiPhone実機で起きたかは未確認。タッチの座標変換を画面ピクセル系に揃え、キー・パッド・戦闘ボタンの所有を分離した。変更箇所と確認手順は[修正仕様](../../docs/IOS_INPUT_HOTFIX.md)。

## PC実ブラウザと自動入力

| ケース | 結果 |
|---|---|
| Chrome クイック・詳細 | DOM・Canvas、8方向・中立、解除、固定・移動・ボスへの接続を確認 |
| 実マウス経路（CDP、1100×800、DPR 1） | パッドヒット・移動・解除 |
| Chromeタッチエミュレーション（844×390、DPR 2） | M05 RANGERの移動とFIREの二本指入力・解除 |
| Chromeタッチエミュレーション（390×844、DPR 3） | M05 RANGERの移動とFIREの二本指入力・解除 |
| iPhone Safari実機 | 未確認。修正版の上下左右、斜め、戦闘ボタンと複数指の受入待ち |

寸法は外側のブラウザビューポート。診断用iframeの実寸は各JSONの `touchInput.geometry` に記録した。PC Chromeではブラウザが生成した入力をCDPから送り、ヒットテストを通して動作を確認した。端末を人手で操作した試験は別枠。Nodeの模擬DOMではRANGER／SCOUT／GUARDIANで8方向＋中立とFIREの個別解除、WINGで左右・FLY・HOLD・FIRE、領域外から再進入、回転、キャプチャ失敗、キーボードとの併用を確認。

自己診断の未処理例外0、ストレージはMEMORY。タッチイベントとポインターイベントを記録し、方向へ変換する経路はPointer Eventsに限定した。診断は最大160件のイベントを保持する。[詳細診断](chrome-selftest-full.json) · [横画面](chrome-input-844x390-dpr2.json) · [縦画面](chrome-input-390x844-dpr3.json) · [診断画面](touch-monitor.png) · [JSON検証](browser-report.md)

## 既存機能の回帰

- ワイヤー・入力専用試験は前版502件に新規6件を加えた508件。キャンペーン統合QAは140 PASS・0 FAIL、既存関連Node846/846。NORMAL_SIMは既存の8件未クリア。
- 固定地形120/120、独立反復900/900、補助付き全編80/80。M04は地上3兵科の足場2基利用・ボス撃破・リザルト・再出撃を再確認。SCOUTは25→228回、GUARDIAN固定時静止は1.47秒。B-04／05／07の攻略条件とB-08形態遷移、通常・LAB・debug=2の保存分離を既存・専用試験で確認。[専用ログ](wire-tests.txt) · [キャンペーン](campaign/README.md) · [固定地形と全編](fixed-regression/runs.json) · [M04再検証](m04-platform-transfer-results.json)

F3B・F3Cの通常キャンペーン有効化はiPhone実機受入まで保留。従来の実地形での残課題も保持する。PC入力の受入結果をiPhoneの受入結果には適用しない。

## 変更ファイル

- 入力・診断・表示 — `js/game.js`、`js/touch-input-monitor.js`、`js/browser-selftest.js`、`styles.css`、`index.html`、`selftest.html`
- 版情報とキャッシュ識別 — `js/data.js`、`js/wire.js`、`js/boss-anchor.js`、`package.json`
- テスト — `tests/ios-input-hotfix.test.mjs`、`tests/helpers/runtime.mjs`、`tests/campaign-integration.test.mjs`、`tools/wire-campaign-e5-browser.mjs`、`tools/browser-selftest-local.mjs`、`tools/dynamic-final-qa.mjs`、`tools/moving-anchor-f1-qa.mjs`
- 手順・判定 — `README.md`、`docs/IOS_INPUT_HOTFIX.md`、`docs/BROWSER_SELF_DIAGNOSTICS_USER_GUIDE.md`、`docs/WIRE_KNOWN_ISSUES.md`、`docs/WIRE_DYNAMIC_CAMPAIGN_INTEGRATION_PLAN.md`、このフォルダーの診断・試験記録
