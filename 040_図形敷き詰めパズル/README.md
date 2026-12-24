# SHAPE BANK LAB v1.0.0

**LOCAL COMPLETE ｜ 2026-12-24 ｜ 外部未公開**

ブラウザで図形を回転・反転して、空きや重なりがないように盤面を埋めるパズルです。ローカルの browser-game メニュー040番から起動します。初回はオンラインで読み込み、更新通知が出たら保存後にゲームのタブをすべて閉じて開き直してください。

[開発完了記録](docs/PROJECT_COMPLETION_v1.0.0.md) ・ [既知の制限](docs/KNOWN_LIMITATIONS.md) ・ [変更履歴](CHANGELOG.md)

全250問で一意性とヒント完答を確認しました。iPhone実機固有の受入項目とDUALの主観評価は未確認です。今後は具体的な要望があった場合のみ保守・改善します。

## 現行の問題セット

メニュー040 → 「問題を選ぶ」から「DUAL 全組」または組み合わせを選べます。通常250問（SINGLE 200、DUAL 50）。直接配置では見本をタップして形を切り替えます。無限パズルでもDUALを指定できます。

[操作設計](docs/DUAL_PLAY_DESIGN_v0.9.5.md) ・ [セット構成](docs/PUZZLE_SET_INTEGRATION_v0.9.5.md) ・ [検証報告](docs/TEST_REPORT_v0.9.5.md) ・ [実機受入](docs/IPHONE_ACCEPTANCE_CHECKLIST.md)

npm.cmd test で問題データを照合してから npm.cmd run build で配信版を作成。node browser95.mjs は両ブラウザ、node browser95.mjs --long は連続出題、node integration95.mjs は条件・復元試験。

## 更新確認と過去の資料

更新試験では旧版の dist の中身を %TEMP%\sb040-v95-original-qa に保存し、ビルド後に node offline8.mjs --v95 と node release9.mjs --menu-only を実行します。結果は results/v100/ に保存します。以下の版別記録にある問題数や検証状況は当時のものです。

## v0.9.4 時点の研究

DEBUG LAB の右端にある DUAL SHAPE LAB で2種類の図形を試遊できます。マスを選んで「確定」を押すと種類を自動判定します。研究候補50問は通常の200問と別管理です。

[生成研究](docs/DUAL_GENERATION_RESEARCH_v0.9.4.md) ・ [検証報告](docs/TEST_REPORT_v0.9.4.md) ・ [エンジン設計](docs/DUAL_SHAPE_ENGINE_DESIGN.md)

## v0.9.3 の小型問題

問題選択の MINI から小型70問を遊べます。無限パズルも2～8マスのサイズ指定に対応。

[追加内容](docs/SMALL_SHAPE_EXPANSION_v0.9.3.md) ・ [試験結果](docs/TEST_REPORT_v0.9.3.md) ・ [次版の設計](docs/DUAL_SHAPE_ENGINE_DESIGN.md)

HTTPでbrowser-gameのindex.htmlを開き、040「図形敷き詰めパズル」を選択する。配信先はこのフォルダの dist/index.html。開発時はこのフォルダで npm.cmd ci、npm.cmd run dev の順に実行し、表示されたURLを開く。配信用ファイルは npm.cmd run build で更新する。

## v0.9.2 の操作

画面下の方式名でA〜Dを変更できる。クリア後はそのまま「次の問題へ」を押す。右上の「•••」からお気に入りと解法を開ける。完成作品は自動でギャラリーに登録される。バックアップと復元は設定の「データ管理」にある。

[変更点](docs/UI_SIMPLIFICATION_v0.9.2.md) ・ [画面比較と検証結果](docs/TEST_REPORT_v0.9.2.md)

npm.cmd run ui で現行ビルドの画面寸法とクリア前後の位置を検証する。npm.cmd run rc は研究タブ、親メニューと4操作×4テーマの試験。v0.9.1の退避済みdistは一時ディレクトリの sb040-v91-original-qa に置き、node offline8.mjs --v91 で更新を確認する。

## v0.9.0 から継続する利用条件

