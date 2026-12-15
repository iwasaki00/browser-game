import { logical } from "./logic.ts";
import { analyse } from "./quality.ts";
import { generate } from "./generator.ts";
import { solve } from "./solver.ts";
import { trial } from "./stats.ts";
import { target, evolution } from "./adaptive.ts";
import { profile } from "./difficulty.ts";

self.onmessage = ({ data: d }) => {
  try {
    const progress = (progress: string) => self.postMessage({ progress });
    if (d.kind === "target" || d.kind === "evolve") {
      const value =
        d.kind === "target"
          ? target(
              d.req,
              d.prior,
              d.training,
              new Set(d.seen),
              () => false,
              progress,
            )
          : evolution(d.opts, d.initial, progress);
      self.postMessage({ value });
      return;
    }
    const value: any =
      d.kind === "logic"
        ? {
            l: logical(d.p, d.opts),
            axes: profile(
              {
                ...d.p,
                total: d.p.cells.length,
                quality: d.quality,
                result: d.result,
                unique: d.result.status === "UNIQUE",
              },
              8,
              true,
              performance.now() + 3000,
              d.opts.depth,
            ),
          }
        : d.kind === "solve"
          ? solve(d.p, d.limit, () => false, true)
          : d.kind === "batch"
            ? trial(d.c)
            : generate(d.c);
    self.postMessage({
      value: value.problem
        ? {
            ...value,
            analysis: analyse(value.problem),
            axes: profile(value.problem, 4, true, performance.now() + 1200),
          }
        : value,
    });
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};
