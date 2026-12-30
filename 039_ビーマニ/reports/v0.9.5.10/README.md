# Windows Editor v0.9.5.10 — REALTIME ASSIGNMENT USABILITY

[操作動画](assign/assignment.mp4) ／ [左右比較](assign/review.png) ／ [確認ダイアログ](assign/confirmation.png) ／ [採用後の残件](assign/remaining.png) ／ [編集画面](assign/all-applied.png)

## 操作

「リアルタイム譜面割当」で「停止して比較」を押すと、下部の「ホイールのスクロール方向」で向きを選べます。下回転で標準は曲末、反転は曲頭へ移動します。左右の譜面は同じ表示位置を参照します。1ノッチで原曲の250 ms分を移動し、再生位置や時刻補正には影響しません。選択は通常終了時に %LOCALAPPDATA%/RhythmAudioLab/ui-settings.json の ReverseAssignmentWheel へ保存します。旧設定の既定値は標準です。

通常の縦型譜面と割当の再生速度は共通で、0.25／0.30／0.40／0.50／0.75／1.00／1.25／1.50倍です。音程維持と区間ループを組み合わせられます。

| 採用操作 | 対象 |
|---|---|
| 安全な変更を一括採用 | 未編集・保留で一意に対応し、競合しない候補 |
| 仮割当をすべて採用 | 安全な変更、既存編集への変更、個別に確定した近接・競合入力 |
| 選択したものを採用 | チェックした候補だけ |

全件採用は安全・既存編集についてチェックにかかわらず反映します。一部だけ反映するときは「選択したものを採用」を使います。近接候補は下部の候補欄から選択し「採用する」をオンにします。同じ候補に複数の入力がある場合は譜面上で順にクリックするか「前の入力」「次の入力」で目的のKEYを選び、「採用する」をオンにします。同じ候補で最後に選んだ入力だけが対象です。

全件採用の確認画面で件数と除外理由を確認します。「未反映の入力を確認」で対象へ戻れます。反映可能な変更がなくても内訳を確認できます。対応候補なし、使用中の同時刻・同一KEY、既に同じKEYなどは無理に反映しません。確定は1回のUndo単位です。競合解決に伴う同一候補の別入力は取り下げ、その他の未解決入力は比較画面に残します。仮入力は割当画面内の作業データです。画面を閉じて破棄した入力は保存されません。

## 「入力34件・安全0件」の調査

従来は「採用候補」だけを安全判定に数えます。対応していても、編集済み・採用済み・除外済み・近接・競合なら安全件数に含まれません。対応候補がない場合も同じです。既定の許容差100 msと、距離差25 ms以内を近接とする判定は維持しました。ユーザーの当時の仮入力、対象設定、候補との対応記録がないため、元の34件の内訳は特定できません。

内蔵デモで意図的に作った[34入力の例](assign/zero-safe.png)では、安全0、既存編集4、近接1、競合4、候補なし25、その他不可0です。競合は候補数ではなく入力数です。[近接1件と競合1件を選択](assign/resolved.png)して6件を反映しました。既存5件のKEY変更と新規採用1件です。競合の別入力1件を取り下げ、残り27件は競合2件と候補なし25件でした。

## 限定試験

- [速度ログ](speed/check.txt) ／ [速度選択](speed/speed.png) ／ [ループ](speed/loop.png)。48 kHz、1秒、440 Hzの検証信号で8速度×音程維持ON/OFFを測定しました。
- [割当ログ](assign/check.txt) ／ [仮割当](assign/input.png) ／ [高さ変更](assign/height.png) ／ [小型](assign/compact.png) ／ [拡大](assign/large-text.png)。

|設定|出力フレーム数|出力長|推定周波数 ON／OFF|Windows出力位置の速度比 ON／OFF|音程維持時の過渡信号のずれ（原曲換算）|
|---|---:|---:|---:|---:|---:|
|0.30倍|160,000|3.333秒|438.30／132 Hz|0.300／0.300|−15.56 ms|
|0.40倍|120,000|2.500秒|438.40／176 Hz|0.400／0.400|−9.62 ms|

両速度×音程維持2条件で、一時停止・再開、各3周、シーク、通常速度への復帰を確認。初回の連続試験では条件間で試験側のループ指定が外れたため、各条件で明示して再試験しました。speed/arrange-error.txt は修正前の試験記録です。既存の音程維持処理による過渡音のずれと、出力時計に基づく入力時刻の検証は別です。

0.30倍でD/F/A/S/G/SpaceをWindowsのメッセージで入力し、目標原曲位置との差は+1.10～+11.12 msでした。0.40倍で割当ループ2周とテイクのやり直しを確認しました。左右の同期、ホイール両方向、設定JSON再読込、タイミング線45／60／90%、安全採用対象、重複拒否、全件採用の確認画面でキャンセルと確定、1操作のUndo／Redo、テスト用プロジェクト保存・再読込に成功しました。確定前の仮入力や選択はキャンセルで維持されました。

730×560のボタン折り返し、150%相当のコントロール・フォント拡大を確認しました。実際のWindowsのDPI切替、物理キー操作やヘッドホンでの遅延・聴感は未確認です。動画は試験中の連続画像を11 fpsで再生し、別の34件試験の確認・反映画面を静止画でつないだ約19.5秒の無音映像です。

.NET 10 Releaseは警告・エラー各0件。対象試験は --speed-test と --assign-test です。Windows x64自己完結版の更新後、「音源・譜面編集を起動.cmd」から editor/publish/win-x64/RhythmAudioLab.Editor.exe が起動し、タイトルが RHYTHM AUDIO LAB v0.9.5.10 | 音源・譜面編集 であることを確認しました。

## 変更ファイル

- editor/Directory.Build.props、editor/Core/WorkspaceSettings.cs
- editor/WinForms/EditorWorkspace.cs、EditingStream.cs、EditorVerticalChart.cs
- editor/WinForms/AssignmentWindow.cs、AssignmentRoll.cs、AssignmentDraft.cs、AssignmentComparison.cs、AssignmentBatch.cs、AssignmentPlan.cs
- editor/WinForms/EditorSpeedSmoke.cs、EditorAssignmentSmoke.cs、EditorBatchSmoke.cs
- README.md、editor/README.md、reports/v0.9.5.10/ 以下の記録
