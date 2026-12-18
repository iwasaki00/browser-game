import fs from "node:fs";
import assert from "node:assert/strict";
import { catalog } from "./src/adaptive.ts";
import { key } from "./src/geometry.ts";
const { data } = JSON.parse(fs.readFileSync("results/screen.json"));
const rank = JSON.parse(fs.readFileSync("results/ranking.json"));
const rows = rank.map(({ id, size, mode, position }) => {
  const tests = data.filter((r) => r.id === id);
  const sum = (k) => tests.reduce((s, r) => s + r[k], 0);
  assert(size === catalog[id - 1].length);
  const n = sum("n");
  return {
    id,
    size,
    key: key(catalog[id - 1]),
    mode,
    position,
    n,
    success: sum("success"),
    unique: sum("unique"),
    distinctRate: sum("distinct") / n,
    old: ["BEGINNER", "EASY", "NORMAL", "HARD", "EXPERT", "UNRATED"].map(sum),
  };
});
assert.equal(
  rows.reduce((s, r) => s + r.n, 0),
  51880,
);
assert.equal(new Set(rows.map((r) => r.key)).size, 531);
console.log(rows[0]);
fs.writeFileSync("public/ranks.json", JSON.stringify(rows));
