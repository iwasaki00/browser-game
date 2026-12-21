# RHYTHM AUDIO LAB v0.9.4.5 — SONG LENGTH & FADE EDITOR

## 曲尺の指定と確認

1. 「音源・譜面編集を起動.cmd」から原曲を開き、音源管理・発音解析の「ゲーム用の曲尺を調整」を押す。波形上のマーカーをドラッグするか、開始と終了を秒数で入力する。
2. フェードインとアウトを個別にオンにし、秒数と共通カーブを選ぶ。「開始付近 5 秒」「終了付近 5 秒」で「原曲を試聴」と「調整後を試聴」を比べる。どちらも同位置の原曲を使う。
3. 「この曲尺を使用」で反映する。縦型譜面の全列で開始線・終了線と暗くなった範囲外を確認する。Ctrl＋Z／Ctrl＋Yで変更を取り消し・再適用できる。「曲全体に戻す」を反映すればフェードも解除できる。
4. Windowsの「テストプレイ」で使用範囲全体、現在の表示範囲、指定位置からのいずれかを選ぶ。後二つは対象範囲やマーカーがゲーム区間に重なる場合に利用できる。手動モードでアドリブ演奏をオンにして最初の割り当ても確認する。
5. 編集用にはCtrl＋Sでプロジェクトを保存する。「Webプレイ用に書き出し」は現在の区間が対象。複数区間を含む連続再生では、詳細編集の「区間一覧」から「全曲プレイ用に書き出し」を使う。

## 音声と位置

- 編集JSON v2／v3に原曲サンプル単位の任意項目 `GameLength` を追加。指定がない場合は全長・フェードなし。v3はプロジェクトに1組だけ保持する。元WAVや編集ノートを書き換えない。
- 開始を含み、終了を含まない。区間内の判定位置に区間の原曲開始位置を加え、ゲーム開始位置を引く。単独の区間パッケージでは、区間とゲーム範囲が重なる先頭が0になる。判定・切り抜き・発音の差を保持し、端では同じサンプル数だけキー音と参照範囲を詰める。共通部分が取れないときは調整を案内する。
- 原曲と既存の位置補正・リサンプリング済みの分離音声を同じ時間軸で処理する。カーブは直線、緩やか（三次補間）、急（二乗）の3種類。両端のフェードの合計は使用時間以内。背景はフェード後の原曲から発音予定位置でフェード済みキー音を引いて作る。オートは同じキー音を同じ位置へ足す。範囲外のノートを背景から引かない。
- song.json v2／v3には必要時のみ `gameLength` と `initialKeys` を添付。開始前の各レーンの最終割り当てはアドリブ用に保持し、採点・オートから外す。手動入力時は実際の発音区間がさらに静かになる分だけ減衰させる。すでに減衰したキー音の増幅は行わない。Webの補正は最大256点の補間。旧プレイヤーではこの追加補正と開始前の割り当てを利用できない。
- 全曲用は既存のブロック読み込みを維持し、途中の未編集区間も同じカーブで処理する。編集区間同士の重なりは従来どおり全曲出力を止める。区間ごとの一括出力ではゲーム範囲内に採用ノートのある区間だけを出力する。従来の編集用WAV出力は曲尺を反映しない。

## LazySong の4音源検証

ローカルの検証専用プロジェクトで原曲44,100 Hzステレオ、3,703,380フレームを使用。Drums 281、Bass 169、Vocals 215、Other 239の計904候補。BPM 120は試験用の仮設定。

- 4パートから各2件以上、計14件を採用。原曲の10～75秒（441,000～3,307,500フレーム）を指定。ゲーム用は65秒、2,866,500フレーム。フェードイン0.5秒、アウト3秒、緩やかなカーブ。13件をゲームで判定し、開始前の1件はアドリブ用に引き継いだ。
- 検証用に25秒に判定を揃えた4音はゲームの15秒に対応。KEY1に2件、KEY4とSCRATCHに各1件。手動入力を模した3キーで同じフレームに4音を予約し、先頭1,024フレームの出力を背景と4つのキー音の和と照合した。オートでは切り抜き位置の違いを保ち、4件の判定を確認した。
- 使用範囲全体、表示範囲（ゲーム13秒～）、指定位置（同14秒～）を確認。試聴を変更前後で開始し、曲尺の取り消しと再適用、保存、再読込、譜面に戻る操作で元のノートが変化しないことを確認した。

| フェード後の原曲との比較 | 最大絶対誤差 | RMS誤差 | クリッピング |
|---|---:|---:|---:|
| 内部の浮動小数点オート | 1.49×10⁻⁸ | 4.81×10⁻¹¹ | 0 |
| PCM16書き出し後の再構成 | 3.052×10⁻⁵ | 9.877×10⁻⁷ | 0 |
| Chrome / Edge のオフライン再構成 | 3.052×10⁻⁵ | 9.877×10⁻⁷ | 0 |

共通出力ゲインは1、ピークは約0.2483。曲尺未指定で旧版と同じ4ノートを再出力し、原曲・背景・オート・キー音4本の全7本のWAVがバイト単位で一致した。

## 描画計測

