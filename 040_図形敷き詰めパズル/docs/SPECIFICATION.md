# 仕様 v0.3.0

3〜8マスの1形状。図形数は通常2〜20、研究用に最大40。既存の公開形式を維持。生成・評価の追加項目は DIFFICULTY_ENGINE_V2、ADVANCED_LOGIC_DESIGN、ADAPTIVE_GENERATOR_DESIGN、EVOLUTION_ENGINE_DESIGN に記載する。任意の端末内記録は PLAY_METRICS_DESIGN に記載。以下は旧版の基本仕様。

## v0.2.0

既存の format 1 を拡張。生成方式に HYBRID と MUTATION を追加。親のキー、親評価点、親準備時間、変異種別を記録。公開問題に対する論理推理は別の Logic データ。LOGIC LAB の JSON は公開情報と推理過程、代表例は問題全体と推理過程を保持する。一意性・論理完了・品質採用を区別する。詳しくは LOGICAL_SOLVER_DESIGN、DIFFICULTY_ANALYSIS、QUALITY_ENGINE_DESIGN を参照。

図形は上下左右で連結した3〜8マスの自由ポリオミノ。1問1種類、2〜20個。初期図形は次の6マス。

```text
.XX.
XXXX
```

回転可なら90度刻み。反転のみ可の場合は左右反転を追加する。回転も可なら上下反転を含む全8変換を重複排除する。領域の順序と色は問わない。外部マスは選べず、有効マスの全被覆でクリア。通常生成は一意解限定。実験では他の結果も観察する。

## 問題JSON

format 1、version 0.1.0。座標は p = y × 1024 + x の整数。正規化後は左上を (0,0) とする。cells は有効マス、shape は図形、r と f は回転・反転可否。total は有効面積。config に mode、count、seed、最大幅・高さ、目標比、試行数、時間上限と探索上限を保存する。id は方式、シード、試行番号と座標列による表示識別子。比較には hash を使う。

parts は生成領域。result.answers はソルバーの発見解（最大2）。unique は true / false / null（未確定）。result.rows は全候補、counts は cells 順、forced は初期に候補1つのマスから強制される異なる配置数。quality の w,h,area,density,ratio,perimeter,holes,tips,connected は幅、高さ、矩形面積、充填率、幅÷高さ、境界辺総数、閉じた空白成分数、隣接1マスの突起数、連結性。穴の周囲も境界に含める。

時間はミリ秒。elapsed は再試行込み、generateMs はそのうち探索以外。result.ms は採用試行の探索。再現には config と同じバージョンを使用する。
