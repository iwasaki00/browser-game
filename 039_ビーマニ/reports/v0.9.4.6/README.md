# RHYTHM AUDIO LAB v0.9.4.6 — PRACTICE UX POLISH

## 操作と設定移行

- Windowsの「テストプレイ」とWebの「C 手動プレイ」で、停止中に「♪ アドリブ演奏」を押して緑のONと灰色のOFFを切り替える。準備中・演奏中・一時停止中の変更は不可。オート演奏とWebの背景再生では「対象外」と表示し、手動用の設定は保持する。
- Windowsは画面設定 `ui-settings.json` のバージョンを1から2に変更した。旧版は未操作のOFFと明示したOFFを識別できないため、v1を読み込むと一度ONになる。以後の選択は操作時と正常終了時に保存する。従来からOFFで使っていた場合は一度OFFに設定する。
- Webは旧版でも切替時にだけ `ral.freeKeys` を保存していた。未設定の環境はONに移行し、記録がある場合はON・OFFとも維持する。ブラウザのサイトデータの保存が使えないときは画面内だけ有効。
- どちらも設定は曲ごとに保存しない。演奏ログの過去のOFFは変換しない。最初の割り当てがないレーンでは、最初のノートまで空打ちしても鳴らない。
- 画面上部の判定を維持し、判定線の下で各レーンの結果を約140ms表示してから280msで消す。通常判定は青緑、BAD・MISSは赤系、FREEは紫と音符。発音処理を呼び出した後に表示を更新する。判定幅、得点、音声の生成処理は従来どおり。
- WindowsではSCORE・COMBO・最大COMBOを上段にまとめた。下に判定内訳、早押し・遅押し、FREE回数、レーン別の成績を表示する。「MISSしたノート」は演奏中に開閉でき、終了時にMISSがあれば展開する。行を選び「選んだMISSへ戻る」で編集位置に戻る。

## 検証結果

現行の作業ツリーにはサンプルWAVがないため、ローカル履歴 c7e5821 の5本をGit管理外の検証フォルダにだけ展開し、LazySongの旧プロジェクトのコピーを使用した。元の参照先と既存編集プロジェクトは変更していない。リンク先の画像・生ログはこのPCの editor/.artifacts/v946 に保存している。

| 項目 | 結果 |
|---|---|
| [Releaseビルド](../../editor/.artifacts/v946/build.txt) | .NET 10、警告0・エラー0 |
| [C#](../../editor/.artifacts/v946/core.txt) | 148/148。既存145件と設定移行等3件 |
| [JavaScript](../../editor/.artifacts/v946/js.txt) | 45/45。既存42件と既定値・OFF・減衰3件 |
| [WinForms手動](../../editor/.artifacts/v946/fixture/editor/.artifacts/run2/checks.json) | 239候補・144採用の譜面から8秒間。通常判定1件とFREE3回。FREE後も800点、最大コンボ1。MISS15件を取得し、一覧開閉と編集復帰を確認 |
| [旧設定と再起動](../../editor/.artifacts/v946/fixture/editor/.artifacts/run2/restored.json) | v1のOFFをONで開き、OFFへ変更して別プロセスで再読込。同じKEY5の空打ちでFREE 0回・0点 |
| [譜面とプロジェクト](../../editor/.artifacts/v946/fixture/editor/.artifacts/practice2/practice-checks.json) | Undo/Redo、保存・再読込、Web出力時刻、手動ログ照合、v3全区間テストプレイ |
| [曲尺とフェード](../../editor/.artifacts/v946/fixture/editor/.artifacts/length/length-checks.json) | 4音源・904候補、10～75秒、フェードイン0.5秒・アウト3秒。試聴、保存、復元、同時発音等23項目 |
| [144ノートの出力](../../editor/.artifacts/v946/fixture/editor/.artifacts/run2/export.json) | PCM16最大誤差 3.052×10⁻⁵、RMS 4.743×10⁻⁶、クリッピング0 |
| [Chrome・Edge](../../editor/.artifacts/v946/browser-final.txt) | Windows両ブラウザで144ノートの出力を読み込み。通常入力、FREEの音源ID 3・3・9、スワイプ、ループ、停止・再開、リトライ、保存したOFFの再読込を確認 |
| [Windows全曲オート](../../editor/.artifacts/v946/fixture/editor/.artifacts/full/full.json) | 144件すべてPERFECT、144,000点、最大コンボ144。カウントと終了待ちを含め86.992秒。中断0回 |
| [配布](../../editor/.artifacts/v946/publish.txt)・[CMD起動](../../editor/.artifacts/v946/launch.txt) | Windows x64自己完結版を更新し、従来のCMDから起動したパスとタイトルを確認 |

## スクリーンショット

- Windowsの [判定とスコア](../../editor/.artifacts/v946/fixture/editor/.artifacts/run2/judgment.png) ／ [FREE](../../editor/.artifacts/v946/fixture/editor/.artifacts/run2/free-playing.png) ／ [OFF](../../editor/.artifacts/v946/fixture/editor/.artifacts/run2/off.png) ／ [MISS位置の選択](../../editor/.artifacts/v946/fixture/editor/.artifacts/run2/misses.png)
- [全曲の結果](../../editor/.artifacts/v946/fixture/editor/.artifacts/full/full-result.png) ／ [150%拡大試験](../../editor/.artifacts/v946/fixture/editor/.artifacts/run2/scale-150.png)
- [ChromeのFREE](../../editor/.artifacts/v946/web/chrome-free.png) ／ [EdgeのFREE](../../editor/.artifacts/v946/web/edge-free.png) ／ [WebのOFF](../../editor/.artifacts/v946/web/chrome-free-off.png)

## 検証範囲と注意点

- 実際のWinForms画面でテスト用のキー入力・ボタン操作と音声再生を実行。Webはブラウザの自動操作。Windowsの全曲通しはオートで、手動の発音比較は先頭の8秒間。ヘッドホンでの聴感、音声の物理遅延、iPhone Safariの実機は未確認。
- 拡大試験は96 DPI環境でWinFormsのコントロールを1.5倍に拡大し、ボタンの収まりを確認。実際に異なるDPIのモニターをまたぐ操作は未確認。
- [操作試験ログ](../../editor/.artifacts/v946/winforms.txt)には途中結果も残した。最初の通常プレイ回帰は進行ログのファイル置換時にアクセス拒否で中断した。検証用にv3プロジェクトを追加し、新しいフォルダで再実行して合格。
- [配布版の追加試験](../../editor/.artifacts/v946/extra.txt)では最初に区切り文字が混在する試験パスで音源を照合できず、画面設定の保存と復元が失敗した。Windowsの絶対パスに統一して再実行し、保存・再起動・配置復元と初期化に合格した。チュートリアル試験も合格。

## 変更ファイル

- Windows設定・表示　editor/Core/WorkspaceSettings.cs、editor/WinForms/EditorPractice.cs、editor/WinForms/PracticeDisplay.cs
- Windows試験　editor/Tests/Program.cs、editor/WinForms/EditorFreeSmoke.cs、editor/WinForms/Program.cs
- Web　player/index.html、player/main.js、player/feedback.js、player/player.css
- Web試験　tests/feedback.test.js、tests/player-browser.js
- 版表示・文書　editor/Directory.Build.props、package.json、README.md、editor/README.md、player/README.md、本レポート
