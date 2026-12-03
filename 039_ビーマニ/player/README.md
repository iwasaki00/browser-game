# RHYTHM AUDIO LAB PLAYER v0.6.0

Windows Formsの編集データを読み込み、背景音とキー音を同じWeb Audioクロックで再生します。ローカルフォルダのファイルをブラウザ内で処理します。

## 起動と演奏

1. 原曲と分離済みWAVを編集ツールで開き、ノートに音源を割り当て、「Webプレイ用に書き出し」を押します。編集ツールは `editor` フォルダの `./dev.ps1 -Task run` で起動できます。
2. `039_ビーマニ` フォルダで `npm run start:player` を実行し、表示された `http://127.0.0.1:8080/player/` を開きます。リポジトリのゲーム一覧では「039 RHYTHM AUDIO LAB」から開けます。
3. 曲フォルダ、曲ZIP、自作の10秒デモから選びます。「曲ファイルをまとめて選ぶ」ではJSONと参照されるPCM16 WAVを一度に選びます。この場合、WAVのファイル名は一意である必要があります。
4. Aは背景のみ、Bはオート、Cは手動です。開始・一時停止・再開・停止・リトライに対応します。Windowsの初期キーは A/S/D/J/K と Space です。スマートフォンは横画面で鍵盤をタップし、SCR領域を20 CSS px以上スワイプします。同じ判定フレームにある同一レーンの音は一度の操作で重ねて鳴ります。
5. 手動演奏を一時停止または終了し、「入力ログを保存」でJSONを取得します。演奏に使った曲を展開したフォルダとJSONを、WinFormsの「Web演奏ログを開く」で指定します。新しい演奏を始めると現在のログは入れ替わります。

「演奏分析デモ（30秒）」には、BPM 120の単発・連続・同時押し・スクラッチが86ノートあります。「分析デモのZIPを保存」で同じ曲のパッケージを取得できます。WinFormsで演奏を比較する場合は、ZIPを展開し、「演奏品質を比較」から別々に保存した2〜8テイクと展開先を選びます。

## タイミング調整

「曲・再生設定」から「タイミング調整」を開きます。表示位置と入力判定を、それぞれ −250〜+250 ms で設定できます。表示位置を +35 ms にすると、ノート位置を音声クロックの35 ms先で描画します。入力判定を +12 ms にすると入力イベントの曲内位置を12 ms早めて判定します。音声の予約位置には補正を適用せず、手動の演奏音は入力を処理した時点に合わせて鳴ります。

「試験音を鳴らす」では、最初の高い2音を聞いてから、低い音ごとにSpaceまたは画面の「拍に合わせて押す」を使います。有効な5入力以上から、補正前の誤差中央値と現在の補正後の値を表示します。候補を適用した後も数値を編集できます。iPhone本体、有線・Bluetoothイヤホン、Windowsスピーカー・ヘッドホンのプロファイルは補正0 msから始まります。設定名は利用者が選び、試験結果・評価日時・メモを保存できます。保存先はブラウザと接続元URLごとです。試験音で測るのは入力の傾向です。Bluetoothの実際の発音はブラウザと出力機器の遅延の影響を受けます。

## 曲パッケージ

`song.json` は `format: "rhythm-audio-lab-song"`、`version: 2` です。曲名、BPM、サンプルレート、チャンネル数、曲長 `durationSamples`、符号付き `chartOffsetSamples`、背景WAVと比較用オートWAVへの相対参照を持ちます。出力時は `chartOffsetSamples = 0` です。非ゼロ値は判定とオート発音の両方に加算されます。背景の時刻原点は0です。

| フィールド | 意味 |
| --- | --- |
| `notes[].id`, `lane` | ノートID、1〜5がKEY1〜KEY5、6がSCRATCH |
| `judgeSample`, `playbackSample` | 判定位置とオート発音位置のサンプル番号 |
| `keySoundId` | `keySounds[]` のID。キー音WAVの相対パスとフレーム数を解決 |
| `sliceStartSample`, `sliceLengthSamples`, `gain` | キー音WAV内の読込範囲と再生ゲイン |
| `sourceCutStartSample`, `sourceCutLengthSamples` | 編集時の原曲基準の切り抜き。キー音WAV内の位置とは独立 |
| `sourceId`, `resolvedSourceId` | 割り当て元と実際に採用した分離音源のID |

互換出力の `chart.json` v1 は従来の `startSample` を発音位置、`noteStartSample` を判定位置に変換します。判定位置を持たない旧データは `startSample` を両方に使います。両JSONがあれば v2 を読みます。v0.5で書き出したv2には `original` があり、原曲のPCM16 WAVも内容照合に含まれます。

