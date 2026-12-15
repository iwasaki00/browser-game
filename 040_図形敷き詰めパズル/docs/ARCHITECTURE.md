# 構成

v0.3 は advanced.ts と logic.ts が推理、difficulty.ts が評価、adaptive.ts が選択と進化、metrics.ts が任意記録を担当する。Worker は1回の要求につき結果を返し、A7と進化では進捗も通知する。CLI とブラウザで同一の生成関数を呼ぶ。研究結果は静的JSONとして必要時に読み込む。

v0.2.0 では logic.ts が公開問題から推理を記録し、quality.ts が正解との事後照合、品質と同値性の判定を行う。worker.ts は生成と推理を実行し、main.ts が再生、履歴と IndexedDB の保存を管理する。screen.mjs は Node から同じ trial を呼ぶ。results/screen.json はビルド時に遅延ロード用の別ファイルになる。以下は旧版の構成。

- geometry.ts は符号付き整数座標、正規化、二面体変換、列挙、洪水法による連結性と穴の判定を担う。1マスから隣に1マスずつ追加し、変換後の座標列の辞書順最小値をキーとして重複を除く。最大160マスなので移動中の負座標も幅1024で分離できる。
- generator.ts は設定から盤面と生成解を作る。solver.ts の verify で検証後に公開情報だけを solve に渡す。両者とも DOM に依存しない。
- stats.ts は試行と集計の共通実装。experiment.mjs と worker.ts が利用する。統計の分位点は nearest rank。成功0件の空分布には0を表示する。
- main.ts がフォーム、プレイ履歴と Worker を管理する。通常1本、一括は1〜4本。各 Worker が1試行を返すごとに次の仕事を渡す。UI 集計は約350msごとに更新する。中止時は実行中の Worker を破棄し、受信済みの行だけ保持する。
- tests.mjs は Node の TypeScript 型除去を利用。browser.mjs は Chrome で本番出力を検証する。ランタイムの外部通信・ストレージは使わない。
