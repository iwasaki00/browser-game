# Web Player v0.9.7.4 — KEYBOARD LAYOUT SWITCH

曲選択画面の「設定」または一時停止中の「詳細設定・診断」から鍵盤レイアウトを選択。初期値はピアノ風。等間隔では5鍵の表面と入力領域を等幅にし、SCRの右端位置と幅は固定した。両モードとも白ノートはレーン幅の89%、青は74%、橙は84%。設定は同じオリジンの localStorage に保存し、保存不可時は画面で案内する。

## 同じ演奏位置での比較

左がピアノ風、右が等間隔。Chrome、390×844相当、WinForms 連携デモ。

![鍵盤の比較](comparison.png)

[設定](Chrome-settings.png) ／ [ピアノ風の同時押し](Chrome-chord-piano.png) ／ [等間隔の同時押し](Chrome-chord-equal.png) ／ [リザルト](Chrome-result.png)

## 限定検証

- node --test tests/keyboard.test.js は8件成功。4幅、両モード、DPR 1・1.25・2、速度1・2.5・6で色、中心、描画範囲を確認。
- node tests/browser-check.js --keyboard はChrome・Edge成功。320×568、375×812、390×844、1366×768の両モードで入力領域と鍵盤表面の中心の計算座標からのずれは最大約0.013 CSS px。タッチ幅最小44 CSS px。SCR中心と幅のモード間差は0.04 CSS px未満。
- [Chrome計測](Chrome-layout.json) ／ [Edge計測](Edge-layout.json)。facesは表示幅、widthsは入力幅、centersは計算中心、errorは中心誤差の最大値。各サイズのPNGはブラウザ名-モード-画面幅.png。
- 初回ピアノ風、等間隔保存と再読込、演奏中の変更禁止、一時停止中の切替と位置維持、再開・リトライを確認。停止直後の描画前の時刻を比較しないよう、試験では描画更新後に基準時刻を取得した。
- 390×844で両モードの単鍵、隣の鍵への指移動、5鍵とSCRスワイプの同時入力、解除・キャンセルを確認。PCでA/S/D/F/G/Spaceを確認。既存 songs/demo-ja/v1/song.zip を読み込み、等間隔で先頭5音を入力し両ブラウザで5000点・最大コンボ5を確認。
- モバイルはChromiumの画面・タッチエミュレーション。iPhone Safari実機の操作感、音声遅延は今回未測定。
