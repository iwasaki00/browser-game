# SIMPLE EDIT MODE v0.9.2.2

## 操作

1. 編集ツールを開き、「デモを読み込む」か「原曲WAVを開く」を選びます。
2. 分離済みWAVを登録します。教材のデモには分離音源が含まれています。
3. 分離音源を選び、「ノート候補生成」で解析・試聴・採用します。ノートを選ぶとレーンを変更できます。
4. 原曲・背景・オートを聴き比べます。チュートリアルの体験コースでは手動再演奏とMISSも試せます。
5. Web用に書き出してから「Webプレイヤーを開く」を選び、書き出した曲フォルダを読み込みます。

上部の「編集モード」でいつでも詳細編集に切り替えられます。極性、試聴やトラックの詳細音量、除去率、切り抜き、補正、フェード、数値測定、複数テイク分析は詳細編集から操作できます。両モードは同じ編集状態を使います。かんたん編集で既存ノートのレーンを変更した場合、他のノート設定は保持します。

WinFormsとWebの初期配置は A / S / D / F / G / Space です。「キー設定」でレーンを選び、使用するキーを押して保存します。WinFormsはユーザーごと、WebはブラウザとURLごとに保存します。チュートリアルはそのアプリの現在の配置を表示します。

## 曲頭の検証

従来は通常試聴の開始端で2 ms、A/B/C/D比較の開始端で3 msのフェードを掛けていました。選択範囲が曲頭から始まる場合も先頭サンプルをゼロにしていました。新しい処理では初回の曲頭サンプルを保持し、区間途中からの試聴・ループ境界・比較切り替えにはフェードを残します。譜面データに保存したノートのフェードも尊重します。

メインの試聴と比較では、WinMMデバイスを別スレッドで初期化します。準備できてからデバイスに出すPCMには、現在のバッファ設定に合わせて60 msの無音を前置きします。再生位置・手動判定は、この無音を含まない曲の時間軸で扱います。Webは AudioContext と初期バッファの準備後に開始位置を決め、初回のオート予約では先頭サンプルをトリミングしません。

自作PCM16 WAVで、0・20・100・500 msの発音が初回と再試行のA/B/C/Dに残ることを確認しました。デバイス初期化エラーを注入し、準備中は進行せず、再試行で起動することも確認しました。スピーカーやイヤホンからの実音は測定していません。元の環境でアタック全体が聞こえなかった原因には、デジタルのフェード以外の要因が残る可能性があります。

## 回帰試験

- Releaseビルド成功。C# 68件とJavaScript 35件が合格。
- Windows Formsでかんたん編集・詳細編集の往復、レーンのみの変更、キー登録、チュートリアルからの47ノートのWeb出力を確認。
- Windows Chrome・Edgeでキー変更・復元・初期化、文字入力欄での演奏抑制、練習3段階、読み込み・手動演奏・同時押し・スクラッチのスワイプ、停止・再開・リトライを確認。
- Windows Chrome・Edgeで既存v0.1.1波形検証版を回帰確認。更新したx64配布版は既存の起動CMDから起動。
- iPhone Safariの実機と実出力機器の聴感は未確認。

## 主な変更ファイル

- WinForms UIと進行案内は `EditorSimpleMode.cs`、`EditorKeys.cs`、`EditorLayout.cs`、`EditorForm.cs`、`EditorChartAssist.cs`、`EditorStudy.cs`、`EditorTutorial.cs`。教材の文言は `editor/Core/Tutorial.cs`。
- Windows再生は `Preview.cs`、`ComparePlayback.cs`、`AudioOutput.cs`、`CompareDialog.cs`。
- Webは `player/keys.js`、`main.js`、`game.js`、`audio.js`、`demo.js`、`index.html`、`player.css`。
- 回帰試験は `PlaybackStartTests.cs`、`editor/Tests/Program.cs`、`EditorSmoke.cs`、`player.test.js`、`tutorial-browser.js`、`player-browser.js`、`full-browser.js`。

## スクリーンショット

- [かんたん編集](screenshots/simple-editor.png)
- [詳細編集](screenshots/detailed-editor.png)
- [WinFormsのキー設定](screenshots/key-settings.png)
- [WinFormsのチュートリアル](screenshots/tutorial-guide.png)
- [Webのキー設定](screenshots/Chrome-key-settings.png)
- [Webのチュートリアル](screenshots/Chrome-tutorial.png)
