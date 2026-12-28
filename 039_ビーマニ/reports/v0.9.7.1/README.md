# Web Player v0.9.7.1 — VISUAL PERFORMANCE & CONTROLLER REDESIGN

[設定と曲ZIPへの登録手順](../../player/README.md) ／ [操作動画](controller.mp4)（Chrome画面の連続キャプチャ、無音、約5.8秒。実機の描画速度・音声同期測定には使用不可）

|表示|画像|
|---|---|
|通常演奏|[390×844](Chrome-play.png)・[375×812](Chrome-deck-375.png)・[320×568](Chrome-deck-320.png)|
|演出|[開始](Chrome-day.png)・[1.5秒以降](Chrome-night.png)・[BAD](Chrome-bad.png)・[MISS一時停止](Chrome-miss.png)|
|入力|[鍵盤拡大](keys.png)・[SCRと5鍵同時](Chrome-pressed.png)|
|PC|[1366×768](Chrome-pc-play.png)・[1920×1080](Chrome-deck-1920.png)・[Edge](Edge-pc-play.png)|
|結果|[スマホ](Chrome-mobile-results.png)・[PC](Chrome-results.png)|

## 変更と検証

- 上部に画面高14%のステージを追加。630px以下の高さでは9%、495px以下では非表示。曲時刻は音声フレーム÷サンプルレート。判定画像は1枠だけを更新し、期限後は現在時刻から再選択。判定文字はライン直下に集約。
- 白鍵3・黒鍵2の装飾と入力領域を分離。SCRは鍵盤幅の1.8倍。開始したパッドに指を固定し、上下または左右20pxで従来どおり1回入力。移動の主軸で回転し、離した後は減速。回転処理に発音呼び出しなし。
- GROOVEは初期50%。1ノートごとにPERFECT +2、GREAT +1、GOOD +0.5、BAD −4、MISS −6、0～100で制限。入力処理と演奏フレームで表示更新し、表示は整数丸め。0でも継続し最終得点への倍率なし。変更なし。
- node --test tests/visuals.test.js は4件成功。時計と判定期限、巻き戻し、無効設定、速度保持、無効パス・画像、ゲージを確認。
- node tests/browser-check.js --library songs をChrome、Edgeで限定実行。Chromeは LAB_RECORD_STAGE=1 で追加の早押しと録画を実施（ffmpeg使用）。両方で静的サブパスの旧公開ZIP、6点同時押しと解除、PCのAキー、結果、ログ保存ボタン、再挑戦、画像付きローカルZIP、MISS保持と通常画像復帰、逆回転・指の領域外移動・キャンセルに成功。
- 初回Edgeは第2場面の検出待ちでタイムアウト。原因未確定。試験用画像の表示を350msから300msに調整し停止保持と状態記録を追加。最終Edgeでは旧デモの278400フレームで非表示中断、前面復帰後に384000まで到達。画像付きでは36480でMISS、49920で通常画像、72576で第2場面を確認。音声レート48000Hz。
- iPhone Safari実機、NASからのファイル指定、実サイト公開、実機音声遅延は未確認。シークとループは時刻換算・リセットの単体確認。FREEの重複発音はコード経路確認のみ。ログファイル再取込とフォルダ実読込は未実施。Editor・WAV・既存プロジェクトへの変更なし。
