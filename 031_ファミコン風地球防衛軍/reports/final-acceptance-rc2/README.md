# 1.3.0-RC2 — FINAL ACCEPTANCE

**RC2 ACCEPTANCE READY。** ローカルの自動検証とPC Chrome試験を完了し、iPhoneの受入を開始できる。正式版の判定は実機と人手の通常難易度試験の記録待ち。

開始時点の実行版とpackageは1.3.0-RC1-A。リポジトリのHEADは `c53c78f`。当ゲームを変更した最後のコミットは `7911a30` で、ワークツリーにはF3B〜RC1-Aの既存作業があった。RC1-B資料・実行版、RC2の指定記録は未作成。今回RC1-Bの仕上げを収録した1.3.0-RC2へ更新し、既存WIRE FINAL CHECKで実機試験を進められるようにした。

| 工程 | 作業前 | 作業後 |
|---|---|---|
| RC1-A | 実装・検証記録あり | 旧記録とF3Dの受入用ZIPを保全 |
| RC1-B | 固有の実装と成果物を確認できず | 操作、視認性、原因記録、実践ガイドをRC2へ収録 |
| RC2 | 受入計画のみ | 版識別とローカル実機試験の準備。検証結果は下記 |
| iPhone実機受入 | NOT RUN | NOT RUN |
| 巨大ボス本編有効化 | 通常／debug=2とも無効 | 無効。隔離診断は既存の許可対象を使用 |
| 正式版1.3.0 | 保留 | 保留 |

## 実装と変更ファイル

- `js/wire.js`、`js/camera.js`、`js/readability.js`、`js/game.js` に操作・表示・記録の変更。
- `index.html`、`selftest.html`、`js/data.js`、`js/browser-selftest.js`、`js/wire-final-check.js`、`package.json` に版番号と診断UIの更新。
- `tools/campaign-integration.mjs`、`tools/wire-campaign-e5-browser.mjs`、`tools/browser-selftest-local.mjs`、`tools/f3d-boss-combat.mjs` に原因集計と出力の分離。`tests/rc2-polish.test.mjs` に新しい回帰5件。`tests/campaign-integration.test.mjs` に現行版の確認。
- `tests/coastal.test.mjs`、`tests/data.test.mjs`、`tests/runtime.test.mjs`、`tests/mission-lab.test.mjs`、`tests/destruction.test.mjs`、`tests/unification.test.mjs` に、全編実装後の既存仕様と照合できる回帰期待値を入れた。保存の進行項目、LABと司令部のタブ範囲、接続可能な作戦、画面揺れ時の照準、HUD論理座標を検証する。
- ルートREADMEと、[RC1-B仕様](../../docs/WIRE_GAMEPLAY_POLISH.md)、[RC2受入計画](../../docs/RC2_ACCEPTANCE_PLAN.md)、[実機確認ガイド](../../docs/RC2_ACCEPTANCE_USER_GUIDE.md)、[正式版判定](../../docs/RELEASE_READINESS_v1.3.0.md)、[RC1-B報告](../wire-action-rc1-b/README.md)を追加・更新。

## PCブラウザと60秒計測

ローカル診断のHTML、ゲームHTML、ゲームと診断モジュールの4件でHTTP 200とRC2版番号を確認。制限付き実行では、Chromeと同梱ChromiumがDevToolsの描画プローブで切断し、ネイティブ出力でもゲームDOM取得前にGPU子プロセスが異常終了した。自動審査を通過したローカル限定の一時プロファイルで再試験し、Chrome 159でゲーム画面を起動できた。RC1-Aで起きた後半のタイムアウトの直接原因は未特定。

ChromeのQUICKは13 PASS、FULLは18 PASS。WIRE FINAL CHECKの起動・再試行・JSON保存・保存隔離、844×390と390×844のタッチ、1100×800のマウス入力を確認した。ハーネスが検出したゲーム例外は0。iPhone Safariの記録は別途取得する。[FULL結果](chrome-selftest-full.json) · [受入メニュー](wire-final-check-menu.png) · [入力ログ](chrome-input-844x390-dpr2.json)

計測UIの終了状態を機械判読できるようにし、既存ハーネスで60秒単独と30秒の代替試行を選択できるようにした。Nodeで3／30／60秒のウォームアップ・中断除外・長い前景フレーム保持を確認した。RC1-Aの30秒基準は59.97〜60.00 FPS。

Chrome前景でLAB200・LEVEL3を60秒計測した。320×180、開始200体 → 終了80体、有効3,599フレーム、除外0。平均60.00 FPS、P95 16.70ms、P99と最大16.80ms。更新0.592ms、描画0.792ms。粒子最大6・音声最大5。[RC2前景60秒の生データ](performance-60sec.json)

代替測定としてNodeで50／100／200体を周期的に爆破し、各LEVELと2武器で600更新ずつ測った。LEVEL3・200体の更新と描画呼び出しの平均は3.149〜3.182ms、P95は7.076〜7.110ms。Canvasは模擬で、他のQAが実行中の参考値。[Node CPUデータ](node-impact-benchmark.json)

[Chromeプローブ](browser-probe-chrome.json) · [Chrome DevTools](chrome-websocket-browser.json) · [Chromium DevTools](shell-websocket-browser.json) · [前景計測起動ログ](shell-foreground-browser.json) · [RC1-Aの比較値](../wire-action-rc1-a/performance-30sec.json)

## 自動回帰

- キャンペーンQAは140 PASS・0 FAIL、関連エンジン847 PASS。無敵補助付きの全8作戦、4兵科の到達、20武器、旧セーブ、報酬、M08の全3形態とエンディングを確認した。NORMAL_SIMの8件は未クリア、人手8件は未実施。[キャンペーン記録](campaign/README.md) · [通常難易度の被弾分析](../wire-action-rc1-b/README.md)
- 固定地形120／120、独立反復900／900、補助付き全編80／80、ボス接続54／54。[固定地形](wire/qa-matrix.json) · [反復](wire/e1-stability-regression.json) · [全編](wire/runs.json) · [ボス接続](boss-combat/boss-damage-matrix.json)
- 最初のキャンペーンQAでB04撃破時の任意音声例外が保存を止める経路を検出し、効果音のエラーを局所化した。音声故障時のクリア確定・リザルト試験を再実行した。
- 全Node試験は1,666／1,666。接続中の撃破から再出撃7／7、演出とゲーム結果の一致5シナリオ、入力、圧迫、保存、B04とB08の回帰を含む。初回は13件が旧仕様の期待値で失敗した。旧版番号、未実装作戦、旧タブ数、旧チェックポイント数、旧シェイク補正、HUDの旧書体サイズ、戦績が存在しない保存を前提にしていた。現行仕様での検証に更新した。[全Nodeログ](node-tests.txt)
- ローカル静的監査は265ランタイムファイル・356参照、重大所見0、Arcade031リンクPASS。[監査結果](release-audit.json)

## 実機受入と公開判定

実行範囲に未解決のCRITICAL／HIGHは0。実機の操作感・同時入力・音声・画角・前景性能と人手の通常難易度は未確認。通常キャンペーンと `debug=2` の巨大ボス直接接続は無効。F3Dの受入ZIPはSHA-256照合済み。C5公開候補に差分なし。公開、commit、push、デプロイは未実施。

[実機確認ガイド](../../docs/RC2_ACCEPTANCE_USER_GUIDE.md) · [F3D受入用ZIP](../wire-action-rc1-a/f3d-acceptance-runtime.zip)
