# RHYTHM AUDIO LAB v0.9.4.4 — MULTI-SOURCE NOTE EDITOR

## 音源を並べて編集する

「音源・譜面編集を起動.cmd」から編集画面を開き、縦型譜面の上の「統合譜面」を「音源別ノート編集」に切り替える。各見出しまたは細い列をクリックすると、その列で6レーンを編集できる。縮小列を押したときは、採用ツール使用中でも音源の切り替えだけを行う。切り替え途中は譜面への入力を止め、見出しからの切り替えは受け付ける。

- 左の登録音源と解析対象を編集列に合わせる。切り替えだけで解析・音声の作り直しは行わない。再生中のトラックは継続する。編集列の音に替えたい場合は停止して「選択音源を再生」を押す。
- 見出しの右クリックで左右に並び替えられる。色は音源の分類、塗りつぶし・枠・破線は採用・保留・除外を表す。縮小列の数はフィルター前の検出件数。クリックした候補の判定位置を横断する点線で別の音源と比較する。
- Ctrl・Shift・矩形選択、右クリック、F5～F7とF11を編集中の音源に限定する。音源を切り替えると選択を解除する。採用済みのノートを左右にドラッグするとレーンを変更できる。Alt＋ドラッグで判定位置を調整できる。切り抜き開始位置は維持する。
- 「統合譜面」では各音源の採用ノートと従来の対象候補を確認できる。音源が未指定の手動ノートは音源別の「原曲・未分類」列から統合譜面に戻って編集する。
- 「テストプレイ」にはすべての音源の採用ノートが入る。表示範囲を選んだ場合は該当時間内に限る。アドリブ演奏も従来どおり使用できる。
- 画面設定に表示方式・選択ID・並び順・アニメーション設定を保存する。前回の音源が存在しない場合は登録済み音源に切り替える。旧画面設定では統合譜面が初期表示。プロジェクトとWeb出力のデータ形式は変更していない。

## 実画面

| 画面 | ローカル画像 |
|---|---|
| 未解析・4列 | [解析前](../../editor/.artifacts/v944d/unanalysed.png) ／ [1366×768](../../editor/.artifacts/v944d/four.png) |
| 編集する音源を変更 | [Drums](../../editor/.artifacts/v944d/Drums.png) ／ [Bass](../../editor/.artifacts/v944d/Bass.png) ／ [Vocals](../../editor/.artifacts/v944d/Vocals.png) ／ [Other](../../editor/.artifacts/v944d/Other.png) |
| 同一区間の表示比較 | [統合譜面](../../editor/.artifacts/v944d/combined.png) ／ [音源別](../../editor/.artifacts/v944d/Bass.png) |
| 編集から演奏へ | [テストプレイ](../../editor/.artifacts/v944d/practice.png) |
| 伸縮の様子 | [MP4](../../editor/.artifacts/v944d/source-switch.mp4) 。実画面の連続キャプチャ25枚を10fpsで再生する無音動画。実時間の計測には下表を使用する。 |

## LazySongでの確認

元WAVを参照して独立した試験用プロジェクトを新規作成した。44.1 kHz、ステレオ、3,703,380フレームの全区間を、WAV直接登録時の既定条件で解析した。BPM欄の120は新規作成時の値で、実曲のテンポを確定したものではない。

| 分離WAV | 候補数 | 伸縮時間 | クリックから試験側で完了を確認するまで | 譜面の再描画 |
|---|---:|---:|---:|---:|
| Drums | 281 | 215 ms | 267 ms | 6回 |
| Bass | 169 | 215 ms | 337 ms | 7回 |
| Vocals | 215 | 222 ms | 284 ms | 9回 |
| Other | 239 | 202 ms | 259 ms | 9回 |

