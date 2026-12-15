import { logical } from "./logic.ts";
import { analyse } from "./quality.ts";
import { generate } from "./generator.ts";
import { solve } from "./solver.ts";
import { trial } from "./stats.ts";
self.onmessage = ({ data: d }) => {
  try {
    const value: any =
      d.kind === "logic"
        ? logical(d.p, d.opts)
        : d.kind === "solve"
          ? solve(d.p, d.limit, () => false, true)
          : d.kind === "batch"
            ? trial(d.c)
            : generate(d.c);
    self.postMessage({
      value: value.problem
        ? { ...value, analysis: analyse(value.problem) }
        : value,
    });
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};
