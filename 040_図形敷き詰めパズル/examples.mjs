import { existsSync, writeFileSync, mkdirSync } from "node:fs";
import { defaults, generate } from "./src/generator.ts";
import { enumerate } from "./src/geometry.ts";
import { analyse, evaluate } from "./src/quality.ts";
mkdirSync("results", { recursive: true });
const lib = enumerate(),
  until = performance.now() + 90000;
let n = 0;
for (let seed = 1; seed <= 6000 && performance.now() < until; seed++) {
  const c = {
    ...defaults,
    mode:
      seed === 1
        ? "IRREGULAR"
        : ["RANDOM", "RECTANGLE", "IRREGULAR", "HYBRID"][seed % 4],
    shape:
      seed === 1
        ? defaults.shape
        : lib[3 + (Math.floor(seed / 4) % 3)][Math.floor(seed / 12) % 2],
    seed,
    count: seed === 1 ? 2 : 6 + (seed % 10),
    unique: false,
    attempts: 1,
  };
  const problem = generate(c).problem;
  if (
    !problem?.unique ||
    (seed > 1 && problem.result.nodes === problem.parts.length + 1)
  )
    continue;
  const logic = analyse(problem),
    q = evaluate(problem, logic);
  n++;
  const path = "results/" + q.grade + ".json";
  if (!existsSync(path)) {
    writeFileSync(path, JSON.stringify({ problem, logic }));
    console.log(q.grade, c.seed);
  }
  if (
    ["BEGINNER", "HARD", "EXPERT"].every((k) =>
      existsSync("results/" + k + ".json"),
    )
  )
    break;
}
console.log("unique samples checked", n);
