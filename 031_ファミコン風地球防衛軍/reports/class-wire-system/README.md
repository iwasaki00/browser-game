# 1.3.0-D — CLASS WIRE SYSTEM 検証記録

2026-12-03 JST。実装の適用順、最終値、操作、コースは[兵科別仕様](../../docs/CLASS_WIRE_SYSTEM.md)。以下はNode上で実際の物理／ゲーム更新を使用した結果。人手の操作性と端末上の性能は別途評価する。

## 同一入力での比較

COURSE11、HYBRID、CLASS SPECIFIC。3兵科で同じ開始位置・天井・1/120秒刻み。上を1.1秒、右を0.2秒、無入力を4秒。最高Yは上入力区間の値で、値が小さいほど高い。減衰時間は方向入力解除から接線速度が8px/s未満になるまで。

| 測定 | RANGER | SCOUT | GUARDIAN |
| --- | ---: | ---: | ---: |
| 接続までの飛行時間 | 0.163秒 | 0.115秒 | 0.196秒 |
| 50px巻き取り | 0.500秒 | 0.313秒 | 0.771秒 |
| 上入力区間の最高Y | 94.0 | 90.0 | 110.3 |
| 最大接線速度 px/s | 49.3 | 70.9 | 32.2 |
| 減衰時間 | 0.167秒 | 0.163秒 | 0.163秒 |

GUARDIANはこの条件で接線速度が小さく、減衰時間のRANGERとの差は約4msだった。時間差は1試験の観測値であり、あらゆる入力で早く停止するとは結論しない。COURSE13の600秒同一入力では、HYBRIDの射撃中の最大変位がRANGER 104.3px、SCOUT 108.4px、GUARDIAN 71.6pxだった。移動入力と伸縮を含む変位で、武器反動の測定ではない。SCOUTだけが180pxを超える天井への接続に成功した。

## 入力による攻略と衝突

| 試験 | 結果 |
| --- | --- |
| COURSE09 振り子ジャンプ | HYBRIDの3/3完走。RANGER 10.08秒、SCOUT 7.26秒、GUARDIAN 12.32秒。ピーク速度は320／460／220px/s。GUARDIANは中間足場から通常ジャンプを併用 |
| COURSE07 同じ壁への掛け直し | 3/3で初回より高い位置に再接続し、壁上端に着地。接続YはRANGER 98.54→89.08、SCOUT 100.50→62.73（HYBRID）、GUARDIAN 87.88→81.91（CLASSIC） |
| COURSE12 高速チェーン | 3方式×3兵科の9/9完走。5.84〜17.48秒。最大連続空中接続は43回（SCOUT×PHYSICS） |
| COURSE14 総合 | HYBRIDの3/3完走。12.38／7.88／19.03秒。乗り越えは2／0／1回。GUARDIANは終盤の壁直前で横入力を外して掛け直した |
| 高速安全性 | COURSE09のSCOUTで460px/sを観測。厚さ3pxの壁を使った専用試験では30/144fps相当の混在でも貫通・速度上限超過なし |
| COMMON回帰 | COURSE02/03の18/18とCOURSE08/10の18/18完走 |

座標と接続状態を直接書き換えず、同じ試験を継続した。落下境界通過、矩形めり込み、数値エラー復旧は記録上0件。COURSE07の判定対象は右の壁上端まで。GUARDIANの同じ壁を高い位置へ再接続する操作はCLASSICで成立した。HYBRIDで試した経路では2回目が低く、同モードでの上方掛け直しは未確認。COURSE09・14のCLASSIC／PHYSICS全兵科完走は未実施。

## 長時間・保存・統合QA

- COURSE13をCLASS SPECIFIC、3方式×3兵科で各600秒。1/30・1/144秒の刻みを切り替え、射出・巻取・繰出・左右振り・解除・再射出・射撃・武器切替を繰り返した。各300接続・300解除、最大連続空中接続0〜1。接続中射撃1800〜1801回、弾・FX等の同時数は最大12。途中初期化、例外、数値復旧、地形めり込み、通常セーブの書き込みは0件。壁上端と乗り越え、谷からの復帰はコース試験・既存テストで確認し、この600秒試験では反復していない。
- ワイヤー専用41/41合格（既存33＋D追加8）。CUSTOMの範囲検査、設定の保存・復元、JSON表示、WINGへの移行、GUARDIANの被ダメージとノックバックを検証。
- `npm run qa:campaign` は139 PASS、1 FAIL、通常難易度自動攻略8 NOT_CLEARED、人手8 NOT_RUN。M01〜M08は補助付きで完走。関連846件中845合格。失敗は親 `../index.html` がHEADと一致するかを検査する `mothership.test.mjs` の1件。着手前から `menu.js?v=39.0` → `39.1` の差分があり、親ページも検査も維持した。[統合QA結果](../campaign-integration/results.json)
- 実ブラウザ、iPhone Safari、実FPS、人手による操作感はNOT RUN。通常キャンペーンとC5公開候補の更新は行っていない。

再実行は `node tools/class-wire-qa.mjs`。データは[全ケースJSON](results.json)、[COMMONの02/03](routes.json)、[COMMONの08/10](common-courses.json)。各試験の実装条件とデータは数値比較を再現できるように保存した。

## 変更ファイルと次段階

- 実装・版情報 — `js/wire.js`、`js/game.js`、`js/data.js`、`index.html`、`package.json`
- 試験 — `tests/class-wire.test.mjs`、`tests/helpers/runtime.mjs`、`tests/campaign-integration.test.mjs`、`tools/class-wire-qa.mjs`、`tools/wire-routes.mjs`、`tools/wire-technique-qa.mjs`
- 資料 — `README.md`、`docs/WIRE_ACTION_SPEC.md`、`docs/WIRE_ACTION_LAB.md`、`docs/WIRE_PHYSICS_MODES.md`、`docs/WIRE_TECHNIQUE.md`、`docs/CLASS_WIRE_SYSTEM.md`、`docs/WIRE_CAMPAIGN_INTEGRATION_PLAN.md`、本レポートおよび試験出力

次版の前に、iPhoneの斜め入力と解除・射撃の同時押しを実機で確認し、既存8ミッションの静止アンカー候補、ゲート、ボス開始、落下復帰を順に検証する。[M01〜M08の事前調査](../../docs/WIRE_CAMPAIGN_INTEGRATION_PLAN.md)
