import fs from "node:fs";
const read = (k) =>
  fs
    .readFileSync("results/v4/" + k + ".jsonl", "utf8")
    .trim()
    .split("\n")
    .map(JSON.parse);
const rows = read("study"),
  out = {};
function summarize(key, a) {
  const u = a.filter((x) => x.status === "UNIQUE");
  function avg(b, k) {
    const v = b.map((x) => x[k]).filter(Number.isFinite);
    return +(v.reduce((s, n) => s + n, 0) / v.length).toFixed(4);
  }
  const n = (s) => a.filter((x) => x.status === s).length;
  const grades = {};
  for (const r of u) grades[r.grade] = (grades[r.grade] || 0) + 1;
  out[key] = {
    n: a.length,
    generated: a.length - n("FAILED"),
    solved: u.length + n("MULTIPLE"),
    unique: u.length,
    distinct: new Set(u.map((x) => x.key)).size,
    none: n("UNSOLVABLE"),
    limit: n("TIMEOUT") + n("NODE_LIMIT"),
    grades,
    ms: avg(a, "ms"),
    density: avg(a, "density"),
    ...Object.fromEntries(
      [
        "score",
        "forced",
        "conflict",
        "cuts",
        "candidates",
        "chain",
        "local",
        "forms",
        "holes",
        "perimeter",
      ].map((k) => [k, avg(u, k)]),
    ),
    delta: avg(
      u.filter((x) => x.base).map((x) => ({ d: x.score - x.base.score })),
      "d",
    ),
    rss: Math.max(...a.map((x) => x.rss)) / 1048576,
  };
}
for (const group of ["C", "D"]) {
  const b = rows.filter((x) => (x.group === "C") === (group === "C"));
  for (const m of new Set(b.map((x) => x.method)))
    summarize(
      group + m,
      b.filter((x) => x.method === m),
    );
}
for (const g of ["BEGINNER", "EASY", "NORMAL"])
  summarize(
    g,
    rows.filter((x) => x.group === "C" && x.grade === g),
  );
console.log(JSON.stringify(out));
fs.writeFileSync("results/v4/summary.json", JSON.stringify(out, null, 2));