4列とも同一のサンプル位置を同じY座標に変換する。時間軸、拍、再生線、指定位置、追従に共通の描画面を使い、列幅のみを200 msの3次イージングで補間する。連続切り替え時には直前に描いた幅を新しい起点にする。1920×1080では時刻目盛りを除く幅の60%を選択列に、残る3列に約13.3%ずつを配分した。1366×768での譜面描画面は556×501 px。「譜面集中」「右欄を隠す」も利用できる。

[測定データ](../../editor/.artifacts/v944d/perf.json) はWinForms試験環境での観測値。60回のスクロール更新は239候補の統合譜面で平均32.3 ms、904候補の音源別で36.7 ms。再生追従・発光・4回の連続切替中は3.05秒で70回の譜面再描画を記録した。描画面の更新回数はディスプレイの実測fpsとは異なる。60fpsの安定動作は未達。重いときは「切替アニメーション」を外す。

23秒から8秒間を表示し、各パートから1件ずつ採用した。Bassの移動、時刻変更と復元、絞り込み、ショートカット試聴、テストプレイからの復帰を確認。再生中も音声クロックが進み同じ音源の発光が継続した。デジタル出力の確認に限り、実際の音切れやユーザー機器の聴感は未評価。

[再起動後の復元](../../editor/.artifacts/v944d/sources-restore-test.json) では904候補・採用4件、列順、Bass選択、表示7秒、開始1秒、アニメーションOFFを確認。[Web出力](../../editor/.artifacts/v944d/export.json) のPCM16オート再構成と原曲の最大絶対誤差は0.000030518、RMSは約0.0000000673、クリッピング0。[Webの読込・判定試験](../../editor/.artifacts/v944d/player.json) はNode.jsからプレイヤーの本体コードでsong.json v2と7本のWAVを読み込み、背景と4件のキー音を予約するデータを確認した。4件とも通常判定で合計4000点。ブラウザ実機の発音試験は今回行っていない。

## 試験・変更箇所

- [C# 139/139](../../editor/.artifacts/v944/core.txt) ／ [JavaScript 39/39](../../editor/.artifacts/v944/js.txt) ／ [音源別操作試験](../../editor/.artifacts/v944d/sources-test.json) ／ [既存画面回帰](../../editor/.artifacts/v944/winforms.txt)
- 音源別試験は editor/WinForms を作業ディレクトリにし、Release版に --sources-test と未使用の試験用ディレクトリを指定する。次に --sources-restore-test で同じディレクトリを指定する。参照メディアと試験成果物はローカル限定。
- 追加ファイルは editor/Core/SourceColumns.cs、editor/WinForms の VerticalChartSources.cs、EditorSourceView.cs、EditorSourcesSmoke.cs、editor/Tests/SourceColumnTests.cs。
- 更新ファイルは editor/Core/WorkspaceSettings.cs、editor/WinForms の VerticalChartView.cs、EditorVerticalChart.cs、EditorCandidateSelection.cs、EditorChartAssist.cs、EditorNoteMenu.cs、EditorStems.cs、EditorWorkspace.cs、Program.cs、editor/Tests/Program.cs、editor/Directory.Build.props、package.json、README.md、editor/README.md、本報告書。

## 最終ビルドと画面配置の再試験

Releaseビルドは警告・エラーともに0件。既存の画面試験8種類は最終的にすべて成功した。初回の画面配置試験では1366×768の150%相当で譜面の高さが209 pxに縮み、後続の復元試験に必要な設定も保存されなかった。表示領域が論理高さ600 px未満で操作パネルが開いている場合は、切替欄を左の候補操作欄へ移すように修正した。既存の判定条件を保ったまま125%・150%相当の配置と再起動後の復元を再試験し、両方成功した。[復元結果](../../editor/.artifacts/v944e-workspace-test/workspace-restored.json)

Windows x64自己完結版を更新。従来の「音源・譜面編集を起動.cmd」から配布先のEXEが起動し、ウィンドウ名に v0.9.4.4 が表示された。[起動記録](../../editor/.artifacts/v944/launch.txt)