正式版候補。iPhone実機は未確認。[最終QA](docs/FINAL_QA_REPORT.md) ・ [受入判定](docs/RELEASE_READINESS.md) ・ [ヒント遅延](docs/HINT_LATENCY_INVESTIGATION.md)

キャッシュ破損を検知したときはオンラインに戻し、該当画面を開き直してからホームの通信表示を再確認する。更新表示が続く場合は040のタブをすべて閉じ、数秒待って再度開く。サイトデータを消すと進捗も消える。設定のJSONLには途中盤面や端末設定は含まれない。

初回は通信可能な状態でゲーム本体を開く。HTTPSまたはlocalhostで「オフライン利用可能」と表示された後は本体のURLから直接起動できる。ホーム画面に追加する際はSafariの共有メニューを使う。更新はホームに戻り全タブを閉じて再起動する。複数タブで編集しない。

達成状況で7つの達成記録を確認できる。タップ方式のマスはTabで移動し、Enterまたはスペースで選択する。設定から問題・作品をJSONLで保存できる。復元失敗時は元データを残す。

- npm.cmd test、npm.cmd run build、npm.cmd run browser、npm.cmd run qa で検証する。試験にはChromeとPlaywright WebKitが必要。node perf6.mjs はヒント計測。耐久試験は npm.cmd run endurance（既定300問・120分、環境変数 BOARDS と MINUTES で変更）。node release9.mjs はメニューと操作方式の組合せ試験。旧版移行には一時ディレクトリの sb040-v7-original-qa と sb040-v8-original-qa に退避した各版の dist 内容が必要。検証は順に単独で実行する。
- [機能監査](docs/FEATURE_COMPLETION_AUDIT.md) ・ [試験結果](docs/TEST_REPORT_v0.9.0.md) ・ [耐久試験](docs/ENDURANCE_TEST_REPORT.md)
- [保存と復元](docs/SAVE_DATA_INTEGRITY_REPORT.md) ・ [PWAと更新](docs/OFFLINE_PWA_DESIGN.md) ・ [実機受入](docs/IPHONE_ACCEPTANCE_CHECKLIST.md)
- [制限事項](docs/KNOWN_LIMITATIONS.md) ・ [正式版までの工程](docs/RELEASE_ROADMAP.md)

## 遊び方

- 「旅を進める」から全5章を自由に選ぶ。従来の「問題を選ぶ」からも同じ進捗を更新できる。
- 「おすすめ」で選び方と個人化の開始件数を変更する。「達成状況」で章ごとの進捗、図形、作品を確認する。
- 「チャレンジ」では7種類から選ぶ。ホームに戻ると中断し、同じメニューから再開できる。
- 「図形収集」で図形をタップし、既存問題を選ぶか、条件を指定して生成する。
- ギャラリーでは作品の詳細や同じ図形の作品を比較できる。

[出題・保存の設計](docs/JOURNEY_v0.7.0.md) ・ [検証結果](docs/TEST_REPORT_v0.7.0.md) ・ [画面例](results/v7/screenshots/)

## 基本操作

見本の図形を回転・反転し、重なりや空きがないように盤面を分ける。入門から開始できる。困ったら段階ヒント、練習には10レッスンを使う。

- A は縦横にドラッグして選択。B はマスをタップしてから確定。
- C は見本を合わせ、指を離して配置。D はマスの間に境界線や結合線を引く。線はひと筆ずつ戻せる。
- 今日のパズルは日本時間の日付で決まり、通常の途中盤面とは別に保存する。完成作品はギャラリーで見返せる。

設定でテーマ、操作、拡大、通知、ヒント、記録、演出、効果音を調整する。初期状態は消音。JSONLのバックアップは問題・作品・進捗を含む。端末別の設定、途中盤面、操作ログは含まない。研究画面は設定の DEBUG LAB またはURL末尾の ?lab から開く。従来の14タブと DUAL SHAPE LAB。

[操作設計](docs/GAME_UX_DESIGN_v0.6.0.md) ・ [テスト](docs/TEST_REPORT_v0.6.0.md) ・ [モバイル](docs/MOBILE_UX_REPORT_v0.6.0.md) ・ [ヒント計測](docs/HINT_PERFORMANCE_REPORT_v0.6.0.md)