ZIPはUTF-8の通常のZIPで、無圧縮またはDEFLATEを使えます。上限は2200項目、ZIP本体と展開サイズ合計はそれぞれ165 MiB、1項目40 MiBです。譜面は2000ノートまで、WAVはPCM16のみです。暗号化、分割、ZIP64、パスの親ディレクトリ参照はエラーになります。ブラウザ内で必要なファイルを順に展開して整合性を確認します。曲・ログの処理は端末内で完結します。 [圧縮ZIPのブラウザ互換性](https://github.com/mdn/browser-compat-data/blob/main/api/DecompressionStream.json)

## 演奏ログ v2 と診断

- 曲パッケージIDは変更検出用のマニフェストCRC32です。参照WAVにも個別のCRC32を記録します。エディタはこれらに加え、ノートID、レーン、判定・発音位置、切り抜き、ゲインを照合します。WinFormsでの再現には原曲とオート基準WAVが必要です。内蔵デモのログはブラウザの診断用に使えます。
- `contextTime` と再開時の `anchorContextTime` はAudioContext秒、`handlerTimeMs` と `eventTimestampMs` はミリ秒です。 `inputFrame` はイベントからハンドラまでの時間差を音声クロック位置へ反映した推定値です。時刻基準を照合できなければ `inputFrame` と `correctedInputFrame` は `null` になり、プレイ中の判定だけハンドラ到着時の音声位置を使います。
- `sounds[].scheduledFrame` は曲のサンプル位置、`scheduledContextTime` は予約したAudioContext時刻です。 `inputStates` に押下・解除・キャンセルを記録します。「診断」ではAudioContext、描画との差、FPS、PCMメモリ概算、ブラウザの遅延推定値を確認し、JSONを保存できます。
- v0.6は既存のログv2にテイクID、開始日時、入力機器の種別、選択した出力環境、スコア・最大コンボ・判定件数を追加します。停止・保存の時点までの判定を集計します。再試行は新しいテイクになります。診断JSONにはタッチ数、スクラッチ状態、音声中断・再開・ページ表示の履歴と、試験者が入力した端末・音声環境の記録が入ります。

## クロック・測定

- `AudioContext.currentTime` と再生開始アンカーから背景・ノート描画の位置を算出します。オートでは25 ms間隔で直近250 msを補充予約し、遅れた要求の残りは曲位置に合わせて処理します。手動では有効な入力を処理した時点の音声クロックに対して音を予約します。MISSはキー音を予約しません。判定窓は PERFECT ±25 ms、GREAT ±50 ms、GOOD ±85 ms、BAD ±130 ms、その外はMISSです。
- 描画処理と入力イベントの処理順の差を吸収するため、手動のMISS確定には75 msの猶予を設けます。入力自体は同じ判定窓で評価します。
- 一時停止ではサンプル位置と手動の予約履歴を保持し、再開時に背景および区間をまたぐキー音の残りをその位置から予約し直します。ページ非表示やコンテキスト中断では一時停止し、明示的な再開操作を待ちます。再開の応答が3秒待っても来ない場合や音声クロックが進まない場合は画面に理由を表示し、次の操作で音声コンテキストを作り直します。 [Web Audio APIの中断処理](https://www.w3.org/TR/webaudio/#handling-an-interruption-on-the-audiocontext)
- 入力ログではイベント到着からハンドラまでの時間、判定差、キー音の予約サンプル位置・予約先行量、直近の描画フレーム、ブラウザが提供する出力時刻と遅延の推定値を分けます。これらの値は実際の液晶応答やスピーカー出力までの物理遅延を含む計測値ではありません。
- 「オートWAVとの誤差を測定」は同一レートの `OfflineAudioContext` で背景とキー音を加算し、WinFormsが書き出した `auto.wav` と比較します。スピーカーの実出力や音質の聴感は別途確認してください。

## 確認コマンド

`039_ビーマニ` で `npm test` は既存と新規の単体テスト、`npm run test:browser` は旧波形検証版です。`npm run test:player:browser -- <曲フォルダ>` はWinForms出力とWebの連携をChrome・Edgeで検証します。`npm run test:quality:browser` は500・1000・2000ノートを各ブラウザで負荷試験します。エディタの `./dev.ps1 -Task smoke` が、画面を起動して使ったパッケージの `export.Path` を出力します。

iPhone Safariでは、最初のタップでの発音、Filesからのフォルダまたは複数ファイル選択、横画面の安全領域、同時押しとスクラッチ、ロック・着信・タブ切替からの再開、機器ごとの聴感を実機で確認してください。Chrome・Edgeのタッチエミュレーションは別の検証結果です。

### WindowsとiPhoneを同じLANで接続

1. 信頼できる同一Wi-FiにPCとiPhoneを接続します。既定の起動は `127.0.0.1` 限定です。LAN試験時だけ `npm run start:player -- --lan` を使い、表示されたプライベートIPv4のURLをiPhoneで開きます。複数アダプターがある場合は `npm run start:player -- --lan=192.168.1.20` のようにWindows側Wi-Fiの実アドレスを選択できます。
2. 接続できない場合はWindows Defenderファイアウォールの「詳細設定 → 受信の規則 → 新しい規則 → カスタム」で、Node.jsの実行ファイルとローカルTCPポート8080を指定します。スコープをiPhoneのIPまたはローカルサブネット、プロファイルをプライベートに限定し、試験終了後はサーバーを停止して規則を無効にします。ポートを別途設定した場合はその値を使います。 [Windowsファイアウォール受信規則](https://learn.microsoft.com/en-us/windows/security/operating-system-security/network-security/windows-firewall/configure)
3. 現在のローカル再生にHTTPSは不要です。LANのHTTP接続は暗号化されません。将来、安全なコンテキストが必要なAPIを使う場合は、iPhoneが信頼する証明書でLAN内にHTTPSを用意するか、アクセス制限したHTTPSテスト環境にプレイヤーの静的ファイルを配置します。

音声クロックと予約時刻については [Web Audio API仕様](https://www.w3.org/TR/webaudio/) を参照してください。
