# Web Player v0.9.6.1 — LAN ACCESS DIAGNOSTICS FIX

## 起動と確認方法

1. PCだけで遊ぶ場合は「ゲームを起動.cmd」を使用してください。PC専用モードではiPhone用URLを表示しません。
2. iPhoneから利用する場合は、通常サーバーを「ゲームサーバーを停止.cmd」または Ctrl＋C で停止します。信頼できるLANで「iPhone接続でゲームサーバーを起動.cmd」を実行します。
3. CMDのPC用URLを開いて「iPhoneから遊ぶ」を選びます。複数のURLがある場合はiPhoneと同じネットワークのものをSafariで開きます。LAN起動を終了するには Ctrl＋C を押します。接続するネットワークを変えた場合はサーバーを再起動してください。

## 原因と変更

調査開始時は8080番に応答がなく、報告時に動いていたサーバーや応答内容は確定できませんでした。正常なPC専用起動ではURL一覧が空です。旧版では404、通信失敗、不正な応答を同じ案内にまとめており、プロジェクトIDが一致すれば旧サーバーも再利用し得ました。

- 通常起動ではAPIの世代も確認し、既存の旧版には停止方法を案内します。通常起動はループバック限定です。LAB_HOST単独ではLAN公開しません。
- LAN用CMDの試験でNode.js導入済みにもかかわらず未導入と表示する問題を確認し、node.exeの実行でチェックするよう変更しました。日本語の起動案内はサーバーが表示します。先にPC用ポートを確保し、競合時にLAN側だけ起動することを防ぎます。
- /player/access.json は local・lan・unavailable を区別し、実際に待受中のプライベートIPv4のURLを返します。PC専用・LAN成功・利用可能なアドレスなしを別々に案内します。取得失敗時は原因候補と再試行ボタンを表示し、推測したアドレスは表示しません。

## 限定検証

[Node試験6件](node.txt) はすべて成功しました。旧サーバーは同じプロジェクトIDの模擬応答で確認しました。

| 試験 | 結果 |
| --- | --- |
| 8080番の先行占有 | 使用中と案内。通常サーバー稼働中にLAN起動を試すと停止方法を案内 |
| 通常CMDを2回起動 | 同じPIDでPC専用。LAB_HOSTによるLAN公開なし |
| Chrome・Edge | 通常表示、404、通信失敗、再試行、LAN成功、NICなしの表示を確認。障害・NICなしは模擬条件 |
| LAN用CMD、LAB_PORT=19861 | 2つの待受URLがCMD・API・両ブラウザで一致 |
| 公開範囲 | 両LANアドレスで /player/ はHTTP HEAD 200。/editor/README.md、/_sample_wav/test.wav、/phase0_rhythm_audio_test.html は各404 |

[起動ログ](lan-start.txt) で表示されたURLは次の2件です。検証時の値で、サーバーは試験後に停止済みです。

- `http://192.168.3.17:19861/player/`
- `http://172.24.48.1:19861/player/`

HTTP応答はPC自身から確認しました。通常CMDは -NoBrowser で既定ブラウザの自動起動を抑え、同じURLをChromeとEdgeで開きました。ファイアウォールは変更していません。物理NICを無効にした状態、別端末からの疎通、iPhone Safari実機は未確認です。

## 画面

| ブラウザ | PC専用 | LAN待受 | 情報取得エラー |
| --- | --- | --- | --- |
| Chrome | [PC専用](Chrome-local.png) | [URL表示](Chrome-lan.png) | [再試行](Chrome-error.png) |
| Edge | [PC専用](Edge-local.png) | [URL表示](Edge-lan.png) | [再試行](Edge-error.png) |