## v0.5.0

040番のホームは通常プレイ用。遊び方・推理レッスン、4つの操作方式、段階式ヒント、メモを使える。クリア後または正解表示後に解き方を再生できる。自動エラー表示と記録の設定はホームの「設定」にある。

研究用の DEBUG LAB（?lab）では既存12タブに加え、HINT LAB で途中状態の検証、PLAYER ANALYTICS で端末内記録の分析・出力ができる。大規模な実験は通常プレイから実行しない。

npm.cmd test、npm.cmd run build、npm.cmd run browser の順で検証。node lessons.mjs は既存セットから教材を再生成、node study5.mjs は限定研究用。設計と結果は [ヒント](docs/HINT_ENGINE_DESIGN.md)、[教材](docs/TUTORIAL_DESIGN.md)、[境界](docs/BOUNDARY_MODE_DESIGN.md)、[記録](docs/PLAYER_ANALYTICS_DESIGN.md)、[モバイル表示の検証](docs/MOBILE_UX_REPORT_v0.5.0.md)、[テスト](docs/TEST_REPORT_v0.5.0.md) を参照。

## v0.4.0

リポジトリの040番をHTTPで開くと通常プレイに入る。初期セットは入門30・初級50・中級50。設定から操作方法を選べる。端末内に保存されるため、サイトデータを消す前に DEBUG LAB → PUZZLE BANK で問題をバックアップする。進行中のゲームは対象外。

開発は npm.cmd ci、npm.cmd run dev。検証は npm.cmd test、npm.cmd run build、npm.cmd run browser。実験は node bench4.mjs、node study4.mjs、node report4.mjs。初期セットを再作成する場合は node makeSet.mjs の後に再ビルドする。詳細は [テスト報告](docs/TEST_REPORT_v0.4.0.md) と [構造研究](docs/STRUCTURAL_RESEARCH_REPORT.md) を参照。

## v0.3.0

通常はリポジトリのメニューから 040 を選ぶ。開発時はこのフォルダで npm.cmd ci、npm.cmd run dev。配布用 dist は npm.cmd run build で更新する。

- DIFFICULTY LAB は図形ID 0で自動選択。EXPERTは上限L8。条件に合わない近似問題は目標と実際の分類を分けて表示する。
- EVOLUTION LAB は GENERATOR の親候補条件・変異を使い、系統ごとに子を選ぶ。最新の一意解も指定可能。
- LOGIC LAB はL1〜8と仮定深度を設定できる。手動推理と標準順の段階比較は別に実行。QUALITY LAB は操作量と推理根拠を表示する。
- SHAPE RANKING の並べ替えで難易度別の旧実績、充填率、速度、非重複生成率を確認し、難易度指定へ転送できる。GENERATOR の詳細設定には自動探索した重みも用意した。
- PLAY の記録は任意。端末内で保存・再開・出力が可能。自動判定へのフィードバックは行わない。

検証は npm.cmd test、npm.cmd run build、npm.cmd run browser の順。研究用CLI は npm.cmd run audit:legacy、npm.cmd run study、node extended.mjs、node review.mjs。旧実績 results/screen.json を保持する。results/v3 に各条件の途中結果がある場合は再利用する。全件を再測定する場合はあらかじめ results/v3 を別名で保管し、各コマンドを順番に実行する。review.mjs は実験Bの追加検証を再実行する。新しい結果の画面反映には再ビルドが必要。

[検証結果](docs/TEST_REPORT_v0.3.0.md) ・ [実験比較](docs/HARD_PUZZLE_RESEARCH.md) ・ [難易度v2](docs/DIFFICULTY_ENGINE_V2.md) ・ [推理](docs/ADVANCED_LOGIC_DESIGN.md) ・ [A7](docs/ADAPTIVE_GENERATOR_DESIGN.md) ・ [進化](docs/EVOLUTION_ENGINE_DESIGN.md) ・ [記録](docs/PLAY_METRICS_DESIGN.md)

## v0.2.0 の使い方

