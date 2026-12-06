# ブラウザ自己診断

開発用の `selftest.html` が同一オリジンのゲームをiframeで開く。ゲームは `debug=1&selftest=1` の厳密な条件で起動時に一時メモリ保存を選ぶ。通常の保存・LAB設定・受入記録・リザルト退避はこの領域に隔離され、リロードで破棄される。公開モードの既存起動制御では自己診断の有効化条件を満たさない。

| モード | 内容 |
|---|---|
| QUICK | JavaScript、DOM、ゲーム初期化、Canvasの画素描画、継続フレーム、隔離状態。RANGERで固定・移動・代表ボスへの射出・接続、リトライ、終了 |
| FULL | QUICKの確認を地上3兵科で実施し、部位破壊、世代交代、ボス消失も確認 |
| MANUAL | 実際に操作する入力の所有ポインター、キャプチャ、解除、押下状態を記録 |
| PERFORMANCE | 通常移動・固定・移動・ボス・敵200体のフレーム間隔と更新・描画時間 |

ページ内で判定・タイムアウト・停止を処理し、例外と未処理の拒否を記録する。中断を性能の正常サンプルから除外する。ヘッドレスChromeの実RAFでの成績はPCの参考値として扱う。iPhoneの成績と人手操作は別に記録する。

JSONは `schemaVersion`、`gameVersion`、`diagnosticMode`、実行日時、環境、項目別結果、入力ログ、性能結果、例外、隔離情報を含む。実行モードごとの対象範囲に従って未実施項目を残す。個人の通常セーブ内容は出力対象に含めない。

```sh
npm run selftest:validate -- result.json --out=report.md
npm run selftest:validate -- result.json --compare=previous.json
```

構造と版を検証し、Markdownに集計する。以前の記録があれば項目ごとの状態を併記する。[操作手順](BROWSER_SELF_DIAGNOSTICS_USER_GUIDE.md)
