# JUMP INFINITY v0.8.0　FINAL POLISH

[ゲームを起動](index.html) ・ [操作説明書](USER_GUIDE.md) ・ [モードの選び方](GAME_MODE_SPEC.md) ・ [検証結果](TEST_REPORT.md) ・ [完成判定](RELEASE_CHECKLIST.md)

PCでは配布フォルダ内の index.html を開き、スマホでは配信先のURLを開く。「ゲーム開始」で自動ジャンプ。← →、A / D、または画面の左右を長押しして移動する。移行前はタイトルの「記録の管理」でJSONを保存する。

開発用は npm.cmd run dev、本番ビルドは npm.cmd run build、変更箇所の確認は node polish-test.mjs。実行には依存関係とPlaywrightのChromium・WebKitが必要。iPhoneの基本動作は[ユーザー確認済み](IPHONE_ACCEPTANCE_TEST.md)。以下は旧版の記録。

# JUMP INFINITY v0.7.0　FINAL EXPANSION

[ゲームを起動](index.html) ・ [遊び方](GAME_MODE_SPEC.md) ・ [動画と性能グラフ](final-media/index.html) ・ [検証報告](FINAL_EXPANSION_REPORT.md)

PCでは同梱の index.html をブラウザで開き「ゲーム開始」。dist/game.js と style.css を同じ配布構成で置く。自動ジャンプ中に左右キーまたは A / D で移動する。タッチでは左右を長押し。ローカル開発は npm.cmd run dev、再ビルドは npm.cmd run build。保存はブラウザと起動元ごとに異なるため、移行前に村の「くらし → 記録の管理」でバックアップする。

全20世界。新しい8世界は「空の冒険」と「自動観戦」からも開始可能。チャレンジ6種は独立記録。通常プレイの100,000 m到達が称号「無限の旅人」の条件。詳細は [正式完成の判定項目](RELEASE_CHECKLIST.md) を参照。以下は旧版の記録。

# JUMP INFINITY v0.6.0　WORLD EXPANSION & SKY ADVENTURE

[ゲームを起動](index.html) ・ [動画と性能グラフ](adventure-media/index.html) ・ [実装と検証](SKY_ADVENTURE_REPORT.md)

「プレイ」は地上からの冒険。「空の冒険」は6世界のミッションを自由に選べる。左右キーか A / D、スマホは画面の左右を長押し。自動ジャンプで印の付いた足場を狙う。直接挑戦では秘宝だけが村に残り、最高高度や通常の冒険回数には含まれない。

秘宝を手に入れたら「村へ → くらし → キツネの冒険隊」で隊長と行き先を指定して派遣する。村で帰還を待つと測量が完了。秘宝と測量が揃った世界では光が舞い、村に灯りが増える。

起動は同梱の index.html。再ビルドは npm.cmd run build。対象試験は node adventure-test.mjs、node adventure-ui.mjs、node sky-expansion.mjs final、node adventure-lab.mjs。

# JUMP INFINITY v0.5.2　PERFORMANCE RECOVERY & DIAGNOSTICS

[ゲームを起動](index.html) ・ [実測グラフ](benchmark/index.html) ・ [調査報告](PERFORMANCE_ROOT_CAUSE.md) ・ [PERFORMANCE LABの手順](PERFORMANCE_LAB_GUIDE.md)

足場描画で保存したCanvas状態が復元されず、フレームをまたいで積み重なる問題を修正した。物理は120 Hzのまま。操作や村のセーブ形式に変更はない。

タイトルから DEBUG LAB → PERFORMANCE LAB を開き「計測開始」を押す。「入力録画」と「再生」で同じ冒険を見比べられる。「JSON」は調査用の出力で、村のバックアップはこれまでどおり「村へ → くらし → 記録の管理」から行う。

[検証した範囲](TEST_REPORT.md)　[未確認事項](KNOWN_ISSUES.md)　[計測の条件](PERFORMANCE_REPORT.md)

# JUMP INFINITY v0.5.1　LIVING VILLAGE EVOLUTION