- GENERATOR で HYBRID と MUTATION を選択可能。親方式、変異、重みは詳細設定にある。
- LOGIC LAB は最新生成問題の推理を再生する。手順をクリックするとその時点へ移動する。推理レベルを変更して推理開始で再実行。候補番号で対象配置を重ねて表示できる。
- QUALITY LAB は履歴を標準L4で比較。目標・閾値・配点を変更して再評価。順位ボタンから PLAY へ移動する。
- SHAPE RANKING は保存済み実験の結果を20件ずつ表示。BEST は総合点で選んだ方式。詳細から生成設定へ転送する。
- BATCH TEST の ALL は旧4方式、A1〜A6 は全方式。実行中に IndexedDB へ自動保存し、停止後も出力できる。再開は同じブラウザ・同じオリジンで元と同じ条件を入力し「同じ設定で再開」を押す。保存枠は1つ。新しい実験の保存で更新される。
- CLI は npm.cmd run screen で全実験を実行。1方式・1図形ごとに results/progress.ndjson に追記する。再実行で同じ設定の完了グループをスキップする。新規測定には既存 results を別名で保管してから起動する。node examples.mjs は補助探索、node report.mjs は集計検査・ランキング出力用。画面への反映は再ビルドする。npm.cmd run experiment は旧条件用。

[検証結果](docs/TEST_REPORT_v0.2.0.md) · [ランキング](docs/SHAPE_RANKING_REPORT.md) · [6方式比較](docs/GENERATOR_COMPARISON_v0.2.0.md) · [論理解法](docs/LOGICAL_SOLVER_DESIGN.md) · [難易度](docs/DIFFICULTY_ANALYSIS.md) · [品質](docs/QUALITY_ENGINE_DESIGN.md)

図形敷き詰めパズルの生成・検証用ラボ。独自の問題と画面を使い、同じ図形を複数回置いて有効マスを埋める。初期設定は6マス × 8個、COMPACT、シード21。

## 起動

Node.js 25.9.0 と npm 11.12.1 で検証。PowerShell でリポジトリ直下から実行する。

```powershell
Set-Location '040_図形敷き詰めパズル'
npm.cmd ci
npm.cmd run dev
```

表示されたローカルURLを開く。同一の信頼できるLANでiPhoneから試す場合は npm.cmd run dev -- --host 0.0.0.0 を使い、表示された Network URL を開く。確認後は Ctrl+C で終了する。

## DEBUG LAB

- PLAY で明るいマスをタップまたはドラッグ。選択中は黄、再タップで選択解除。正しい形は自動確定。配置済みのマスを押すと領域を削除できる。正解表示中は編集を停止する。
- GENERATOR で図形と条件を決め「生成・検証」。一意解のみを外すと複数解なども確認できる。「PLAY で開く」で現在のプレイ内容を置き換える。JSON は生成解・探索結果を含む。
- SOLVER は直近の生成問題を使用する。上限を変更し「探索開始」。候補番号で配置、候補数で各マスの初期候補数を確認。複数解のときは別解比較を使う。
- BATCH TEST は ALL で4方式を同じシード列で比較。サイズ巡回時はサイズ、個数、図形番号の順に進む。シードは開始値から件数分を使う。中止時も受信済みの結果を出力可能。
- SHAPE LIBRARY で図形を選び、変換パターンを確認して生成設定へ送る。狭い画面ではタブ列を横スクロールできる。

## 検証と配布

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run browser
npm.cmd run experiment
npm.cmd run preview
```

build は tsc と Vite。browser はインストール済みの Google Chrome を使い、ビルド済み dist を一時配信する。experiment は集計表を標準出力へ表示する。静的配布では dist **の中身**を GitHub Pages の公開先に配置する。相対パスのためサブディレクトリに対応。Worker を使用するため HTTP(S) で開く。公開操作や他のゲームのメニュー変更は本プロジェクトに含めない。

[実験結果](docs/TEST_REPORT_v0.1.0.md) · [仕様](docs/SPECIFICATION.md) · [構成](docs/ARCHITECTURE.md) · [生成](docs/GENERATOR_DESIGN.md) · [探索](docs/SOLVER_DESIGN.md) · [制限](docs/KNOWN_LIMITATIONS.md) · [今後](docs/ROADMAP.md)
