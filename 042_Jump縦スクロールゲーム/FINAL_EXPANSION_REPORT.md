# JUMP INFINITY　v0.7.0 FINAL EXPANSION

2026年12月29日　[ゲーム起動](index.html) ・ [動画・画面・性能比較](final-media/index.html) ・ [動画ファイル](final-media/expansion.mp4) ・ [モード仕様](GAME_MODE_SPEC.md)

今回の機能拡張を完了。正式版の判定は保留。v0.8.0には着手していない。既存の12世界、35種類の足場、12アイテム、7 FEVER、村、住人、生活シミュレーションを引き継いだ。

## 20世界と遊び方

草原 → 巨大樹 → 空中花園 → 雲 → 氷晶 → 夕焼け → 天空遺跡 → 天空の海 → 虹 → 雷雲 → 天空機械都市 → 浮遊城に以下を加えた。既存IDは維持し、標準高度順で進行する。高度はゲーム内の架空の値。各世界にピクセル背景、固有の音列とテンポ、特殊足場の組み合わせ、発見演出、図鑑項目を用意。高高度の直接挑戦は主経路の異なる島への初回着地で達成する。

|段階・高度|世界と実際の画面|特徴|目標着地数|Chromium FPS|WebKit FPS|
|---|---|---|---:|---:|---:|
|A 10,000 m|[成層圏](final-media/chromium12.png)|気球、雲海、空飛ぶ列車、追い風|8|59.67|20.83|
|A 15,000 m|[オーロラ](final-media/chromium13.png)|光のカーテン、拍に連動する光、光の橋|9|59.94|20.51|
|A 20,000 m|[宇宙空間](final-media/chromium14.png)|地球と月、重力倍率0.72の長い滞空|7|60.33|18.19|
|B 25,000 m|[宇宙ステーション](final-media/chromium15.png)|衛星、回転装置、対の周回足場|10|60.33|24.94|
|B 35,000 m|[惑星群](final-media/chromium16.png)|環のある惑星、横位置によって変わる引力|9|60.32|19.98|
|B 50,000 m|[ブラックホール](final-media/chromium17.png)|中心方向の力、渦、主経路と橋|10|60.24|21.61|
|C 75,000 m|[銀河](final-media/chromium18.png)|星雲、流星、星座、光る橋|11|60.29|23.40|
|C 100,000 m|[無限次元](final-media/chromium19.png)|シードと高度で過去世界の背景と足場を再構成。上限なし|16|60.33|22.48|

[A](final-media/A.json) → [B](final-media/B.json) → [C](final-media/C.json) の順に実装・検証。各段階で境界の42 m下から3シードで通過を確認。表のFPSは最終ビルドのWORLD LABで世界を固定した約3秒の短時間標本。[Chromium](final-media/chromium.json) と [Windows WebKit](final-media/webkit.json) の両方で主Canvas不整合とページエラーは0。短い計測では60をわずかに超える場合がある。

## タイトル、モードと表示

[タイトル](final-media/title.png) ・ [空の冒険](final-media/map.png) ・ [チャレンジ](final-media/modes.png) ・ [観戦条件](final-media/auto.png) ・ [観戦中](final-media/watch.png) ・ [観戦メニュー](final-media/paused.png)

ENDLESS、ADVENTURE、TIME ATTACK、FEVER RUSH、TREASURE、MUSIC JUMP、RELAX、DAILY CHALLENGE、AUTO PLAY、FOX VILLAGE の10通り。自動観戦では方式・世界・シードを選び、Ⅱで一時停止、ハイライト再生、UI非表示、終了。画面タップで表示を戻す。保存区分は[モード仕様](GAME_MODE_SPEC.md)に記載。

|SIMPLE|STANDARD|DETAIL|
|---|---|---|
|![簡易](final-media/display0.png)|![標準](final-media/display1.png)|![詳細](final-media/display2.png)|

各表示でシード42、92ステップ時点の高度、座標、生成乱数が一致した。[動画](final-media/expansion.mp4) は実際の配布JSを一定の時刻間隔で描画。自動観戦と左右キーの自動入力で収録。720×1360、15 fps、59.53秒、音声なし。性能測定とは別。

## 100,000 m と限定試験