[ゲームを起動](index.html) ・ [動画・画面・性能グラフ](living-media/index.html) ・ [開発結果](LIVING_REPORT.md) ・ [村の遊び方](VILLAGE_SPEC.md) ・ [動画 66秒](living-media/living.mp4) ・ [全員の動作 4秒](living-media/gallery.mp4)

冒険の操作は左右移動だけ。キーボードの矢印や A / D、スマートフォンでは画面の左右を長押しする。「プレイ」で出発し、「もう一度」で再挑戦できる。「村へ → くらし」から次の機能を開く。

- **相関図、キツネの日記、村の新聞** で住人の交流や最近の発見を読む。
- **小さな冒険** で住人の探索を観戦。**空の地図** で自分の旅路を確認し、訪れた世界へ練習に行く。いずれも通常の記録は増えない。
- **発展の記録** で以前の村を再現。**観察モード** で住人を追い、UIを隠す。画面をタップすれば戻せる。
- **動作図鑑** で8種類×19動作を比較。**記録の管理** でJSONを保存・復元する。
- **VILLAGE LAB** は試験専用。通常の村と分けて、施設、祭り、人数、時間、植物の成長などを試せる。

![天空都市の例](living-media/level-4.png) ![相関図](living-media/friends.png)

Node.js 25.9.0 で検証。初回は `npm.cmd ci`、開発は `npm.cmd run dev`、配布は `npm.cmd run build`。静的配布に必要なのは index.html、style.css、dist/game.js。検証は [試験記録](TEST_REPORT.md)、[性能](PERFORMANCE_REPORT.md)、[制約](KNOWN_ISSUES.md) を参照。動画はLABで条件を設定した実際のゲーム画面で、無音。

---

# JUMP INFINITY v0.5.0　FOX VILLAGE

[ゲームを起動](index.html) · [遊び方と仕様](MASTER_SPEC.md) · [試験](TEST_REPORT.md) · [制約](KNOWN_ISSUES.md)

タイトルか結果画面で「村へ」を選ぶ。住人と衣装を選んだら、下の黄色いボタンで冒険に出発。初めての冒険では、60 m 以降に出る「救出」のキツネに触れてみよう。落下して結果が出ると、仲間が村に引っ越してくる。

- 「住人」で8種類の加入条件と個別記録を確認。「個性を使う」は初期状態でオフ。標準と個性ありの最高高度はキツネごとに分けて記録する。タイトルの BEST は共通。
- 「施設」で10施設の開放条件を確認。空中花園に到達すると庭園、天空の海で水族館が開く。建物を直接タップしても入れる。
- 「着替え」で帽子や翼、軌跡などを変更。村 Lv.2 から組み合わせを3着まで保存できる。
- 既存の記録を引き継ぐには同じブラウザと同じ配信元で開く。村のデータは localStorage の `ji5.village` に保存する。

![始まりの浮島](village-start.png) ![天空都市のテストデータ](village-city.png)

開発環境は Node.js 25.9.0。初回は `npm.cmd ci`、開発時は `npm.cmd run dev` を実行する。配布用の更新は `npm.cmd run build`。自動試験は `npm.cmd test`、村の画面試験は `npm.cmd run browser:village` を使う。画面試験には Playwright の Chromium と WebKit が必要。

---

# JUMP INFINITY v0.4.0　WORLD INFINITY & SKY EXPLORER

[起動](index.html) · [動画 17秒・無音](sky-demo.mp4) · [世界仕様](WORLD_SPEC.md) · [試験](TEST_REPORT.md) · [性能](PERFORMANCE_REPORT.md) · [制約](KNOWN_ISSUES.md)

左右矢印・A/D、または画面左右の長押しでキツネを操作。ジャンプは自動。設定ではドラッグや傾き、効果音とBGM、画質を変更できる。傾きはHTTPSで許可して使う。約920mから現れるゲートに着地して世界を選ぶ。通常足場を渡ってもよい。海ではクジラの背から左右入力で離れられる。タイトルの SKY MUSEUM で発見を確認。

## 開発と再現