音源列の幅を変える際は波形の行ごとの振幅を再利用し、密集候補のグループを作り直さず件数表示の横位置を更新する。描画キャッシュには乗算済みアルファのビットマップを使用。

旧版と新版のWindows x64配布EXEで同一の音源別編集試験を順番に実行。スクロールは1/32秒ずつ表示開始位置を変え、更新を60回行った平均。列切り替えは4列の操作開始からアニメーション完了確認までの平均。

| 項目 | [v0.9.4.4](../../editor/.artifacts/length-interactive-0.9.4.4/perf.json) | [v0.9.4.5](../../editor/.artifacts/length-interactive-0.9.4.5/perf.json) |
|---|---:|---:|
| 239候補、923×813 | 16.75 ms | 26.05 ms |
| 904候補、963×813 | 20.58 ms | 23.06 ms |
| 4列の切り替え平均 | 267.8 ms | 251.6 ms |
| 再生＋追従＋列切り替えの試験全体 | 2,434 ms | 2,198 ms |

列切り替えの所要時間は短縮したが、スクロールは今回の比較で遅くなった。以前の旧版の904候補は36.68 ms。曲尺の範囲表示を含む新版の別計測も[18.52～25.16 ms](../../editor/.artifacts/v945c/scroll.json)と[41.67～46.56 ms](../../editor/.artifacts/v945d/scroll.json)でばらつきが大きい。安定した高速化や60 fpsは未確認。非表示ウィンドウでの試行は両版ともF11が受理されず中断したため、上表には画面を表示してF11試聴・保存まで通った試験を使用した。

## テストと配布

- .NET 10 Releaseビルド成功、警告・エラー0。C# 145/145、JavaScript 42/42。48 kHzの原曲と44.1 kHzの分離WAVを使った複数区間の保存・復元、全曲と区間別の出力、フェード、境界の短縮も検証した。
- WinFormsの曲尺試験23項目。開発中に従来の音源別編集・復元、チュートリアル、テストプレイ、縦譜面、採用表示、右クリック、画面配置・復元、アドリブの10シナリオを実行。配布版でも[4音源の画面操作](../../editor/.artifacts/length-interactive-0.9.4.5/sources-test.json)を再確認した。
- Windows Chrome 159とEdge 159でWinForms出力の読込、背景・オート・手動、停止・再開・リトライ、中断、同時入力、スワイプ、ログを確認した。65秒全体のPCM比較にはオフラインレンダリングを使用した。全区間を人が通して遊んだ試験、実機での聴感評価、iPhone Safariは未確認。
- Windows x64自己完結版を更新。起動CMDから配布先のEXEと v0.9.4.5 のタイトルを確認。旧版は publish 内の win-x64.previous- で始まるフォルダに保持した。

## 画面と検証ログ

検証用WAV・画像・ログはこのPCの `editor/.artifacts` に保存した。Gitの追跡対象外。

[曲尺設定](../../editor/.artifacts/v945d/length.png) ／ [開始線](../../editor/.artifacts/v945d/start.png) ／ [終了線](../../editor/.artifacts/v945d/end.png) ／ [統合譜面](../../editor/.artifacts/v945d/combined.png) ／ [Windowsテストプレイ](../../editor/.artifacts/v945d/practice.png) ／ [Chrome](../../editor/.artifacts/v945c/web/chrome-player.png) ／ [Edge](../../editor/.artifacts/v945c/web/edge-player.png)

[内部・PCM16比較](../../editor/.artifacts/v945d/export.json) ／ [旧版とのWAV照合](../../editor/.artifacts/v945d/equal.txt) ／ [ブラウザ試験用と最終出力の照合](../../editor/.artifacts/v945d/browser-package.txt) ／ [WinForms曲尺](../../editor/.artifacts/v945d/length-checks.json) ／ [既存画面](../../editor/.artifacts/v945/winforms.txt) ／ [C#](../../editor/.artifacts/v945d/core.txt) ／ [JavaScript](../../editor/.artifacts/v945d/js.txt) ／ [ブラウザ](../../editor/.artifacts/v945c/browser.txt) ／ [起動確認](../../editor/.artifacts/v945d/launch.txt)

## 変更ファイル

- editor/Core の GameLength.cs、AudioTrack.cs、Reconstruction.cs、Practice.cs、PracticeSong.cs、PlayerPackage.cs、ChartExport.cs、FullSong.cs、SectionExport.cs、SectionProject.cs、ListeningStudy.cs、WebReplay.cs。
- editor/WinForms の EditorLength.cs、LengthWave.cs、EditorLengthSmoke.cs、AudioOutput.cs、EditorForm.cs、EditorDesign.cs、EditorLayout.cs、EditorChartAssist.cs、EditorPractice.cs、EditorFullSong.cs、EditorSections.cs、EditorStudy.cs、EditorTutorialWorkspace.cs、EditorVerticalChart.cs、VerticalChartSources.cs、VerticalChartView.cs、Program.cs。
- player/index.html、player/song.js、player/game.js、player/audio.js。試験は editor/Tests/GameLengthTests.cs、editor/Tests/Program.cs、tests/game-length.test.js。版表示と文書は editor/Directory.Build.props、package.json、README.md、editor/README.md、本レポート。

