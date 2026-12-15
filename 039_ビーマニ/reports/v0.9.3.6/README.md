# v0.9.3.6 — BEAT ARRANGEMENT & PROJECT SAVE

[編集の手順](../../editor/README.md) · [配置の設定](screenshots/arrangement.png) · [変更前後](screenshots/comparison.png) · [取り消し後](screenshots/undo.png) · [保存時](screenshots/project-save.png) · [再起動後](screenshots/restored.png)

## 配置の決め方

4拍子、一定テンポを想定し、判定サンプルと第1拍との差を拍数に変換します。1拍または1・2・4小節ごとにレーンの使用回数を集計します。リズム重視は拍上でKEY1とKEY3、裏拍などでKEY2・4・5を優先します。演奏しやすさ重視は移動距離と連打、バランス重視は拍との関係と使用数の偏りも考慮します。音色の推定は行いません。

対象は現在の編集区間内の全音源です。保留、採用済み、両方、選択のみから選べます。除外は対象外です。既存の編集済みフラグにはレーン以外の変更も含むため、初期状態ではこれらと手入力ノートを保護します。SCRの使用と手動編集済みの変更は個別に許可できます。確定したノート同士の同時刻・同レーンの衝突や空き不足では適用できません。連打・同時押しは件数を確認して判断します。

## 保存の扱い

通常編集は既存JSON v2、複数区間はv3を使用します。原曲・分離WAVは相対参照を優先し、ファイル本体を埋め込みません。一時ファイルを書いてから保存先を置き換えます。履歴はユーザー別の recent-projects.json へ保存し、画面設定や譜面と分離します。起動時の自動上書きはありません。編集中の取り消し履歴は最大30操作で、終了後には引き継ぎません。定期バックアップとメトロノーム音は今回の対象から外し、手動保存と拍線プレビューを採用しました。

## 検証

- Releaseビルド成功。C# 84/84、JavaScript 35/35。追加5件は全配置単位と3方式、表拍・裏拍、手動保護と対象選択、6音同時の競合、JSON書き込み失敗時の既存内容保護。
- 自作84秒、4分離音源、239候補のうち144採用・95保留。ドラッグした2件を保護し、BPM 126、第1拍40 ms、1小節、バランス重視の第2案で183件移動、56件維持。キャンセル、Ctrl＋Z、一括再実行、未保存マークを確認。
- WinFormsの別プロセスでJSONを読み、全ノートと全候補、BPM、拍グリッドを照合。移動したJSONで原曲と4音源を再指定して保存し、再読込で再指定不要を確認。ファイル選択と確認の回答はテスト側から指定。実行時は --arrange-test と --arrange-restore-test に同じ新規作業フォルダを順に渡します。
- 別の自作84秒・281候補で縦型編集と復元、Web出力を確認。チュートリアルは編集画面1つとガイド1つで47ノートを出力。画面設定の復元・初期化も確認。
- 144ノートのWeb出力で原曲との差は最大3.052×10⁻⁵、RMS 4.004×10⁻⁷、クリッピング0件。Chrome・Edgeで3モード、中断復帰、同時押し、スワイプ、演奏ログを確認。実楽曲での弾きやすさと物理出力の聴感は未評価。

## 変更ファイル

- editor/Core/BeatArrangement.cs、editor/Tests/BeatArrangementTests.cs、editor/Tests/Program.cs、editor/Directory.Build.props
- editor/WinForms 以下の EditorArrangement.cs、EditorArrangementSmoke.cs、EditorProjects.cs、EditorChartAssist.cs、EditorDesign.cs、EditorForm.cs、EditorHints.cs、EditorLayout.cs、EditorSections.cs、EditorStemWorkflow.cs、EditorStudy.cs、EditorTutorial.cs、EditorTutorialWorkspace.cs、EditorVerticalChart.cs、EditorWorkspace.cs、Program.cs
- README.md、editor/README.md、本レポートと画像5枚。配布先は editor/publish/win-x64 です。
