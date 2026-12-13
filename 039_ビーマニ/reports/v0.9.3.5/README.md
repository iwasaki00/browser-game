# RHYTHM AUDIO LAB v0.9.3.5 — INTUITIVE UI REDESIGN

## 画面記録

[1920×1080](screenshots/editor-wide.png) ／ [1366×768](screenshots/editor-compact.png) ／ [F10の説明](screenshots/button-help.png) ／ [説明の拡大](screenshots/focus-hint.png) ／ [再生操作](screenshots/transport.png) ／ [ノート編集](screenshots/editing.png) ／ [縦型譜面と選択音](screenshots/chart-inspector.png) ／ [チュートリアル](screenshots/vertical-tutorial.png)

## 使い方と設計

かんたん編集の左端に、曲を開く、分離音源を追加、候補を解析、採用・除外を編集、Webへ書き出しの5工程を配置した。番号を押すと既存の操作欄へ移動する。未準備の工程を選ぶと先に必要な操作を案内する。曲の選択や書き出しの確定は利用者が行う。チェックは読み込んだ曲、整列できた分離音源、候補、ノート、現在の編集に対するWeb出力成功を基準とする。

参考画像の明暗の対比、番号付き案内、右側の試聴、機能色を採用した。読み込み直後は横波形を使い、解析工程で縦型譜面を開く。左の先頭に再生、その直下に編集を置き、下に音源管理、表示設定、比較・Web書き出しをまとめた。再生キーの割り当ては変えていない。F8は再生・一時停止・再開、F9は停止、F10は目盛りの指定位置から再生。F5、F6、F7は採用、除外、保留。System.Drawingでアイコンを描き、再生・採用は緑、停止・除外は赤、一時停止・保留は暖色、指定位置からの再生は青とした。

主なボタンと入力欄はマウスで説明を表示する。Tab移動や無効ボタンの説明は下のステータス欄に表示する。画像はF10フォーカス時の表示。個別の無効理由を定義していない補助操作には共通の案内が出る。

狭い画面では工程名が短くなり、譜面に使える幅が不足すると右欄を折りたたむ。「右欄を表示」で再表示できる。配置と開閉状態はローカルのui-settings.jsonへ保存する。従来のグループ番号を維持し、新しい表示設定、採用提案、右欄の設定を追加した。下端の保存表示は曲・音源・ノート・候補・曲名・BPMと音源設定の反映状態を目安とし、評価メモなどの全項目の差分を検出する機能は含まない。

## 検証

- Releaseビルドは警告・エラー0。C# 79/79、JavaScript 35/35。
- WinFormsのworkspace、workspace-restore、tutorial、vertical、adopted-focusが成功。最終のヒント表示修正後にworkspaceとworkspace-restoreを再実施。5工程の移動、ボタン画像とヒント、未選択・変更不可の案内、F5〜F10、再生時のボタン位置、開閉・最大化・再起動復元、候補の複数選択、Undo/Redo、保存復元とWeb出力を検証した。
- 84秒・4パートの自作曲で281候補。通常ウィンドウの譜面556×577 pxで100回の描画は平均8.69 ms、最大12.55 ms。再生中の音声クロックと独立にテスト用の位置を与えた描画計測。実機の表示遅延やちらつきの測定ではない。
- 教材は編集画面1枚、ガイド1枚で48候補から47ノートを書き出した。Chrome 159とEdge 159の自動試験で教材と自作譜面を読み込み、3モード、停止・再開、リトライ、中断、同時押し、スワイプ、演奏ログを確認。教材の48 kHzオフライン比較は最大絶対誤差0.00003052、RMS 0.00000410、クリッピング0。
- 1920×1080、1366×768でWinForms画面を保存。125%・150%は表示可能な論理寸法を模した試験に限定。実際のWindows DPI変更、全補助ボタンの手動確認、利用者の実楽曲とヘッドホンでの聴感、クリック数の比較は未実施。参考画像は会話内の画像で、比較用ファイルは作成していない。
- Windows x64自己完結版を更新。「音源・譜面編集を起動.cmd」からeditor/publish/win-x64/RhythmAudioLab.Editor.exeが起動し、タイトルがv0.9.3.5であることを確認。

## 今回の変更ファイル

- README.md、editor/README.md、editor/Directory.Build.props
- editor/Core/WorkspaceSettings.cs、editor/Core/Tutorial.cs
- editor/WinForms/ 内の EditorDesign.cs、EditorHints.cs、EditorLayout.cs、EditorForm.cs、EditorSimpleMode.cs、EditorStudy.cs、EditorChartAssist.cs、EditorCandidateSelection.cs、EditorVerticalChart.cs、VerticalChartView.cs、EditorWorkspace.cs、EditorWorkspaceSmoke.cs、EditorTutorial.cs
- reports/v0.9.3.5/ の本レポートと画像。配布物は従来どおりGit管理外。
