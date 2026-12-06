# SIMPLE TUTORIAL UX v0.9.2.4

## 操作

1. 編集画面で「使い方を学ぶ」を押します。初めて使う場合は「音楽ゲームの仕組みを体験」がおすすめとして表示されます。
2. コースを選ぶと、同じ編集画面がかんたん編集に切り替わり、小型ガイドが開きます。編集中の曲がある場合は、切り替える前に保存するか確認します。
3. 編集画面のオレンジ枠を目印に操作します。デモを読み込んだ後は波形に青枠が付き、ガイドの「次へ」が有効になります。
4. 「終了」で元の編集に戻ります。学習途中のデータは別に保存され、次回は「続きから」で開けます。

ガイドは標準DPIで本文幅400 pxを目安とし、高さは内容に合わせます。主操作は「戻る」「次へ」「終了」の3つです。「ヒント」を開くと補足を読めます。スキップ、やり直し、完成見本などは「その他」にまとめました。完成見本は波形と譜面の閲覧用ウィンドウで開きます。

元の編集はメモリに退避し、音源と譜面に加えて未反映の処理設定や選択範囲も戻します。練習データで通常編集を続ける場合は、元の編集を先に保存してから修了時の「その他」で選びます。

## 変更ファイル

- ガイドとコース画面は `editor/WinForms/EditorTutorial.cs`、`TutorialGuideForm.cs`、`EditorLayout.cs`、`EditorSimpleMode.cs`。3コースの説明は `editor/Core/Tutorial.cs`。
- 編集の退避と復元は `EditorTutorialWorkspace.cs`、`EditorStudy.cs`、`EditorForm.cs`、`EditorSections.cs`、`WaveTimeline.cs`。
- 版情報と説明は `editor/Directory.Build.props`、`package.json`、`player/index.html`、各README。

## 確認したこと

- 修正前のv0.9.2.3で「使い方を学ぶ」→「音楽ゲームの仕組みを体験」を実行すると、編集画面2つとガイド1つが開きました。
- 修正後の同じ経路では、編集画面1つとガイド1つでした。ガイドを表示したまま実際の「デモを読み込む」ボタンで操作し、青枠と「次へ」が表示されることを確認しました。
- 保存確認でキャンセル、編集内容を保持して開始、ガイドからの終了、途中再開、ウィンドウ縮小時の枠とガイド配置を確認しました。
- Releaseビルドは成功し、C# 68/68件、JavaScript 35/35件が合格しました。
- WinFormsが出力した47ノートの譜面をChromeとEdgeで演奏し、キー変更・復元、練習、一時停止、演奏ログ保存を確認しました。ChromeのログをWinFormsで照合し、コースを修了できました。
- 混在DPIのモニター間移動は実機未確認です。

## スクリーンショット

- [編集画面1つとガイド1つ](screenshots/editor-and-guide.png)
- [コース選択](screenshots/tutorial-menu.png)
- [コンパクトなガイド](screenshots/tutorial-guide.png)
- [操作対象の強調](screenshots/tutorial-highlighted-editor.png)
