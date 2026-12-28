# Web Player v0.9.7.0 — MOBILE UI REDESIGN

Windows Editor v0.9.5.6 は変更なし。Webの既存音声、採点、入力処理を維持。

## 画面比較

|画面|旧版|今回|
|---|---|---|
|PCホーム|[旧](../v0.9.6.2/Chrome-library.png)|[新](Chrome-library.png)|
|スマホホーム|[旧](../v0.9.6.2/Chrome-mobile-library.png)|[新](Chrome-mobile-library.png)・[読込中](Chrome-loading.png)・[選択中](Chrome-ready.png)|
|演奏|[旧横画面](../v0.9.6.2/Chrome-play.png)|[縦画面](Chrome-play.png)・[同時押し](Chrome-pressed.png)・[PC](Chrome-pc-play.png)|
|結果|[旧](../v0.9.6.2/Chrome-results.png)|[PC](Chrome-results.png)・[縦画面](Chrome-mobile-results.png)|

幅650px以下で選曲を1列に変更し、補助操作を下部へ移動。800px以下は余白を圧縮。演奏面は最大760pxで6レーンに合わせ、動的画面高と安全領域に対応。判定位置と入力処理は従来どおり。

## 限定確認

Windows Chrome 159.0.8154.113 で LAB_TEST_BROWSER=Chrome を指定。

- node tests/browser-check.js --library songs 成功。1366×768、390×844（倍率2、タッチ）、320×568（ホーム幅のみ）で横はみ出しなし。
- サブディレクトリから「WinForms 連携デモ」8秒、120 BPM、16ノートを取得。404、破損、オフライン、キャンセル、再利用を確認。
- 縦画面で開始、タップ、6点同時入力、SCRスワイプ、発光解除、一時停止、再開、PCへ切替、Aキー押下・解除、384000フレームまで演奏、結果、ログ保存ボタン有効、再挑戦、選曲復帰を確認。
- ZIPとフォルダの入力領域が枠線を除いて44pxに届かなかったため、スマホのボタンを48pxへ変更して再試験成功。
- node tests/browser-check.js --zip で songs/demo-ja/v1/song.zip の一時コピーを指定。曲データv2を正常読込。
- フォルダは入口と寸法のみ。iPhone Safari実機の同時入力・音声遅延・ブラウザバー伸縮、Edge、実際のGitHub Pagesへの配信は未検証。

## 次の改善候補

- 長い曲一覧では選択中の曲と開始ボタンを下部に固定。小画面では接続案内や診断を設定に集約。
- ヒットしたレーンに短い波形を描画し、動きを減らす設定にも対応。
- 曲名検索、難易度、最近遊んだ曲を追加。NASは同じカタログ形式とZIPを使い、配信元ごとに取得処理を分離。HTTPSとアクセス権を配信側で管理。
