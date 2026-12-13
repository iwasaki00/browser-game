# RHYTHM AUDIO LAB PLAYER v0.9.2.7 — 押下レーン発光

手動演奏中、KEY1〜KEY5は水色、SCRは暖色でレーンの背景・判定ライン下・キー表示が光ります。入力開始から約140 msで淡い保持色に戻り、離すと消灯します。ノートは発光より手前に描画されます。複数の入力が同じレーンを操作している場合は、最後の入力が解除されるまで点灯を保持します。

Windowsでは現在のキー設定に従います。タッチでは各キーを押している間と、SCRのスワイプ成立から指を離すまで点灯します。曲の未読込時、背景・オート再生、一時停止中は通常表示です。判定から外れた入力でも発光します。

## スクリーンショット

- キーボード入力でKEY1・KEY3・SCRを同時に保持。 [Chrome](screenshots/chrome-keyboard.png) · [Edge](screenshots/edge-keyboard.png)
- 横画面のタッチエミュレーションでKEY3とSCRのスワイプを保持。 [Chrome](screenshots/chrome-touch.png) · [Edge](screenshots/edge-touch.png)

## 検証

JavaScriptの既存35件が成功しました。WindowsのChrome・Edgeでは、全レーンの同時点灯、フラッシュの設定、押下保持、解除、一時停止・停止・リトライ、曲の前後、5本指、SCR、キャンセル、診断、入力ログを `npm run test:input:browser` で確認しました。タッチはブラウザーのエミュレーションで検証しました。iPhone Safari実機は未確認です。

既存の `test:tutorial:browser` は、WinFormsから出力した曲の手動発音とログ保存を含めてChrome・Edgeで成功しました。より広い `test:player:browser` はChromeで成功しました。Edgeでは、変更前の比較実行は成功し、変更後は右スワイプや同時押しの判定、音声中断待ちで失敗する実行がありました。追加の発光試験ではEdgeの5本指とスワイプの点灯・解除を確認しています。総合試験の失敗原因は未特定です。