- [シミュレーション](final-media/simulation.json) は120 Hz固定。地上からシード42で高度の強制変更なしに909,460ステップ目に無限次元へ到達し、919,307ステップで101,000 mまで継続。保持足場は最大22。20世界すべての境界を確認。新8世界の直接挑戦を各3シードで達成し、同じ入力を再生して状態を比較した。
- [到達演出](final-media/achievement.png) と [コレクション](final-media/collection.png) は、通常プレイの高度をテスト用に変更して確認。称号、保存用の画像、祝賀の記録、博物館、ハイライト、スキップと継続を検査した。人が地上からプレイして達成した記録ではない。
- [Chromium](final-media/chromium-ui.json) ・ [WebKit](final-media/webkit-ui.json) で全6チャレンジの終了・再挑戦、日替わり再現、観戦中の自動再開、ハイライト、表示、通常データの分離を確認。落下はテストで意図的に発生させた。TIME ATTACKは別途7,200ステップでの終了を確認。FEVER RUSHは9,000ステップ中7回発動し、連続発動は最長961ステップ。RELAXで敵は0。
- 旧6世界のミッション18件、旧村データ、旧ID、全20世界の旅路保存、バックアップ往復、型検査・本番ビルドを確認。配布JSは196.38 kB、gzip 86.52 kB。旧版の全リプレイ一致、全152アニメーション、村の100日試験は対象外。

## 地上からの10分試験

Windows、Playwright Chromium 148.0.7778.96、1280×900、DPR 1、内部360×680、画質STANDARD固定。DEBUG LAB・安全CPU・シード42。詳細計測を閉じ、通常保存を行わない比較用の設定。各版1回ずつ。試験と収録の一部を並行しており、PCの負荷は同一ではない。

|指標|v0.6.0|v0.7.0|
|---|---:|---:|
|到達高度 m|8,309|8,309|
|平均 FPS|60.001|60.001|
|最初 → 最終の1分 FPS|60.00 → 60.01|59.99 → 60.00|
|低下率|−0.017%|−0.017%|
|最終P95 / P99 ms|17.8 / 18.3|17.7 / 18.2|
|25 ms超フレーム数|13|3|
|毎分のCanvas未復元 最大|0|0|
|メインスレッド処理時間 合計 秒|173.355|176.046|
|強制GC後JSヒープ 開始 → 終了 MB|2.440 → 3.580|2.469 → 3.617|
|発振器ピーク|12|12|

平均・最終55 FPS以上、低下率5%以内、未復元ゼロを達成。ページエラー0。処理時間合計は約1.6%増で、FPSに継続的な低下はなかった。到達高度は新世界の開始前まで。

[旧ログ](benchmark/060-chromium-base-600.json) ・ [新ログ](benchmark/070-chromium-base-600.json) ・ [グラフ](final-media/index.html) ・ [毎分CSV](final-media/performance.csv)

## 高高度の観戦と遷移

[別の実時間3分試験](benchmark/070-chromium-spectate-180.json) はタイトルの自動観戦で無限次元100,000 mから開始。安全CPU、シード42、STANDARD。毎分59.96 / 60.01 / 59.99 FPS、最終102,169 m、最終P95 / P99は17.9 / 19.6 ms。自動再開0、Canvas残数0、最大発振器9、ページエラー0。観戦終了1.5秒後にはタイトルに戻り、稼働発振器0、描画予約1。GC後JSヒープは開始2.391 MB、終了後3.430 MB。

[PERFORMANCE LAB](final-media/panel0.png) ・ [OBJECT MONITOR](final-media/panel1.png) ・ [FRAME ANALYZER](final-media/panel2.png) ・ [測定ログ](final-media/lab.json)

全20世界を200回切り替えた。452入力が再現一致。40回ごとの背景保持は6枚、RGBA換算5.60 MiB。オブジェクトは順に47、44、44、44、43件。強制GC後のJSヒープは3.799、4.078、4.070、4.077、4.121 MB。フレーム終了時のCanvas未復元と復元過多は検出0。33.3 msの間隔を3件記録。GPU、画像デコード、ブラウザ内部のメモリを含まないため長時間の実機評価は残る。

## 残課題と判定

[Windows WebKitの比較](final-media/webkit-study.json) で、草原の旧版18.18、新版22.04 FPS。機械都市は旧版20.44、新版19.70。宇宙空間では通常LAB 20.18 / 22.25、背景省略20.84、既存パネル更新省略21.86、自動観戦32.17 FPS。無限次元の自動観戦は40.30 FPS。各5秒。画面構成や詳細計測の影響が考えられるが原因未確定。全条件の出力後に追加比較のNodeプロセスが終了待ちとなり停止した。ゲームのページエラーは記録されていない。

Chromiumの長時間目標は達成。WebKitの低FPSは未解消。iPhone実機、手動の高高度難易度、長時間の音声・発熱・復帰は未確認。[見送りと次工程](ROADMAP.md) ・ [正式完成の判定項目](RELEASE_CHECKLIST.md)。