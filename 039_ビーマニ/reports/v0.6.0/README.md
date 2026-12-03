# PLAY QUALITY LAB v0.6.0 検証

WindowsのChromeとEdgeで、自作の16 kHzモノラル曲を使って測定しました。各ノートに個別のPCM16 WAVを割り当て、6秒間に4音ずつ密集させました。ZIPは無圧縮です。

| ノート数 | ZIP容量 | 読込 Chrome / Edge | PCM＋AudioBuffer概算 | 描画処理 Chrome / Edge | 同時音の設計上限 | 予約中＋発音中ノードのピーク Chrome / Edge |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 500 | 5.30 MB | 1.47 / 1.17 秒 | 16.64 MB | 0.054 / 0.053 ms | 13 | 37 / 37 |
| 1000 | 7.71 MB | 2.90 / 2.26 秒 | 25.60 MB | 0.129 / 0.113 ms | 25 | 69 / 69 |
| 2000 | 12.55 MB | 4.35 / 4.62 秒 | 43.52 MB | 0.172 / 0.143 ms | 49 | 136 / 133 |

- 読込時間にはZIP展開、CRC照合、PCM変換を含めました。記載したメモリは音声配列とAudioBufferの概算です。アーカイブ、一時領域、ブラウザ全体の使用量は別途発生します。
- 描画処理は960×480のCanvasに時間窓内のノートを360フレーム分描画した処理時間の平均です。ディスプレイへの表示時間は含めません。入力判定は全ノートを処理できました。
- 全条件で予約遅れ0件でした。停止・一時停止・再開も確認しました。再開後のWeb Audioグラフを約40 ms間隔でサンプリングし、無音窓は0件でした。短時間の欠落や実際の出力機器での音切れは未測定です。
- 86ノートの分析デモでは、合成した2テイク（各81入力・5 MISS）を同じノートIDで重ね、WinFormsで比較と試聴を確認しました。スクリーンショットの機器名は合成テイクの設定です。
- ChromeとEdgeが保存した2件のログもWinFormsに取り込んで試聴しました。各4入力の短いテイクは「参考」と表示されます。

## 保存ファイル

- [WinFormsのテイク比較](screenshots/winforms-quality.png)
- [Webプレイヤー](screenshots/browser-player.png)
- [iPhone横画面相当のエミュレーション](screenshots/iphone-landscape-emulation.png)
- [タイミング診断](screenshots/browser-diagnostics.png)
- [Chrome測定値](chrome-performance.json) · [Edge測定値](edge-performance.json)