Node.js 25.9.0 で検証。プロジェクト直下で npm.cmd ci → npm.cmd run dev → 表示されたURLを開く。npm.cmd run build で型検査と配布用 dist/game.js 更新。静的配布時は index.html、style.css と dist を同じ階層構造で置く。

DEBUG LAB → WORLD LAB で世界・高度・天候・試験を選び「ここから開始」。プレイ中に行き先を変えて「選択世界へ遷移」で背景と曲を比較。CPUや一時停止も併用できる。自然生成での再現は [試験記録](TEST_REPORT.md) を参照。旧版のシード例は旧版専用。

![草原](sky-1.png) ![巨大樹](sky-2.png) ![空中花園](sky-3.png)
![雲](sky-4.png) ![氷晶](sky-5.png) ![天空の海](sky-6.png)

---

## 旧版資料

# JUMP INFINITY v0.3.0　MIRACLE ACTION & FEVER

[ゲームを起動](index.html) · [仕様](MASTER_SPEC.md) · [検証](TEST_REPORT.md) · [制約](KNOWN_ISSUES.md)

キツネは自動でジャンプ。キーは左右矢印またはA/D。スマホは左右長押しが初期設定で、ドラッグ・傾きも選択可能。傾きはHTTPS環境推奨。通常プレイは左右移動だけで全効果が発動する。足場の中央でPERFECT、端でEDGE SAVE。コインを同じ組で5枚集めるとAIR LINK。ゲージが満ちると直近のプレイに応じてFEVERが始まる。

「設定」内の図鑑で評価表示と振動を切り替え、発見済みの星座の音を再生できる。結果画面のPLAY MUSICは直近96音。ハイライト再生中の記録は通常記録に反映されない。

## 再現してみる

1. DEBUG LAB → ACTION LAB / DISCOVERY を開き、シード42を入力。「特殊島を狙うCPU」はオフ、方式を「安全」にする。
2. CPU ON → シード再生成。初期パラメータで手動介入せず観察。約10.28秒でマグネット、13.57秒と16.75秒でコメットロケット、17.37秒でGOLD FEVER。
3. 同じ42で「コイン」を選び再生成すると、約4.22秒のMUSIC FEVERから4.44秒のトレジャーパラソルへつながる。
4. 「8方式を探索」で指定シードを方式ごとに20秒相当走らせる。結果の点数は候補を絞るための指標。「上位再生」で最上位の短い場面を確認。
5. 「停止」→「直近を再生」で直前の入力を再生する。停止したままLIGHT、STANDARD、EXCITINGを切り替え、同じ場面を比較。評価1〜5はLAB専用に保存。
6. 「発動」「合体試験」はステージを再開始。「取得」は現在の場面で発動。「障害物」は試験用。「旧版比較」はアクション追加分を停止してv0.2の氷や連鎖を比較する。

## 開発

Node.js 25.9.0で検証。初回は npm.cmd ci、開発は npm.cmd run dev。npm.cmd run build で型検査と dist/game.js 更新。配布は index.html、style.css、dist/game.js。ローカル保存の安定性を重視する場合はHTTP配信を利用する。

- npm.cmd test　評価・FEVER・アイテム・リプレイと影響範囲の物理・生成テスト
- node ice.mjs　旧/新CPUの氷の比較
- node survey.mjs　20シード×8方式の探索
- npm.cmd run browser　Chromium / WebKitの操作・保存テスト
- node perf.mjs　2環境×2条件×45秒の連続測定

以下は以前の版の記録。現行の設定・結果は上記リンクを参照。

---

## 旧版資料

# JUMP INFINITY v0.2.0　PLATFORM LAB & MIRACLE CHAIN

[ゲーム起動](index.html) · [足場仕様](MASTER_SPEC.md) · [検証と統計](TEST_REPORT.md)

index.html を開いて「プレイ」。緑の通常足場をたどるか、アイコン付きの特殊足場を連続で踏む。最高高度とコンボ点は別記録。星は同じ組の1→2→3の順で取得し、設定の「記録・星座」で発見日を確認できる。操作は引き続き左右だけ。

