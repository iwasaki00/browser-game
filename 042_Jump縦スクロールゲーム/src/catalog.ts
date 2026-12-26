// Display name, badge, face, unlock row, action, targeting rule
export const book = {
  normal: ["通常", "■", "#51b83c", 0, "自動ジャンプ", "固定"],
  moving: ["移動", "↔", "#23b9df", 1, "左右に往復", "着地時の正弦波"],
  crumble: ["崩壊", "⚡", "#d57743", 1, "一度だけ踏める", "未使用時"],
  spring: ["バネ", "↑", "#ff9b20", 1, "高く跳ねる", "固定"],
  vanish: ["消滅", "◌", "#bf9def", 6, "点滅後は通過", "出現時間"],
  ice: ["氷", "❄", "#70dcff", 5, "着地後に滑る", "制動低下"],
  trampoline: ["トランポリン", "◎", "#f8589e", 4, "中央で最大反発", "中心距離"],
  warp: ["ワープ", "➜", "#ab7bff", 12, "線の先へ転送", "出口は一方通行"],
  orbit: ["回転", "↻", "#66ddbc", 17, "対の島が周回", "円軌道"],
  chain: ["連鎖", "✦", "#ff9363", 14, "周囲の島が広がる", "初回のみ"],
  rocket: ["ロケット", "▲", "#ff505a", 20, "島ごと急上昇", "終点から通常跳躍"],
  secret: ["秘密", "?", "#98acfa", 10, "近づくと出現", "近接時"],
  rebound: ["落下反発", "⇈", "#ff6683", 8, "速く落ちるほど高く", "落下速度"],
  balloon: ["巨大風船", "●", "#ff8cce", 13, "浮上し3回で破裂", "上昇を予測"],
  seesaw: ["シーソー", "↗", "#ffb470", 19, "端ほど横に弾む", "中心からの符号"],
  split: ["分裂", "⑂", "#c596fc", 15, "左右の小島に分裂", "一度だけ"],
  grow: ["成長", "＋", "#79e171", 7, "時間と共に広がる", "現在幅"],
  note: ["音符", "♪", "#ffcc43", 3, "順に踏んで演奏", "固定"],
  copy: ["コピー", "▣", "#5cceed", 16, "上に複製・最大3回", "空き位置"],
  roulette: ["ルーレット", "◆", "#ff85aa", 22, "音・反発・拡張の抽選", "固定"],
} as const;
export type Kind = keyof typeof book;
export const kinds = Object.keys(book) as Kind[];
export const stars = ["風の帆", "山猫の耳", "雲の鍵", "双葉", "夜の翼"];
export const patterns = [
  [0, 60, 0],
  [0, -55, 55],
  [0, 0, 65],
  [0, 65, -55],
  [0, -70, -15],
];
export const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
export function metrics() {
  return Object.fromEntries(
    kinds.map((k) => [
      k,
      {
        seen: 0,
        hits: 0,
        cpu: 0,
        total: 0,
        max: 0,
        combos: 0,
        falls: 0,
        reject: 0,
        ms: 0,
      },
    ]),
  );
}
