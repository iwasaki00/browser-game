# 1.3.0-F3C — BOSS ANCHOR INTEGRATION

**総合判定 CONDITIONAL。** 通常キャンペーン相当の隔離環境にボス外装を登録できるようにした。通常起動・`debug=2`・公開候補では無効。F3B／F3CのiPhone実機受入は NOT RUN。I1の実機 8/8 は利用者による旧版の確認記録。

## 確認結果

| 対象 | 判定 | 証拠 |
|---|---|---|
| 実射出、接触、射撃、離脱 | PASS 54/54 | 9対象×RANGER／SCOUT／GUARDIAN×左右。無敵OFF、各ボスの側面直下から実入力。B-01〜03は通常接触ダメージを観測。B-04/05/07/08の本体接触ダメージは定義上0 |
| 攻撃回避比較 | PASS（代表1弾） | M04 RANGER。同じ初期位置と同じ敵弾。静止は12被害、巻き取りは0、繰り出しは12、解除して右移動は0。巻き取り・繰り出し・静止中は接続射撃を維持 |
| 形態切替・世代 | PASS（局所） | B-08形態1の盾保護、形態2→3の実射撃を確認。1→2と2→3で、雷撃と同一更新に旧アンカー・マイン・予約・弾を解除。1→2の競合試験はノード破壊済みから開始 |
| 接続中の撃破と次出撃 | PASS 7/7 | RANGER／A-01、残HP4から実射撃。B-04/05/07/08は初期条件としてコア攻撃可能状態、その他は既存初期状態。旧接続と入力を解除し、リザルト、司令部、解放後のミッションで移動・射撃を確認 |
| B-08終幕 | PASS | 実射撃から崩壊、全6場面、再視聴、司令部、M08再出撃と移動・射撃 |
| B-04の必須攻略順 | PASS（同一出撃・補助付き） | 3兵科がAREA03から輸送足場1→固定梁→足場2→足場1、接地経由でAREA05、B-04 WESTへ実射出。砲台と装置を実射撃して撃破、崩壊、M05出撃と移動・射撃。開始時の無敵補助あり |
| M04の同一出撃・無敵なし | 到達 PASS、攻略 NOT CLEARED | 地上3兵科で両足場を使いB-04 WESTに接続。接続時HPは21／40／63。3件とも戦闘で敗北し、リトライの移動と射撃は成功 |
| 必須攻略条件 | PASS | B-04/05/07/08で、接続中に保護コアへ実射撃してHP不変を確認。解除後に無敵補助を入れ、実射撃による必須装置の破壊と撃破まで確認 |
| B-06 | UNSUPPORTED | 脈動外装に安定した支持面を確認できず。通常攻略は既存経路で回帰 |
| 部位消失・再生成、圧迫 | PASS（回帰） | 仮想破壊部位と再生成は既存LAB。M04両輸送足場、圧迫2条件と12ダメージ、落下退避を回帰 |
| セーブ・報酬・実績 | PASS | 通常セーブへの隔離キャンペーン書き込み0。統合QAで各クリア・報酬・実績・再読込・初回報酬重複防止 |
| URL分離 | PASS | 通常、`debug=1`単独、`debug=2`、トップレベル自己診断クエリ、公開候補の診断フレーム、WING、OFFを対象に非接続を確認 |

各候補の座標・対象外・残試験は[ボス対応表](../../docs/WIRE_BOSS_ANCHOR_MATRIX.md)。上表の局所試験は初期位置、弾や残HPを試験開始時に設定している。開始後は通常の移動、射撃、判定、イベントを使った。複数兵科の無敵なしの人手クリアと同じ条件ではない。

## 独立回帰

