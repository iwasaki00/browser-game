import { guide, replayMoves, check, residual, compatible } from "./guide.ts";
import { solve } from "./solver.ts";
self.onmessage = ({ data: { p, s, basic, task } }) => {
  if (task === "warm") {
    self.postMessage({ ready: true });
    return;
  }
  try {
    if (task === "replay") {
      self.postMessage(replayMoves(p));
      return;
    }
    const start = performance.now();
    const result = guide(p, s, basic, undefined, task === "check");
    if (task === "lab" && result.move) {
      const { row, level } = result.move,
        limit = { ms: 1000, nodes: 200000 };
      const opposite =
        level === 1
          ? solve(
              residual(p, s),
              limit,
              () => false,
              false,
              (b) => compatible(b, s.edges) && String(b) !== String(row),
            ).status
          : check(p, { ...s, parts: [...s.parts, row] }, limit);
      self.postMessage({
        ...result,
        opposite,
        verified: opposite === "UNSOLVABLE",
      });
    } else
      self.postMessage({
        ...result,
        startAt: performance.timeOrigin + start,
        logicMs: performance.now() - start,
        replyAt: performance.timeOrigin + performance.now(),
      });
  } catch {
    self.postMessage({ status: "ERROR" });
  }
};
