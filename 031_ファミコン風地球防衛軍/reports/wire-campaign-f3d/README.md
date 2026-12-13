# 1.3.0-F3D-ACCEPTANCE — WIRE CAMPAIGN ACTIVATION

**第1段階 ACCEPTANCE READY ／ 総合 CONDITIONAL。** 通常キャンペーン・debug=2のボス直接接続は未有効化。F3B・F3C相当のiPhone実機試験および有効化後の試験は NOT RUN。I1の旧版実機8/8は利用者報告。RC1の設計準備は CONDITIONAL GO。

## 受入メニュー

BASIC CONTROL、STATIC WIRE、M04 TRANSPORT、B04 BOSS BATTLE、B08 FINAL BATTLE、PERFORMANCE を自己診断に追加した。PC Chromeで6メニュー・B08の直接開始と連続開始・実射出・射撃・リトライ・JSON保存を確認した。操作結果と自己申告は別フィールドに記録。Chromeで通常とdebug=2の仮の保存値が不変であることを照合した。公開候補の静的グラフはPASS、WIRE FINAL CHECKの入口は含まれない。

[メニュー画像](wire-final-check-menu.png) · [M04輸送足場](wire-final-check-transport.png) · [B-04](wire-final-check-b04.png) · [B-08](wire-final-check-b08.png) · [起動・操作ログ](final-check-menu-results.json) · [公開候補監査](public-candidate-audit.json)

844×390と390×844でも、ChromeのタッチエミュレーションからM04の足場に接続した。画面外への横はみ出しなし。[横画面](wire-final-check-844x390.png) · [縦画面](wire-final-check-390x844.png) · [実行記録](chrome-capture-browser.json)

## 実地形の戦闘

| 試験 | 結果 |
|---|---|
| 無敵OFFの自然攻撃比較 | 9対象×3兵科×5操作の135件。WEST外装に実射出し、敵の攻撃パラメータと既存の当たり判定を使用。最初の技・弾・突進を130件で観測。B-01の5件ではその観測前に接触で敗北 |
| 複合攻撃 | 弾と攻撃領域の重なり、または複数弾を60件で観測。地形めり込み・座標異常・未処理例外・通常保存書込み0。49件の敗北後は全件でリトライ、移動・射撃可能 |
| 左右の被弾36件 | B-04／05／07、B-08の3形態×左右×3兵科。通常弾処理を通す検査弾12により、RANGER・SCOUTは12、GUARDIANは9を確認。これらの本体接触ダメージは既存定義上0 |
| B-01〜03の接触18件 | 各ボスの左右×3兵科で本体接触。続けて投入した検査弾は、接触後の既存被弾無敵で防がれた。自然戦闘の弾による被害は別途観測 |
| 実地形での空中再接続 | 54件で接続・解除後に再接続。接地を挟まない外装間は6件。B-01のRANGER・SCOUTとB-03のSCOUTで左右両方向。残る48件は接地経由 |
| B-01描画 | UNIFIED近景／遠景、使用する生存フレーム4枚、左右向き、左右外装の32中心すべてα255。中心周囲13×9点は92〜117点が不透明。床との最短長競合を避ける上部案で左右6件接続、地形変更0 |
| B-04・B-05・B-07・B-08の攻略条件 | 外装から保護コアを実射撃してHP不変。解除して必須装置を実弾で破壊し、正規撃破・リザルトを確認。撃破までの長時間区間は補助あり |
| B-08全3形態 | ノード2基が残る状態から開始。正規の装置破壊と形態遷移後に世代1、2、3のWESTへ接続。形態2の接続はロープ遮断で安全に解除。形態3は接続中に撃破。終幕6場面・再視聴・M01/M08で移動・射撃。補助付き |
| B-08同一更新競合 | 形態1→2、2→3で、予約雷撃の着弾と旧アンカー・マイン・予約・弾の破棄を回帰。これは各形態の開始条件を設定した局所試験 |
| B-06 | 本体はUNSUPPORTED。固定地形と既存クリアを統合回帰 |

同一兵科・初期位置・速度・乱数で、攻撃検知後に静止／巻き取り／繰り出し／振り子／解除移動を分けた。下表はRANGERの12秒累積被害で、動きに応じて次の攻撃位置は変化する。早い被弾や死亡も結果に含む。零被害や人手攻略の成功を必須条件にしていない。

| 対象 | 静止 | 巻取 | 繰出 | 振り子 | 解除移動 |
|---|---:|---:|---:|---:|---:|
| B-01 | 100 | 100 | 100 | 100 | 100 |
| B-02 | 100 | 100 | 100 | 100 | 100 |
| B-03 | 100 | 100 | 100 | 100 | 100 |
| B-04 | 64 | 64 | 64 | 64 | 48 |
| B-05 | 84 | 84 | 60 | 64 | 52 |
| B-07 | 80 | 80 | 80 | 80 | 60 |
| B-08 形態1 | 60 | 60 | 60 | 60 | 40 |
| B-08 形態2 | 56 | 56 | 56 | 56 | 36 |
| B-08 形態3 | 76 | 76 | 56 | 76 | 56 |

