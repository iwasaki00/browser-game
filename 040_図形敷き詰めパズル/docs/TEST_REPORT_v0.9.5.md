# SHAPE BANK LAB v0.9.5　検証報告

## 結論

040の通常プレイを250問に更新。SINGLE 200問、DUAL 50問。既存の操作性はユーザー確認済み。DUALの面白さ、体感難易度、操作感は人間による評価が未実施。iPhone実機受入とその結果に基づく調整が残るため正式版昇格は保留。外部公開・pushなし。

[操作設計](DUAL_PLAY_DESIGN_v0.9.5.md) ／ [出題とセット](PUZZLE_SET_INTEGRATION_v0.9.5.md) ／ [iPhone実機受入](IPHONE_ACCEPTANCE_CHECKLIST.md)

## 問題・ヒント

[単体試験](../results/v095/unitFinal.log)で既存200問とDUAL 50問のID、正規化キー、独立一意性、ヒント完答を確認。既存は[2,418手](../results/v095/independent.json)、DUALは[645手](../results/v095/hints.json)、計3,063手。確定は一意解に含まれ、除外は含まれないことを照合。誤確定・誤除外・完答前の打ち切りはいずれも0。全250問の判定はNodeで行い、ブラウザ操作は代表問題で実施。

DUALは指定数、変換、重複確定の拒否、壁だけ・結合だけでの完成、矛盾、2種類の収集と1回のクリアを検査。探索が打ち切られた場合は矛盾としない。

## 初回不一致の調査

Chromiumの#201、方式Dで、最後の結合線を入力する前から完成表示となり、完成検知の監視を開始できなかった。[初回ログ](../results/v095/browser.log) ／ [最後の入力前](../results/v095/first-chromium-before3.png)。原因は、残った配置候補が1通りなら、ユーザーが領域を確定する前でもその候補を領域に加えていたこと。

明示的な結合か境界で構成した成分を使うよう修正。#201の結合を最後の1本だけ除いた状態は未完成とする回帰検査を追加。修正後に両ブラウザで方式Dを含む4方式を通過。[修正試験](../results/v095/fix.log)と[最終試験](../results/v095/finalUI.log)を分けて保存した。

## 操作・画面

- [実測データ](../results/v095/browser.json)。ChromiumとWebKitで、390×844、320×568、375×667、375×812、430×932、844×390、1280×720、1280×900、390×650。代表DUALの18状態でページ超過・測定操作の画面外0件。見本、方式、Undo、Redo、ヒント、確定の最小寸法44px。
- #201でAとステンドグラス、Bと木目、Cとパステル、Dとネオンの4組を各環境で検証。全16通りの総当たりは未実施。390×844で最後の操作前・判定直後・演出中・終了後の盤面は x=13、y=241、幅と高さ363.984375 CSS px。8件とも最大変化0px。WebKitはLayout Shift APIを使わず矩形で判定。
- ドラッグはマウス、タップと見本切替・境界入力はタッチイベント。ヒント3段階と反映、Undo／Redo、途中リロードと拡大再開を確認。拡大中の大きなオフセット、実機Pointer Cancel、全形状の直接配置は追加受入対象。

## 出題・履歴

Chromiumの入門／D-Aでおまかせ100問を連続生成・クリアし、DUALのみ12問連続、組み合わせ指定4問、SINGLEとMINI各1問も実施した。長時間試験では保存された解の各マスを方式Bのキーボード入力で選び、確定・完成・作品登録・次問遷移を確認した。人間の解答履歴としては扱わない。

|おまかせ100問|小型SINGLE|DUAL|大型SINGLE|
|---|---:|---:|---:|
|候補選択の設定|50%|30%|20%|
|[初回](../results/v095/first-continuous.json)|56|32|12|
|[最終ビルド](../results/v095/continuous.json)|48|29|23|

各回118問中118問で新規生成に成功し、各回内の重複と代替出題は0。内部の試行候補すべてが生成成功したという意味ではない。サンプルから他の難易度や長期比率までは断定できない。

[条件試験](../results/v095/conditions.json) は4組み合わせ×3難易度で全12件が生成に成功。Worker失敗を模擬して3＋4、D-Bの条件維持も確認。[統合試験](../results/v095/integration.log) でDUAL推薦、★、250問のバックアップ、正常な1問の照合と個数破損の拒否、チャレンジの条件と重複を確認。全250問を空の別端末に復元する試験は未実施。

## 配信と回帰

- [最終ビルド](../results/v095/finalBuild.log)で型チェック、Vite、PWA梱包成功。親menu.jsの040参照先はdist/index.html。[キャッシュ対象29件](../results/v095/assets.json)の配信ファイルを照合。
- [PWA更新](../results/v095/pwa.log)でChromiumのv0.9.4からの更新、日替わりと無関係なストレージの維持、複数タブ制御、オフライン再起動、中断からの復旧を確認。Chromiumで通信遮断中のDUAL生成、ヒント、保存・再開とクリアを確認。WebKitの実機PWAは未確認。
- 前回の開始待ち超過は最終試験で再発せず。開始までChromium 1,838ms、WebKit 5,040ms。再接続直後の教材取得も成功。以前の失敗原因は未特定。
- [旧14タブ](../results/v095/regression/lab.json)は各ブラウザ6幅で84回ずつ、[研究タブ](../results/v095/lab/browser.json)は両環境で再確認。

## キャプチャ

[単一](../results/v095/chromium-single.png) ／ [MINI](../results/v095/chromium-mini.png) ／ [選択](../results/v095/chromium-list11.png) ／ [無限](../results/v095/chromium-infinite.png) ／ [初回](../results/v095/chromium-intro.png)

[方式A](../results/v095/chromium-mode0.png) ／ [方式B](../results/v095/chromium-mode1.png) ／ [方式C](../results/v095/webkit-mode2.png) ／ [方式D](../results/v095/chromium-mode3.png) ／ [残数0](../results/v095/chromium-zero1.png)

[ヒント1](../results/v095/chromium-hint1.png) ／ [ヒント2](../results/v095/chromium-hint2.png) ／ [ヒント3](../results/v095/chromium-hint3.png) ／ [完成前](../results/v095/chromium-before3.png) ／ [完成後](../results/v095/chromium-after3.png) ／ [オフライン](../results/v095/chromium-offline.png)