- DEBUG LAB の PLATFORM LAB で20種類のボタンを選ぶと個別開始。3つの選択欄と「3連配置」で組み合わせを試せる。物理・生成の設定は折りたたみ内。調整後は再生成する。
- 「生還テスト」は画面下の反発島に落下する状態で始まる。「星座テスト」はシードを5で割った余りで形を選ぶ。「♪ 試聴」は押すたびに次の音へ進む。
- 通常ゲームで落下した後、同じタブのLABで「落下前から練習」→「再開」。記録・星座には反映しない。
- 再現例は初期値で停止中に「特殊島を狙うCPU」をチェック、CPU ON、シード42または43を入力し「シード再生成」。途中で手動操作や設定変更をしない。42では4着地目で3音、16着地目でロケット。43では53着地目で32連鎖。
- 「生成検証」も特殊優先の選択に従う。足場統計は現在のプレイ単位。npm.cmd test で通常と特殊の両方を検証する。ブラウザー試験前は npm.cmd run build を実行する。

以下の旧版資料は共通の起動・基本操作の参考。現行の数値、制約は上記リンクを参照。

---

## 旧版資料

# JUMP INFINITY　v0.1.0 CORE JUMP

キツネを左右に動かし、空に浮かぶ島を登る縦型アクション。042フォルダー内だけで動作する。親メニューへの登録や外部通信は不要。

## 起動

Windowsではビルド済みの index.html をブラウザーで開く。配布時は index.html、style.css、dist/game.js の位置関係を維持する。GitHub Pagesでは042のフォルダーをそのまま配信できる。file URLでは保存の挙動がブラウザーに依存するため、開発・記録検証にはHTTPを推奨。

開発はこのフォルダーで Node.js 22.13以上を使用。検証環境は25.9.0。

```powershell
npm.cmd ci
npm.cmd run dev
```

表示されたローカルURLを開く。変更後は npm.cmd run build で型検査し、dist/game.js を更新する。Vite開発時は src/main.ts に自動で切り替わる。

## 遊び方

「プレイ」で開始。足元が島の上面を下向きに通過すると自動ジャンプ。緑は通常、水色の矢印は移動、茶色の亀裂は一回限り、黄色はバネ。端を越えると反対側に出る。下に落ちたら「もう一度」。最高地点10pxごとに1m。最高記録だけを端末のlocalStorageに保存。

設定はタイトルまたは右上のⅡから開く。PCは矢印・A/D、またはマウス位置を追うモード。スマホは画面左右の長押し、押し始めからのドラッグ、端末の傾き。傾きはHTTPSで縦持ちし、設定から許可して自然な姿勢で基準を合わせる。取得できない場合は左右タッチに戻る。LAN内の通常のHTTPは傾き検証に不向き。

## DEBUG LAB

タイトルから入ると専用セッションが始まる。スマホでは下側のパネルをスクロール。CPU ONで通常ルートを追従。停止後の1コマは1/120秒、スローは1/4速。初期値復元でシード42に戻る。個別の足場ボタンは最初の着地先を変更して再開する。

物理値の単位はpx、秒、角度は度。跳躍高を動かすと初速を10刻みで再計算する。初速は次のジャンプから反映。画面上端からの開始位置を%で指定。間隔は生成の基準値で、実際の配置は高度・乱数・跳躍力で変わる。調整後はシード再生成で全段に適用。点線は無入力時の足元、緑は静止からの横移動の目安、赤は接触線と通常ルート。

「生成検証」は一時停止し、指定値から連続10シードを各60段検査。CPU失敗と手動落下は別集計。終了で通常設定に復帰する。

## 検証

```powershell
npm.cmd run check
npm.cmd run build
npm.cmd test
npx.cmd playwright install chromium webkit
npm.cmd run browser
```

ブラウザー導入は初回のみ。browser.mjs は一時的なローカルHTTPサーバーを使用。詳細は [検証報告](TEST_REPORT.md) と [既知の制約](KNOWN_ISSUES.md) を参照。
