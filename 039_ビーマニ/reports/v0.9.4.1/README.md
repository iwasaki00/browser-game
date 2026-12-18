# v0.9.4.1 — PROJECT FILE CLARITY

## どのJSONを開くか

編集の再開には「プロジェクトを保存」で作った `曲名.ralproj.json` を選ぶ。旧名はCtrl＋Oで種類を「旧形式の編集プロジェクトJSON」に変更する。下表の識別にはファイルの内容を使う。

|種類|主な確認項目|
|---|---|
|単一区間 v2|SchemaVersion、Rate、Channels、Frames、Notes、Levels、Range、Bpm と編集データの検証|
|複数区間 v3|SchemaVersion、共有音源、区間ごとの設定と参照の検証|
|Web用 song / chart / sections|format と keySounds、schema と timeline、または Folder と Section を持つ配列|
|演奏ログ・診断|format または音声診断固有の項目|
|画面設定・キー設定・履歴|Version / Window / Chart、6個のキー番号、JSONパスの配列|
|音源削除前のバックアップ|通常の編集形式と同じ。検証後に before-stem-removal- で始まる名前を補足表示|

プレビューではJSONとファイル情報だけを読み、音源を開かない。共有音源は重複加算せず、候補の採用数と手動配置を含む譜面ノート数を分けた。候補情報のない区間を含む合計は「—」とした。履歴は従来のパス一覧を保ち、表示時に最大8件を確認する。

## Windowsでの検証

- Releaseビルド成功。C# 114/114（新規9件）、JavaScript 35/35。
- LazySongの検証用コピーでWinFormsの保存・読込33項目、別プロセスの再開4項目が成功。OSのファイル選択はテスト用パスを渡し、推奨名は保存ダイアログの設定で確認した。
- 単一区間 real.json は原曲＋分離1音源、候補239件、採用144件、保留95件、除外0件。Ctrl＋Sは旧パスを更新。Ctrl＋Shift＋Sで LazySong.ralproj.json に保存し、再度Ctrl＋Sでファイルが増えないこと、再起動後に音源と譜面を復元できることを確認した。
- 同じフォルダに2区間の rhythm-project.json、Web出力、履歴、設定、ログ、診断、壊れたJSONを用意した。旧v2/v3は開くだけでは更新されず、誤指定やキャンセルで編集中のデータが残った。既存の song.json への編集保存も拒否した。
- 既存のメニュー・複数選択・F11、復元、チュートリアル、縦型譜面、採用表示、画面配置とその復元のWinForms試験が成功。
- 再開後に144ノートをWeb出力。Chrome 159とEdge 159で3モード、6レーン、同時押し、スワイプ、中断復帰、リトライ、ログ保存に成功。PCM16再読込の原曲との差は最大 0.000030518、RMS 0.0000047435、クリップ0。物理出力の聴感は評価していない。
- Windows x64自己完結版を更新。「音源・譜面編集を起動.cmd」から配布先のEXEと v0.9.4.1 のウィンドウタイトルを確認した。

[ローカル限定の画面と試験記録](../../editor/.artifacts/v941b/README.md) はGit管理外。実曲データは配布物に追加していない。

## 変更箇所

- editor/Core の ProjectFile.cs、ListeningStudy.cs、SectionProject.cs
- editor/WinForms の EditorProjects.cs、ProjectFileDialog.cs、EditorDesign.cs、EditorHints.cs、EditorStudy.cs、EditorProjectSmoke.cs、Program.cs
- editor/Tests の ProjectFileTests.cs、Program.cs と editor/Directory.Build.props
- プロジェクトとeditorのREADME、本レポート

## 制限

ファイルの種類フィルターは拡張子で絞るため、旧形式とすべてのJSONは同じ一覧になる。選択後に内容を検証する。旧バックアップには専用識別子がなく、改名後の用途は断定できない。音源の参照切れは確定後の読み込み時に確認する。編集JSONと参照先WAVは一緒に保管すること。