B-01〜03では支点の直下で接触を受け続ける条件のため、累積では回避差を捉えられていない。代表の単発弾の回避はF3Cの比較と分ける。自然試験で弾が命中しなかった対象については、上記の検査弾で処理を補足した。

[自然攻撃135件](boss-attack-evasion-results.json) · [被弾・再接続54件](boss-damage-matrix.json) · [B-01画素確認](b01-anchor-art.json) · [B-08全形態](b08-continuous-results.json) · [ボス別判定](boss-readiness.json)

## 総合回帰

- ワイヤー・関連試験 **627/627**、全8ミッション統合QA **140 PASS・0 FAIL**、関連エンジン **847/847**。NORMAL_SIMは8件すべて未クリア。無敵なしの人手攻略は未実施。
- 圧迫・落下復帰、B-04撃破からM05、B-08終幕と再出撃、通常保存互換、報酬重複、実績、LAB／debug=2隔離を回帰。M04輸送足場からB-04への同一出撃は補助付き3件成功、無敵なし3件は敗北とリトライまで。
- 固定地形120/120、E1独立反復900/900、全編補助付き80/80。固定・移動・COURSE31／36を各3兵科で600ゲーム秒。物理・セーブ上の安全条件は合格。COURSE31の空中回数、COURSE36のRANGER・GUARDIANの一部負荷目標は未達。
- Chrome FULLは実施18行PASS。I1方向＋FIREの個別指解除はCDP相当の横・縦幅で回帰。F3Dの正規全形態撃破は上記の隔離Node試験。Chromeの形態切替・撃破自動試験は既存LAB側。

[ワイヤー試験](wire-tests.txt) · [統合QA](campaign/README.md) · [固定・全編データ](fixed-regression/) · [動く足場600秒](moving-600sec/long-duration-results.json) · [COURSE31](course31/long-duration-results.json) · [COURSE36](course36/long-duration-results.json) · [Chrome FULL](chrome-selftest-full.json)

## 前景性能

PC Chrome 158、320×180。最初の試行は子画面にフォーカスがなく有効0件だった。再測定ではCDPの実ポインターをゲーム面へ送り、可視・フォーカスありを確認してから測定した。除外0件、P95は全条件16.7 ms。

| 条件 | 時間 | FPS | 有効フレーム | 更新／描画平均 ms |
|---|---:|---:|---:|---:|
| 通常地上戦 | 30秒 | 60.00 | 1799 | 0.21／0.54 |
| M04輸送足場 | 30秒 | 59.97 | 1798 | 0.31／1.05 |
| B-08形態3・外装 | 30秒 | 60.00 | 1799 | 0.46／1.26 |
| LAB敵200体 | 30秒 | 60.00 | 1799 | 0.68／0.99 |
| LAB敵200体 | 60秒 | 60.00 | 3599 | 0.72／1.14 |

M04は足場接続から開始し、測定終了時は解除済み。B-08は開始時と終了時に外装へ接続していた。過去版の約3秒の値とは測定区間が異なる。iPhoneの性能・発熱は未確認。

[30秒計測](foreground/performance-30sec.json) · [60秒計測](foreground/performance-60sec.json) · [計測後のブラウザ記録](foreground/chrome-foreground-browser.json)

## 変更範囲・保留

- ゲームの隔離起動と観測は `js/game.js`、診断UIは `selftest.html`、`js/browser-selftest.js`、`js/browser-diagnostics-report.js`、`js/wire-final-check.js`、`js/wire-final-scenarios.js`、`js/wire-final-telemetry.js`。
- 版識別子・読み込みは `index.html`、`package.json`、`js/data.js`、`js/wire.js`、`js/boss-anchor.js`。通常のボス候補許可表は空。
- 実施資産は `tests/f3d-final-check.test.mjs`、`tests/helpers/runtime.mjs`、`tests/campaign-integration.test.mjs`、`tools/f3d-boss-combat.mjs`、`tools/browser-selftest-local.mjs`、`tools/wire-campaign-e5-browser.mjs`、`tools/boss-anchor-f2-qa.mjs`、`tools/moving-anchor-f1-qa.mjs`。説明はREADME、FINAL CHECKの仕様・利用手順、ボス対応表、統合・有効化・RC1計画に記載。
- iPhoneの方向＋射撃、M04動的輸送足場、B-04・B-08の受入を次の判断に使う。空中再接続の追加経路、複雑な戦闘条件と端末性能は対象別に継続。全候補の本編有効化を一括では判断しない。

[有効化状態](campaign-activation-status.json) · [iPhone未実施項目](iphone-acceptance-results.json) · [利用者手順](../../docs/WIRE_FINAL_CHECK_USER_GUIDE.md) · [RC1計画](../../docs/WIRE_RC1_IMPROVEMENT_PLAN.md)
