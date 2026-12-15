import { defaults, modes } from "./src/generator.ts";
import { trial, summary } from "./src/stats.ts";
import { S } from "./src/geometry.ts";

const experiments = [
  modes.map((mode) => [mode, { mode }, 1000]),
  [2, 4, 6, 8, 10, 15, 20].map((count) => [count, { count }, 100]),
  [3, 4, 5, 6, 7, 8].flatMap((n) => {
    const bar = Array.from({ length: n }, (_, i) => i);
    const bent = [...bar.slice(0, -1), S];
    return [
      [n + " I", { shape: bar }, 100],
      [n + " L", { shape: bent }, 100],
    ];
  }),
];
const fmt = (n) => n.toFixed(4);
for (const group of experiments) {
  const until = performance.now() + 120000;
  console.log(
    "|条件|試行|成功|一意|複数|時間切れ|重複|充填%|平均幅×高さ|平均ノード|生成ms|探索ms|探索p95|最大ms|",
  );
  console.log("|---|" + "---:|".repeat(13));
  for (const [name, options, n] of group) {
    const rows = [];
    for (let seed = 1; seed <= n && performance.now() < until; seed++)
      rows.push(trial({ ...defaults, ...options, seed }));
    const a = summary(rows);
    console.log(
      "|" +
        [
          name,
          a.n,
          a.success,
          a.unique,
          a.multiple,
          a.timeout,
          a.duplicates,
          (a.density[0] * 100).toFixed(1),
          a.w[0].toFixed(2) + "×" + a.h[0].toFixed(2),
          a.nodes[0].toFixed(2),
          fmt(a.gen[0]),
          fmt(a.solve[0]),
          fmt(a.solve[2]),
          fmt(a.solve[3]),
        ].join("|") +
        "|",
    );
  }
  console.log();
}
