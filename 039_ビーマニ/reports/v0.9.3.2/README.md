# RHYTHM AUDIO LAB v0.9.3.2 — 編集操作と選択音源の発音表示

[登録解除の確認](screenshots/stem-removal-confirm.png) · [再生中の発光](screenshots/stem-candidate-glow.png) · [F5〜F7の操作案内](screenshots/function-keys.png) · [一括採用後](screenshots/function-keys-adopted.png)

発光の連続画像は [最初の発光](screenshots/stem-candidate-glow.png)、[減衰後](screenshots/stem-candidate-faded.png)、[次の発音候補](screenshots/stem-candidate-next.png) の順です。

## 登録解除

左の「登録音源を削除」で、音源名と全区間の候補・参照ノート件数、グループ内の採用状態、背景生成の設定を確認できます。明示割当、同じグループの採用音源、既定音源、候補と譜面ノートの紐付けを確認します。参照ノートがあれば解除を止めます。同じグループに比較用音源があれば、切り替わる採用音源名も確認画面に表示します。

解除時は共通音源一覧と区間ごとの設定、関連する候補・解析履歴を更新します。原曲が開いている場合は、変更前の編集設定を `%LOCALAPPDATA%\RhythmAudioLab\Backups` に保存します。復元には詳細編集の「設定を開く」を使います。バックアップにはWAVへの参照を保存します。評価記録は当時の比較条件を残します。

## 発光と候補編集

Windowsの出力サンプル位置を使い、選択中の音源と補正値が一致する発音候補を約150 msかけて減衰する水色の輪郭で描きます。音声の再生位置が候補の検出サンプルに到達したときに点灯します。補正後の音源は編集区間のサンプル位置を使用し、元WAVはサンプルレート変換と位置補正を経て同じ時間軸へ写します。複数区間で部分読み込みした元WAVでは、読み込み窓の先頭位置も加味します。発光と選択、状態色、再生追従は独立しています。

選択音源の再生中は「秒へ移動」で音声も移動します。「表示範囲をループ」中は、移動先の表示範囲からループを再開します。

F5＝採用、F6＝除外、F7＝保留。選択した候補について、画面のボタンと同じ確認・件数更新・Undo/Redoを使います。文字・数値入力、モーダル画面、キーの長押しによる連続変更を抑止します。採用・除外などで譜面を再構成するときは、一旦再生が停止します。

## 検証

| 項目 | 結果 |
| --- | --- |
| C# / JavaScript | 75/75件 / 35/35件 |
| Releaseビルド | エラー・警告ともに0件 |
| WinForms実画面 | 84秒の自作WAV・4パートで候補281件。発光、停止・一時停止、シーク・ループ、音源切替、F5〜F7、複数選択、Undo/Redo、確認ダイアログ、登録解除後の保存・復元、Web出力を確認 |
| チュートリアル | 「はじめての譜面作成」で解析、採用、書き出しまで確認 |
| 描画測定 | 281候補のスクロール描画は平均9.53 ms、2,000候補は平均8.63 ms。同2,000候補で発光の更新は平均0.17 ms。発光更新による譜面キャッシュ再描画は0回 |
| 再構成 | 84秒自作曲の最大絶対誤差は内部PCMで 1.86 × 10⁻⁹、書き出し再読込で 3.05 × 10⁻⁵。クリッピング0 |
| Windows Chrome・Edge | WinForms出力の読込、各再生モード、一時停止・再開、同時押し・スクラッチ、ログ書き出し成功 |
| Windows x64配布 | 自己完結版を更新し、従来の「音源・譜面編集を起動.cmd」からv0.9.3.2を起動確認 |

実際のUVR分離曲の聴感、スピーカーやBluetooth機器での音と発光の見え方は実機確認待ちです。

## 変更ファイル

- 音源・候補の処理は `editor/Core/{StemRemoval,CandidatePlayback,StemLibrary,SectionAudio,Tutorial}.cs`
- 編集画面は `editor/WinForms/{EditorStems,EditorLayout,EditorForm,EditorChartAssist,EditorCandidateSelection,EditorVerticalChart,VerticalChartView,EditorNoteAudition,EditorTutorial}.cs`
- 回帰試験は `editor/Tests/{EditingWorkflowTests,Program}.cs` と `editor/WinForms/EditorVerticalSmoke.cs`
- バージョンは `editor/Directory.Build.props`、操作案内は `README.md` と `editor/README.md`
