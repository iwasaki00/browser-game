# Web Player v0.9.7.3 — CLASSIC NOTE & KEYBOARD REDESIGN

[操作動画](keyboard.mp4)（Chrome、6.2秒、無音、54フレーム。再生画面の確認用で遅延測定用ではありません）

[白・青・SCR同時表示](Chrome-notes.png) ／ [鍵盤拡大](keyboard-detail.png) ／ [6入力](Chrome-chord.png) ／ [PC](Chrome-pc.png) ／ [結果](Chrome-result.png)

## 配置とタッチ

player/keyboard.js でレーン境界・中心・バー幅と色を定義。Canvasの内部解像度とCSS幅を換算し、同じ定義から鍵盤のグリッドと判定ライン上の目印を描く。SCRは基準幅の1.8倍を確保し、KEY5との境界を橙で示す。白鍵はレーン幅の89%のアイボリー、黒鍵は74%の青と水色の中央線、SCRは84%の橙と両端の縦線。押下発光は入力状態、判定文字は採点結果に連動する。

黒鍵は上側に短く浮かせ、入力領域は下端まで確保。390×844で白鍵約62.3px、黒鍵45.6px、SCR100.1px。短い黒鍵の下側も同じ黒鍵に入力される。指が領域をまたいでも開始したキーを維持する。

## 限定試験

- node --test tests/keyboard.test.js は4件成功。描画幅308、363、378、714でDPR 1、1.25、2と落下速度1、2.5、6倍の中心、幅、色、境界を確認。
- node tests/browser-check.js --keyboard をChromeとEdgeで実施。録画時は LAB_RECORD_KEYS=1 とffmpegを使用。songs/demo-ja/v1/song.zip を直接読込。KEY1～5個別タッチ、隣への移動、5鍵同時、SCR追加と逆方向への移動、全キャンセル、A/S/D/F/G/Spaceの個別入力・解除、停止中のサイズ変更、一時停止・再開、リトライ、曲末を確認。最初の5音に合わせた自動キー入力では両ブラウザとも5コンボ、5000点。
- 初回320×568でSCR右上の角丸によるヒット漏れを検出。ボタンの角丸を除去して再試験した。各入力の左右端から1px内側と中央を上下2か所ずつ検査し、4サイズで成功。Canvas中心座標とDOMのタッチ面・鍵盤面中心の差は最大0.013 CSS px未満。描画ピクセルの光学測定ではない。
- [Chrome座標](Chrome-layout.json) ／ [Edge座標](Edge-layout.json) ／ [320×568](Chrome-deck-320.png) ／ [375×812](Chrome-deck-375.png) ／ [390×844](Chrome-deck-390.png) ／ [1366×768](Edge-pc.png)

iPhone Safari実機の指の押しやすさ、ホームインジケーター、音声遅延、NAS実接続は未確認。次回は実機で黒鍵下端の誤タップ傾向を調べ、必要なら下端に押下領域の目印を加える。Editor、音声、判定、VISUAL STAGE、元データは変更していない。
