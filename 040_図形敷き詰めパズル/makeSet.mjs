import fs from "node:fs";
import { createHash } from "node:crypto";
import { asset } from "./src/asset.ts";
import { catalog } from "./src/adaptive.ts";
import { generate, defaults } from "./src/generator.ts";
import { logical } from "./src/logic.ts";
import { variants } from "./src/geometry.ts";
import { createInterface } from "node:readline";
const out = [],
  counts = { BEGINNER: 0, EASY: 0, NORMAL: 0 },
  cap = { BEGINNER: 30, EASY: 50, NORMAL: 50 };
let checked = 0,
  matched = 0;
function add(c, hash = "") {
  const p = generate({ ...c, attempts: 1, unique: false }).problem;
  if (hash) {
    checked++;
    if (!p || createHash("sha256").update(p.hash).digest("base64url") !== hash)
      throw Error("hash");
    matched++;
  }
  if (
    !p?.unique ||
    p.quality.w > 12 ||
    p.quality.h > 14 ||
    p.quality.density < 0.41 ||
    out.some((a) => a.key === p.hash)
  )
    return;
  const l = logical(p, { level: 3 });
  if (!l.status.startsWith("SOLVED")) return;
  const g = l.max > 1 ? "NORMAL" : c.count <= 4 ? "BEGINNER" : "EASY";
  if (
    counts[g] >= cap[g] ||
    out.filter((a) => a.grade === g && String(a.shape) === String(c.shape))
      .length >= 12
  )
    return;
  if (
    out.some(
      (a) =>
        String(a.shape) === String(c.shape) &&
        a.count === c.count &&
        variants(p.cells).some(
          (b) => b.filter((q) => a.cells.includes(q)).length >= b.length * 0.9,
        ),
    )
  )
    return;
  const a = asset(p, c.mode, c.seed);
  if (a.grade !== g) throw Error(g);
  counts[g]++;
  a.sets = ["初期セット"];
  a.legacyHash = hash;
  out.push(a);
}
const { settings, data } = JSON.parse(fs.readFileSync("results/screen.json"));
const groups = new Map(data.map((a) => [a.key, a]));
for await (const line of createInterface({
  input: fs.createReadStream("results/v3/audit.ndjson"),
})) {
  const { key, rows } = JSON.parse(line);
  if (!rows) continue;
  const { id, mode, from } = groups.get(key);
  const i = rows.findIndex((a) => a[4]);
  if (i >= 0)
    add(
      { ...settings.defaults, mode, seed: from + i, shape: catalog[id - 1] },
      rows[i][0],
    );
  if (out.filter((a) => a.grade === "EASY").length >= 25 || checked >= 180)
    break;
}
console.log(counts, checked, matched);
for (let i = 0; i < 3500 && out.length < 130; i++) {
  const basic = i < 160;
  const id = basic
    ? 1 + ((i * 37) % 300)
    : [2, 3, 4, 6, 7, 9, 12, 15, 18, 21, 23, 31, 48, 198, 378, 5, 8, 13, 17][
        i % 19
      ];
  add({
    ...defaults,
    shape: catalog[id - 1],
    mode: basic
      ? ["RANDOM", "IRREGULAR", "COMPACT"][i % 3]
      : i % 4
        ? "RECTANGLE"
        : "COMPACT",
    count: basic ? 2 + (i % 6) : 4 + (i % 5),
    seed: 501 + i,
  });
}
console.log(counts, out.filter((a) => a.legacyHash).length);
fs.mkdirSync("public", { recursive: true });
fs.writeFileSync(
  "public/set.json",
  JSON.stringify(
    out.sort(
      (a, b) =>
        Object.keys(counts).indexOf(a.grade) -
          Object.keys(counts).indexOf(b.grade) || a.count - b.count,
    ),
  ),
);