- [キャンペーン統合QA](campaign/README.md) は PASS 140、FAIL 0、NORMAL_SIM未クリア8、人手未実施8。関連エンジン847件は全件PASS。
- [ワイヤーと入力等の関連試験](wire-tests.txt) は606/606。[F3C対象別71件](f3c-targets.txt)、公開候補の拒否、I1入力、M04輸送足場、C4/C5の関連競合を含む。別スイートと重複するため件数は合算しない。
- [固定地形](fixed-regression/qa-matrix.json) 120/120、[E1独立反復](fixed-regression/e1-stability-regression.json) 900/900、[補助付き全編](fixed-regression/runs.json) 80/80。地上／ワイヤー無使用／OFF／WINGの既存ルートを含む。
- [COURSE31](course31/long-duration-results.json) と [COURSE36](course36/long-duration-results.json) は各地上兵科で600ゲーム秒。数値異常、めり込み、例外、通常保存への書き込みは全ケース0。COURSE31は3兵科で負荷目標未達、COURSE36はSCOUT達成、RANGER／GUARDIANは一部未達。接地経由を空中連鎖に加えていない。
- [M04の補助付き同一出撃](m04-platform-transfer-results.json) · [M04の無敵なし同一出撃](m04-live-encounters.json)

## PC Chromeと性能

Windows Headless Chrome 158を一時プロファイルで使用。FULLの実施18行はすべてPASSで、別枠の人手・性能行はNOT RUN。B-04／08の隔離キャンペーン接続と伸縮、射撃、解除、M04輸送足場、LABの部位破壊・形態切替・撃破を確認。B-04／08の実ブラウザでの接続中の撃破・再出撃は未実施で、上表の該当結果はNode。入力はデスクトップ1100×800とタッチ模擬844×390／390×844で回帰。例外0。

[FULL診断JSON](chrome-selftest-full.json) · [ブラウザ操作記録](chrome-websocket-browser.json) · [B-04接続画像](m04-campaign-boss-anchor.png) · [B-08接続画像](m08-campaign-boss-anchor.png)。2枚とも隔離QAのキャンペーン戦闘で撮影。

PCの性能診断は320×180で約3秒×5条件。約60 FPS、P95 16.7 ms、有効179〜180フレーム、除外0。LABボス接続時の平均更新／描画CPU時間は0.22／0.39 ms、LAB敵200体は0.61／0.70 ms。敵／弾／FX／アンカー数とサンプルの詳細は[性能診断JSON](chrome-selftest-performance.json)。iPhone実機、30秒持続、ボス実戦で弾幕を重ねたときの性能はNOT RUN。

## 変更ファイル

- 実装は `js/boss-anchor.js`、`js/game.js`、`js/wire.js`。隔離診断は `js/browser-selftest.js`、`js/browser-diagnostics-report.js`。
- 版情報・読込先は `index.html`、`selftest.html`、`js/data.js`、`package.json`。
- 試験は `tests/f3c-boss-campaign.test.mjs`、`tests/helpers/runtime.mjs`、`tests/public-candidate.test.mjs`、`tests/campaign-integration.test.mjs`。実行ツールは `tools/boss-anchor-f2-qa.mjs`、`tools/dynamic-final-qa.mjs`、`tools/wire-campaign-e5-browser.mjs`。
- 文書は `README.md`、`docs/WIRE_BOSS_ANCHOR_CAMPAIGN.md`、`docs/WIRE_BOSS_ANCHOR_MATRIX.md`、`docs/WIRE_DYNAMIC_CAMPAIGN_INTEGRATION_PLAN.md`、`docs/WIRE_ACTION_SPEC.md`、`docs/WIRE_KNOWN_ISSUES.md`、`docs/WIRE_RC1_IMPROVEMENT_PLAN.md`。証拠はこのディレクトリに保存。

## 残作業と再実行

- 既存地形でのボス別・兵科別の自然な接近、空中再接続、複合攻撃、B-05/07の無敵なしの一連試験を追加する。
- iPhone SafariでF3B・F3Cを別々に受入する。通常許可表の候補登録は、その結果と対象固有の戦闘試験に基づいて別途判断する。RC1準備はCONDITIONAL GO。[操作手順](../../docs/WIRE_BOSS_ANCHOR_CAMPAIGN.md) · [RC1引継ぎ](../../docs/WIRE_RC1_IMPROVEMENT_PLAN.md)
- 代表コマンドは `node --test tests/f3c-boss-campaign.test.mjs`、`npm run qa:campaign -- --output=reports/boss-campaign-f3c/campaign`、`node tools/dynamic-final-qa.mjs --f3c-campaign [--unassisted]`、`node tools/boss-anchor-f2-qa.mjs --f3c [--f3a2]`、`node tools/wire-campaign-e5-browser.mjs chrome --f3c --websocket`。
