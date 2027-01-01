# Windows Editor v0.9.5.14 — NOTE ADOPTION FIX

## 提案採用

旧版の ChartAssist.Adopt は、既存分を含む譜面が2,000件超または切り抜きフレーム合計が原曲レート×90超なら、候補の状態を更新する前に同じメッセージで停止していました。重なる区間も各クリップが個別にPCMを持つので加算されます。提案生成は独立しており、提案数だけでは失敗理由を断定できません。

検証用の44.1kHzステレオ信号と860候補に対し「多め」の提案処理で731件を選びました。1件200msで計146.2秒、旧条件で件数は適合し総尺のみ超過。今回の結果は[採用731、保留129、除外0](verified/adopted.png)。ユーザー実曲のクリップ長・他音源の既存件数は未確認です。

- 採用前に予定数、反映後の件数、総尺、キー音容量と可否を表示します。失敗時は理由と未採用件数を表示します。超過時は対象を選び直しF5で採用できます。自動で一部を省略しません。
- 90秒は実行上の固定要件ではありません。2,000件の制限は維持し、キー音の32bit浮動小数点PCMを合計160MiB以内に制限します。44.1kHzステレオなら約475.54秒です。旧版が許可した最大形式192kHzステレオ90秒分（約132MiB）を収めながら、16GB環境で1世代分を約1%以内に抑える設計です。メモリ全体の上限や実測値ではありません。原曲、分離音源、再構成用の作業領域は別途必要です。
- 提案・F5・リアルタイム割当・切り出しからの採用は共通の ChartAssist.Adopt を使用します。再構成、長さ変更、自動作成にも同じ容量基準を使用します。Web側の別の容量制限は維持しています。

## 分割音B

旧版は未割当のBを候補として保存しますが、レーン0のままではゲーム譜面への採用対象に入らずF5も拒否されていました。新規のBはKEY指定で採用予定になります。「音Bを採用」「保留」「追加を取り消す」を選べます。保留を明示した場合はKEYを選び直しても保留を維持します。追加取消では分割元も元に戻ります。SCRATCHは手動指定のみです。

旧版で保存済みの未配置Bも「切り出し編集」から対象を選び、KEYを指定して「音Bを採用」→「変更をまとめて反映」で確定できます。[旧状態からの復旧](verified/recovered.png)で採用1・保留860から採用2・保留859へ更新し、音Aは同一でした。新規手動追加も同じ操作が可能です。[操作画面](split/key.png) ／ [確認画面](split/confirm.png)

## 限定試験

- [提案・復旧ログ](verified/check.txt)　100件20秒の事前検証、2,001件の件数判定、731件584.8秒で全件未採用を確認。146.2秒の条件でキー音PCMは49.19MiB。全731件に信号がありオート再構成最大絶対誤差は0.000001未満。Undo、Redo、保存再読込、ZIPの731ノートと731キー音の検証に成功しました。
- [分割ログ](split/check.txt)　KEY1～5とSCRATCHの採用・保留を反映前の計画で照合。KEY3のBと手動追加SCRATCHを実際に確定。A/BのF11、3音のPCM照合、Undo／Redo、保存・再読込、ZIP、再解析の保護を確認。両試験のWAVハッシュは不変です。
- Releaseビルドは警告・エラー0件。Windows x64配布版を通常の editor/publish/win-x64 に更新し、音源・譜面編集を起動.cmd から[起動確認](launch.txt)しました。
- 実曲・ヘッドホン聴感、ブラウザ演奏、リアルタイム割当の実入力は今回の限定試験には含みません。Web Playerは変更していません。

## 変更ファイル

editor/Core の ClipCapacity.cs（新規）、ChartAssist.cs、ChartBuilder.cs、Reconstruction.cs、TailAnalysis.cs。editor/WinForms の EditorChartAssist.cs、EditorVerticalChart.cs、EditorSplit.cs、EditorClipPanel.cs、EditorClipBatch.cs、EditorAdoptionSmoke.cs（新規）、EditorSplitSmoke.cs、Program.cs。editor/Directory.Build.props、editor/README.md、検証成果物およびWindows x64配布版。
