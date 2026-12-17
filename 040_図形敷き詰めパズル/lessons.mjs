import fs from "node:fs";
import { explain } from "./src/guide.ts";
import { logical } from "./src/logic.ts";
import { expose } from "./src/generator.ts";
const set = JSON.parse(fs.readFileSync("public/set.json"));
const out = [];
for (const [i, level] of [1, 1, 1, 1, 1, 2, 3, 5, 7, 2].entries()) {
  const items = [];
  for (const [j, p] of set.entries()) {
    if (level === 1 && j < i) continue;
    const skip = [2, 3, 4, 5, 6].filter((l) => l !== level);
    const l = logical(p, { level, skip });
    const k = l.steps.findIndex(
      (s, n) =>
        s.level === level &&
        (level !== 7 || !s.reason.includes("[]")) &&
        (i !== 4 || (n > 0 && l.steps[n - 1].level === 1)),
    );
    if (k < 0 || k > 15) continue;
    if (i === 9 && (!l.status.startsWith("SOLVED") || l.steps.length > 10))
      continue;
    items.push({
      number: j + 1,
      p: expose(p),
      level,
      steps: l.steps
        .slice(0, i === 9 ? l.steps.length : k + 1)
        .map((s, n) => explain(l, n)),
    });
    if (items.length === 2) break;
  }
  console.log(
    i,
    items.map((a) => [a.number, a.steps.length, a.steps.at(-1).detail]),
  );
  out.push(items);
}
fs.writeFileSync("public/lessons.json", JSON.stringify(out));
