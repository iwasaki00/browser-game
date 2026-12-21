import {
  exact,
  reason,
  canonicalDual,
  candidates,
  solutionKey,
  type Dual,
} from "./dual.ts";
import { reference } from "./dualReference.ts";
import { quality } from "./dualGenerate.ts";
export function analyze(p: Dual) {
  const search = exact(p),
    ref = reference(p),
    logic = reason(p);
  const verified =
    search.status === "UNIQUE" &&
    ref.status === "UNIQUE" &&
    solutionKey(search.solutions[0]) === solutionKey(ref.solutions[0]);
  return {
    search,
    reference: ref.status,
    verified,
    logic,
    quality: quality(p),
    key: canonicalDual(p),
    rows: candidates(p),
  };
}
self.onmessage = (e) => self.postMessage(analyze(e.data));
