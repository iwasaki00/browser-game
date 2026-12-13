# RHYTHM AUDIO LAB v0.9.3.3 — 採用ノートの再生と表示

[全候補表示](screenshots/all-candidates.png) · [採用ノートのみ表示](screenshots/adopted-only.png) · [採用ノートのみ再生中](screenshots/adopted-playing.png) · [チュートリアル](screenshots/adopted-tutorial.png)

## 操作

- 縦型譜面の「採用ノートのみ再生」を押すと、再生モードが「C 採用ノートのみ」に切り替わります。編集中の区間のキー音を、元の発音位置とタイミング補正を反映した位置で重ねて再生します。原曲、背景音、保留・除外候補の音は含みません。
- 発音したノートには水色の輪郭が約150 ms表示されます。同時発音にも対応し、選択枠とは独立しています。一時停止・停止で消灯します。一時停止中に「秒へ移動」で位置を変え、そこから再開できます。「表示範囲をループ」中は、移動先の表示範囲を繰り返します。
- 「採用ノートのみ表示」は、編集中の区間で採用したノートを音源横断で表示します。オフにすると音源・状態の候補フィルターが復元されます。表示時間・位置、ノートの状態、Undo/Redo、保存内容、Webの出力対象は同じです。設定は通常編集用のローカル設定に保存されます。
- 「表示分を全選択」、矩形選択、Ctrl／Shift、F5〜F7および一括変更は、表示対象の候補に適用されます。縦にスクロールすると見える候補も全選択の対象です。候補に紐付かない手動ノートは個別に編集できます。
- 「はじめての譜面作成」の確認ステップで、採用ノートの表示、キー音の再生、背景音とオートの聴き比べを順に案内します。

## 変更ファイル

- コア処理は `editor/Core/CandidatePlayback.cs`、`editor/Core/Tutorial.cs`
- 編集画面と出力の制御は `editor/WinForms/{AudioOutput,EditorCandidateSelection,EditorChartAssist,EditorForm,EditorSimpleMode,EditorTutorial,EditorVerticalChart,VerticalChartView}.cs`
- 試験は `editor/Tests/EditingWorkflowTests.cs`、`editor/WinForms/{EditorAdoptedFocusSmoke,EditorVerticalSmoke,Program}.cs`
- バージョンは `editor/Directory.Build.props`、操作案内は `README.md` と `editor/README.md`

## 検証

- Releaseビルドは警告・エラーともに0件。C# 76/76件、JavaScript 35/35件。
- 84秒の自作素材で、239候補から84件を採用。保留155件の表示切り替え、元のフィルターへの復帰、複数選択・一括除外・Undo/Redo、0件時の案内、発音時の発光・一時停止・シーク・ループを実画面で確認しました。保存・復元後、84ノートを書き出して再読込し、Windows Chrome・Edgeで再生しました。
- 書き出し再構成の最大絶対誤差は 3.05 × 10⁻⁵、クリッピングは0でした。採用ノートのみのテストでは、背景音がPCMに入らず、同じ発音位置の2レーンが加算され、両方が発光対象になることを確認しました。
- 既存281候補の実画面回帰と、チュートリアルの表示・試聴・書き出しが成功しました。Windows x64自己完結版を更新し、「音源・譜面編集を起動.cmd」でv0.9.3.3の起動を確認しました。

実際のUVR分離音源の聴感と、Bluetoothなど出力機器ごとの発光と聞こえ方は実機確認待ちです。
