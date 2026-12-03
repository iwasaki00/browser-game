# 1.3.0-C — WIRE TECHNIQUE 検証記録

2026-12-03 JST。操作・設定・各コースは[仕様書](../../docs/WIRE_TECHNIQUE.md)。

| 検証 | 結果 | 方法 |
| --- | --- | --- |
| ワイヤー専用 | 33/33 PASS | 既存21件＋12件。Nodeの物理更新とゲームのVM実行 |
| 既存の天井渡り・谷越え | 18/18完走 | Bの入力コントローラーを維持。全3方式×3兵科×2コース |
| COURSE08 | 9/9完走 | ゲーム更新を使用。連続空中接続36〜38回 |
| COURSE10 | 9/9完走 | ゲーム更新、射撃長押し、武器切替を併用。11.21〜14.67秒、接続中射撃18〜36回 |
| Bの600秒試験 | 9/9実行完了 | 同じSTRESSと射撃・武器切替・方向転換を使用。数値復旧0。弾・FX等の合計最大12 |
| Cの600秒試験 | 9/9実行完了 | COURSE10完走後、同じ状態でさらに600秒。接続312〜313回（走破含む）、ポーズ・再開30回、弾・FX等の合計最大6 |
| 通常セーブ隔離 | PASS | 試験用メモリに対し、通常セーブの値と書込回数を比較。通常・debug=2からLABのワイヤー開始不可 |
| 統合QA | 139 PASS、1 FAIL、8 NOT_CLEARED、8 NOT_RUN | 全本編を補助付きで完走。関連846件のうち845件PASS。通常難易度自動攻略は8件未クリア |
| 実ブラウザ・iPhone Safari・実FPS | NOT RUN | ローカルHTTP応答は200。ブラウザ接続が利用不可で、PC Chromeのウィンドウ取得も最小化状態で停止 |

## 実際に確認した技

- 乗り越えは、左・右から斜め射出して接続し、巻き取り入力で着地するまで走査した。上面を塞いだケースと途中JUMPは中断した。どちらも体のめり込みなし。
- 壁登りは、左右の壁でPHYSICSの斜め射出・巻き取り・解除まで確認した。HYBRIDの右壁上端への乗り越えも局所の入力試行で確認した。全壁配置の連続攻略は未確認。
- 再射出は、短い新規上入力での成立、保持入力の誤射出防止、期限切れ、ポーズ時の破棄を確認した。
- 振り子は、方式別の減衰・反転・解除速度を確認した。COURSE08/10で勢いを保った解除と空中再射出を使用した。COURSE09単独の全兵科完走は未実施。
- 戦闘はLABの実装備選択からA-01、S-02、H-08、R-04、D-19、M-18を射撃した。マインの解除入力はVで確認した。ワイヤー姿勢時の人手による多指操作は未実施。
- 落下復帰は、高速落下からの接続・上昇、射程不足、遮蔽、境界超過後の新規試験を確認した。

## COURSE08／10

全18ケースとも開始から同じワイヤー状態を維持し、入力以外からプレイヤー、アンカー、接続状態を上書きしていない。位置に応じて真上／斜め上、巻き取り、JUMP解除、上の入れ直しを行う。終盤の壁では低い接続点を解除し、横入力を離して上の地形へ射出する。その後、ゴール上で解除し着地する。CLASSICでは特に壁衝突による自動解除後の上の入れ直しが必要だった。

| モード | COURSE10 | 最大連続空中接続 | 落下復帰計測 |
| --- | --- | ---: | ---: |
| CLASSIC | 3/3 | 36 | 0 |
| PHYSICS | 3/3 | 38 | 各4 |
| HYBRID | 3/3 | 37 | 各3 |

落下境界通過、例外、数値復旧、地形めり込みは0件。検証した経路では、終盤の壁を上側アンカーから越えるため自動乗り越えを使っていない。乗り越えと壁面に付いたままの上昇は単体試験で確認した。600秒試験では完走後に終点の足場で伸縮・再射出・射撃・切替・ポーズを反復した。乗り越えや壁登りを600秒反復する試験、ブラウザのRAF・ページ復帰、ボタンを滑らせる操作は未実施。

詳細データは[コース別JSON](courses.json)と[連続試験JSON](long-run.json)。再実行は `node tools/wire-technique-qa.mjs` と `node tools/wire-technique-qa.mjs --long`。Bから継承した試験のC実行結果は[既存18ケース](routes.json)と[STRESS 600秒](combat-stability.json)。

## 統合QAの失敗と保護対象

前回と同じく `tests/mothership.test.mjs` の親Arcade HTMLとHEADの一致検査が失敗した。差分は親 `../index.html` の `menu.js?v=39.0` → `39.1` で、着手時点から存在した。親ページも検査内容も編集していない。詳細は[統合QA集計](../campaign-integration/results.json)と[関連ログ](../campaign-integration/related-tests.txt)。

C5公開候補、既存素材、通常セーブ形式、Arcade031リンクは維持した。公開・commit・push・デプロイなし。通常難易度の人手攻略や機種ごとの操作感は未評価。

## 変更ファイル

- 実装・版情報 — `js/wire.js`、`js/game.js`、`js/data.js`、`index.html`、`package.json`
- テスト — `tests/wire-technique.test.mjs`、`tests/campaign-integration.test.mjs`、`tools/wire-technique-qa.mjs`、`tools/wire-routes.mjs`、`tools/wire-combat-stability.mjs`
- ドキュメント — `README.md`、`docs/WIRE_ACTION_SPEC.md`、`docs/WIRE_ACTION_LAB.md`、`docs/WIRE_PHYSICS_MODES.md`、`docs/WIRE_TECHNIQUE.md`
- 試験出力 — 本フォルダ、`reports/campaign-integration/` の再実行データ

次の検証ではCOURSE06/07の端で上入力を保持したときの発動しやすさ、COURSE09の低速／高速での飛距離、iPhoneの斜め入力とJUMP・FIREの同時操作を優先する。
