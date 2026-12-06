# RHYTHM AUDIO LAB v0.9.2.3

## チュートリアルとキー表示

「使い方を学ぶ」でコースを選ぶと、練習用の編集画面と小型ガイドを開きます。ガイドは編集画面の手前に置き、移動・リサイズできます。「今回やること」「なぜ必要か」「結果の確認ポイント」を表示し、編集工程の番号と学習ステップ番号を区別します。

操作対象のボタンをオレンジの太枠、確認対象の波形や手動演奏時のキー設定を青枠で表示します。枠は対象コントロールの内部に描画するため、レイアウトやスクロールに追従します。「かんたん編集」では、現在の学習ステップに関係する工程の操作を表示します。

波形表示、候補生成、ノート採用、Web出力などの処理結果で「次へ」を有効にします。「ヒント」「戻る」「スキップ」「このステップをやり直す」を選べます。教材の読込や試聴などは「自動実行」に対応します。教材ステップのやり直しは教材を読み直します。その他のステップでは、そのステップの確認を取り直します。修了画面から、編集の継続、Web演奏、自分の曲での開始、学び直しを選べます。

WinFormsのキー設定では6レーンを一覧表示し、入力待ちと変更結果を表示します。現在の割り当ては通常編集・練習用編集の両方で画面下部に表示します。Webプレイヤーでは曲読込後、練習中、一時停止中にも上部で割り当てを確認でき、キー設定画面にも一覧を表示します。Windowsのキー入力と、タッチ端末のタップ・スクラッチ操作は別々に案内します。

## 変更ファイル

- チュートリアルと編集画面 — `editor/Core/Tutorial.cs`、`editor/WinForms/EditorTutorial.cs`、`TutorialGuideForm.cs`、`EditorLayout.cs`、`EditorSimpleMode.cs`、`EditorForm.cs`、`EditorChartAssist.cs`、`WaveTimeline.cs`、`EditorKeys.cs`
- Webプレイヤー — `player/index.html`、`main.js`、`keys.js`、`player.css`
- テスト — `editor/Tests/TutorialTests.cs`、`editor/WinForms/EditorSmoke.cs`、`tests/player.test.js`、`tests/tutorial-browser.js`
- 版情報・説明 — `editor/Directory.Build.props`、`package.json`、`README.md`、`editor/README.md`、`player/README.md`、本報告と画像

## テスト結果

- Releaseビルド成功（警告0、エラー0）。C# 68/68件、JavaScript 35/35件合格。依頼時の66件・33件を含む現行スイートを実行しました。
- WinFormsチュートリアルではコース選択、ガイドと枠の表示、縮小後の対象保持、戻る・スキップ、教材の再読込、操作結果による進行、再開、47ノートの出力を確認しました。
- 通常編集のスモーク試験では手動入力、再生・一時停止・再開、音源比較、出力とプロジェクト復元を確認しました。
- Chromeではキーの変更・復元・初期化、練習3段階、MISS後の再試行、出力した譜面の演奏・一時停止・ログ保存を確認しました。保存したログをWinFormsに戻し、コースの修了判定も確認しました。

複数のDPI設定をまたぐ実機でのウィンドウ移動と、タッチ端末実機での入力は未確認です。半透明の暗幕と先読み用の点線枠は実装していません。

## スクリーンショット

- [コース選択画面](screenshots/tutorial-menu.png)
- [小型ガイド](screenshots/tutorial-guide.png)
- [強調表示付き編集画面](screenshots/tutorial-highlighted-editor.png)
- [WinFormsキー設定](screenshots/key-settings.png)
- [Webプレイヤーの一時停止画面](screenshots/web-player.png)
- [Webキー設定](screenshots/web-key-settings.png)
