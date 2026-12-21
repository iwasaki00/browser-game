import fs from "node:fs";
const root = "results/v094/";
const samples = fs
  .readFileSync(root + "stage2.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((v) => JSON.parse(v));
const weights = Object.values(
  Object.groupBy(samples, (t) => [t.pair, t.counts, t.mode]),
).map((v) => {
  const { pair, counts, mode } = v[0];
  const weight =
    1 +
    v.reduce(
      (s, t) =>
        s +
        (t.fresh && t.logic === "SOLVED" && t.pass
          ? Math.round(t.score / 10)
          : t.key
            ? 1
            : 0),
      0,
    );
  return { pair, counts, mode, weight };
});
fs.writeFileSync(root + "weights.json", JSON.stringify(weights));
