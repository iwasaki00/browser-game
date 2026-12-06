# 1.3.0-F3A2 — DYNAMIC FINAL VERIFICATION

## 再実行

```text
node tools/dynamic-final-qa.mjs
node tools/boss-anchor-f2-qa.mjs --f3a2
node --test --test-concurrency=2 tests/dynamic-final-verification.test.mjs
npm run qa:campaign -- --output=reports/dynamic-integration-f3a2/campaign
npm run selftest
npm run selftest:validate -- reports/dynamic-integration-f3a2/chrome-selftest-full.json
```

Node試験はゲームの更新関数を固定1/60秒で呼び、入力と既存の射撃・衝突・進行判定を使用する。実機データは使用せず、保存はプロセス内のMapを使う。PC実ブラウザ試験は独立した一時プロファイル内で実行する。

## M04の試験経路

M04輸送LABの既定開始位置はX=3008、Y=140、初期時刻2秒。移動足場は本編と同じ関数で更新する。輸送足場1はX=2890〜3140に左端が動く幅104のデッキ、44px/s。足場2はX=3450〜3630、幅96、36px/s。Y座標は124／120。輸送足場1の右端が最も東にあるときも、足場2の左端までは206px離れる。特にGUARDIANのワイヤー長140pxでは足場同士の最短間隔だけを見ても同位置からの直接射出が届かず、空中移動を伴う別経路が必要。

QA開始時に既存のAREA03進行レポート（C／無敵補助）を設定する。開始後は座標・足場の周期・部位・進行フラグを代入しない。上方照準を選ぶだけでは足場2の下に入れないため、甲板の端から斜めに射出する。固定梁の前を足場が横切る間は射出を待つ。固定梁を経由して2基を往復し、通常のエリア境界・ボス入口・射撃・撃破処理とLABリザルトを使う。タイマー駆動のリザルトはVMの既存タイマーを消化する。詳細は[実測JSON](../reports/dynamic-integration-f3a2/m04-platform-transfer-results.json)。

## 集計

| 集計 | 条件 |
|---|---|
| 射出／接続 | `stats.shots`／`stats.attached`。同じ支持面への再接続も成功数に含む |
| 異なる支持面への移動 | 連続する成功接続が異なる対象オブジェクト。同一IDの別世代も別の支持面 |
| F3A 空中再接続 | 異なる支持面への移動のうち、命中時に空中。前回の解除と命中の間に着地して再ジャンプした例も含む |
| F3A2 一貫して空中 | 前の解除から次の成功まで、更新後観測で接地を挟まない。接地経由と排他的 |
| F3A2 自発／強制 | 一貫して空中のうち、直前の解除理由が `USER_RELEASE`／それ以外の理由付き解除。部位喪失は強制解除の内数 |
| F3A 複合連鎖 | 部位喪失後の5ゲーム秒の間に一度でも空中になり再接続。途中着地、同一IDの再接続も含む |
| F3A2 部位喪失後 | 同じ5秒窓で、一貫した空中接続と接地経由を別々に集計。1件の喪失は最初の成功接続だけに対応付ける |
| 圧迫／遮断 | `CRUSH_RISK`／`ROPE_OBSTRUCTED`。旧合計は両者の和。物理的な挟み込みによるHP減少は別の試験で記録 |
| 下層離脱 | Y>149を観測した後にY≤116で接地。ゲームの救済復帰（`sky.rescues`）とは独立 |

GUARDIANのF3A「1回」と「6回」はそれぞれ命中時の空中、空中区間を含む5秒窓という条件の違いで再現した。F3A2では接地を挟まない部位喪失後の再接続を個別に記録する。F3AのJSONは比較用に保管している。試験中に捕捉した接地の有無は1/60秒間隔の観測で、物理サブステップごとの接触回数を表すものではない。

## GUARDIANの分類

- **CLASS_CHARACTERISTIC**。HYBRIDの長さ140px、最低30px、射出500px/s、巻き取り65px/s、繰り出し80px/s、速度上限220px/s。CLASS SPECIFICの揺れ減衰と解除速度保持は[連続試験の条件欄](../reports/dynamic-integration-f3a2/long-duration-results.json)を参照。RANGERの長さ180px・巻き取り100px/s、SCOUTの240px・160px/sと比べて、共通入力で空中の接続窓が小さい。
- **QA_CONTROL／TEST_GEOMETRY**。COURSE32の共通巡回では方向を確認できなかった。対象2枚に絞り、歩いて射出位置を合わせることで固定→固定・ボス→移動足場の両方が接地経由で成立した。COURSE36のGUARDIANは共通巡回で120更新を超える待ち区間に13,363更新を費やした。他兵科は7,460／1,667更新。
- **COUNTER_DEFINITION**。部位喪失後の複合連鎖で接地を含めていたことが、F3Aの6と1の差の理由。連続場面での圧迫・部位喪失が少ない詳細原因には切り分けの余地がある。接地経由の成功や独立反復の成功は、共通巡回で必要な頻度に達した証拠として扱わない。
- **PHYSICS_DEFECT**。今回のローカル試験で該当を確認していない。性能・地形の調整は不要と判断した。
