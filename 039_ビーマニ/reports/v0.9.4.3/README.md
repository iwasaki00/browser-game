# v0.9.4.3 — FREE KEY SOUND & EDITOR WORKFLOW

## 操作

編集画面の左側は、上から再生操作 → 音源管理・発音解析 → ノート編集・譜面配置提案 → 表示設定 → 比較・Web書き出し。工程3と4は該当パネルを開く。以前の開閉設定はパネルの種類ごとに引き継ぐ。

Windowsではテストプレイの「オート演奏」を外す。Webでは「C 手動プレイ」を選ぶ。停止中に「アドリブ演奏」をONにして開始し、音の間にキーを押し直す。初期値はOFF。Windowsは画面設定、Webはブラウザのローカルストレージに記録する。プロジェクトJSONやsong.jsonへの追加設定は不要。

KEY1～5とSCRATCHごとに、現在の曲時刻以前で最後の判定位置を二分探索する。その位置の同一レーンの音をまとめて先頭から鳴らす。MISSしていても使える。最初のノートより前の空打ちは無音。通常判定が成立した場合は早押しやBADも含めてそのキー音のみを鳴らす。空打ちで加点・減点、コンボ変更、判定の変更は起きない。自動演奏にも追加しない。

- [操作パネル](../../editor/.artifacts/v943b/workflow.png) ／ [WindowsでON](../../editor/.artifacts/v943b/free-on.png) ／ [FREEの発音中](../../editor/.artifacts/v943b/free-playing.png)
- [Web設定](../../editor/.artifacts/v943b/web/chrome-free-settings.png) ／ [Chromeで発音中](../../editor/.artifacts/v943b/web/chrome-free.png) ／ [Edgeで発音中](../../editor/.artifacts/v943b/web/edge-free.png)

## LazySongの実データ試験

コピーで239候補・採用144件を復元した。元プロジェクトと元WAVは変更していない。WinFormsの表示区間8秒と、同じ譜面を書き出したWebプレイヤーの冒頭でKEY5を操作した。以下は曲頭から44,100フレーム毎秒での「入力 → 発音予約」の記録。物理発音の時刻は未測定。

| 試験 | 通常 #1 | FREE #3 | FREE #3 再打 | FREE #9 |
|---|---:|---:|---:|---:|
| [Windows](../../editor/.artifacts/v943b/free-win.json) | 77718 → 80262 GREAT | 107276 → 109368 | 110536 → 112896 | 232665 → 234612 |
| [Chrome](../../editor/.artifacts/v943b/web/chrome-free.json) | 76713 → 77396 PERFECT | 106718 → 106914 | 110295 → 110442 | 233304 → 233450 |
| [Edge](../../editor/.artifacts/v943b/web/edge-free.json) | 76766 → 76926 PERFECT | 108008 → 108207 | 111110 → 111265 | 232006 → 232158 |

通常 #1 の判定基準は76425。実際の入力位置が異なり、Windowsは800点、Webは1000点。いずれもMISSした #3 と #9 が使え、FREE 3回による加点は0。試験は冒頭のため曲全体の手動演奏を完走した結果ではない。音声IDは順に key-0001、key-0003、key-0003、key-0009。入力ログでは通常音の sounds と追加音の freeSounds を分け、発音予約位置と補助ゲインを記録する。

- [Web書き出しのオート再構成](../../editor/.artifacts/v943b/export.json) は原曲との最大絶対誤差 0.000030518、RMS 0.000004743、クリッピング0。両ブラウザのオフライン計算も一致。
- [Edgeのログを編集ツールに戻した再演奏](../../editor/.artifacts/v943b/replay/winforms-pcm.json) はPCM16再読込の最大絶対誤差 0.000015259、RMS 0.000000788、クリッピング0。再演奏はログからキー音を配置する。ライブのマスター出力やヘッドホン実音の録音ではない。

## 回帰試験

- Releaseビルド成功。[C# 135/135](../../editor/.artifacts/v943b/core.txt)、[JavaScript 39/39](../../editor/.artifacts/v943b/js.txt)。自作譜面で1秒は無音、2秒は通常A、2.5秒・3秒は追加A、3.98秒は通常B、4.5秒は追加B、6.5秒はMISS後の追加Cを確認。6レーン、同時刻の重ね合わせ、連打、範囲前の割り当て、上限、OFF、オートも検証した。
- [WinFormsの確認項目](../../editor/.artifacts/v943b/checks.json) ／ [従来画面の終了コード](../../editor/.artifacts/v943/winforms.txt)。チュートリアル試験は初回に保存先がなく停止。試験用フォルダ作成を加え、再実行で成功。保存・再起動、右クリック、画面復元、テストプレイ、縦型譜面、採用表示も成功。
- [Chrome 159・Edge 159](../../editor/.artifacts/v943b/browser-repeat.txt)。並行試験時に外部からの入力が判定時刻に間に合わない例があった。実曲の先頭キーはページ内で音声位置を監視して入力し、WinFormsと時間を分けて両ブラウザで再試験。6レーン、タッチによるSCRATCHのFREE、ループ先頭の無音、停止・再開・再試行、中断復帰、ログ保存を確認。
- [Windows x64起動確認](../../editor/.artifacts/v943b/launch.txt)。音源・譜面編集を起動.cmd から配布先のv0.9.4.3を確認。画像と試験ログの参照先はこのPCのローカル成果物。

## 制限

追加音は最大32ボイス。同時に鳴る数に応じてゲインを抑え、上限を超える追加グループを見送る。通常音を奪わない。ループ時は周回ごとにスコアとログがリセットされる。Windowsは空打ち記録5000件、Webは入力ログ5000件以降の空打ちを省く。ユーザーのヘッドホンでの聴感・実遅延とiPhone Safari実機は未確認。

## 実装箇所

- 編集側は editor/Core の Practice.cs、WebReplay.cs、WorkspaceSettings.cs、FullSong.cs と editor/WinForms の EditorDesign.cs、EditorVerticalChart.cs、EditorWorkspace.cs、EditorPractice.cs、EditorFullSong.cs、Program.cs、EditorFreeSmoke.cs。版は editor/Directory.Build.props。
- Web側は player の index.html、main.js、audio.js、game.js、player.css と package.json。
- 試験は editor/Tests の Program.cs、FreeKeyTests.cs と tests の free.test.js、player-browser.js。手順はプロジェクト直下、editor、player の各 README.md。
