# Windows Editor v0.9.5.11 — WINDOW RESTORE & NOTE AUDITION

[一時停止中の試聴](paused-preview.png) ／ [右側の選択](selected.png) ／ [小型表示](compact.png) ／ [限定試験](check.txt) ／ [配布版の起動](launch.txt)

## 操作

リアルタイム譜面割当で停止中または一時停止中に左右のノートをクリックします。同じ候補IDの両側に水色の破線が付きます。下部に左右の別、候補番号、原曲時刻、元のKEYと仮KEY、状態、音源、試聴可否が出ます。仮入力のない候補も選べます。

ダブルクリックまたは「選択ノートを試聴」で1回再生します。再試聴、別候補の選択、Esc、「試聴停止」、割当再開時に前の試聴を止めます。記録中は試聴できません。停止後の個別採用は「採用する」をチェックします。クリック自体はチェックを変更しません。「仮割当をすべて採用」の安全・既存編集に対する一括処理は従来どおりです。

採用済みならノートIDで生成済みクリップを取得し、それ以外は候補の音源IDで補正済み分離音源を特定します。既存の切り抜き・フェード・音量補正と譜面の音量を使い、試聴専用出力で再生します。KEY変更だけでは音が変わりません。無音、音量ゼロ、音源や切り抜き位置の不整合は理由を表示します。

## 画面復元

%LOCALAPPDATA%/RhythmAudioLab/ui-settings.json の旧項目を維持しました。各画面を閉じると通常時の座標、幅、高さ、DPI、最大化の有無を保存します。最小化はその前の状態を使います。画面外なら主モニターへ戻し、保存時と復元先のDPI比でサイズを調整して作業領域内に収めます。

対象はメイン、割当（左右比較と共通）、自動譜面作成、配置提案、曲尺、複数区間、全曲、分離音源の管理・設定、音の比較、余韻比較、タイミング、品質分析、Web演奏の再現です。画面配置の初期化で保存した配置をリセットできます。

通常譜面と割当それぞれの速度・音程維持、割当の採用済み／除外対象、従来のタイミング線高さとホイール方向、表示秒数、音量、パネル幅などを記録します。割当の初回は譜面の速度・音程設定を引き継ぎます。割当音源と区間は開くたびに現在の譜面から取得します。通常譜面の音源や位置はプロジェクト識別子と範囲を確認して復元します。仮入力や試聴音声はUI設定に含めません。

## 検証範囲

.NET 10 Release 警告0、エラー0。--assign-test で内蔵デモと専用設定を利用しました。メイン・割当を最大化後に最小化し、設定読込で最大化を再現、通常表示の座標とサイズも照合しました。旧JSON、画面外・144 DPI換算、速度と音程、反転と高さ、左右の試聴PCM一致、生成クリップ再利用、音源ID不在・無効範囲、再試聴、停止、再開、チェック分離、競合、一括反映、Undo／Redo、検証用保存・再読込が成功しました。Windows音声出力への非ゼロPCM供給を確認しました。従来の起動CMDで配布先とタイトルを確認しました。

物理モニター着脱や異なるDPI間の実機移動、ヘッドホンでの聴感は未確認です。補助画面すべての開閉試験は実施していません。

## v0.9.5.10からの変更

- editor/Directory.Build.props、editor/Core/WorkspaceSettings.cs、editor/README.md、プロジェクトREADME
- editor/WinForms/ の EditorWindows.cs、EditorWorkspace.cs、EditorHints.cs、AssignmentWindow.cs、AssignmentAudition.cs、AssignmentRoll.cs、AssignmentComparison.cs、AssignmentBatch.cs、EditorNoteAudition.cs
- 保存対象との接続は EditorArrangement.cs、EditorBuilder.cs、EditorChartAssist.cs、EditorFullSong.cs、EditorLength.cs、EditorSections.cs、EditorStemWorkflow.cs、EditorStems.cs、EditorStudy.cs、QualityLabDialog.cs、TailDialog.cs、WebReplayDialog.cs
- 試験は EditorRestoreSmoke.cs、EditorAssignmentSmoke.cs
