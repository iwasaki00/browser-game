# SHAPE BANK LAB v0.3.0

## v0.3.0

通常はリポジトリのメニューから 040 を選ぶ。開発時はこのフォルダで npm.cmd ci、npm.cmd run dev。配布用 dist は npm.cmd run build で更新する。

- DIFFICULTY LAB は図形ID 0で自動選択。EXPERTは上限L8。条件に合わない近似問題は目標と実際の分類を分けて表示する。
- EVOLUTION LAB は GENERATOR の親候補条件・変異を使い、系統ごとに子を選ぶ。最新の一意解も指定可能。
- LOGIC LAB はL1〜8と仮定深度を設定できる。手動推理と標準順の段階比較は別に実行。QUALITY LAB は操作量と推理根拠を表示する。
- SHAPE RANKING の並べ替えで難易度別の旧実績、充填率、速度、非重複生成率を確認し、難易度指定へ転送できる。GENERATOR の詳細設定には自動探索した重みも用意した。
- PLAY の記録は任意。端末内で保存・再開・評価・出力が可能。自動判定へのフィードバックは行わない。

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
