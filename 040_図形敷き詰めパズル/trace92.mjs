import assert from "node:assert/strict";
import { logical } from "./src/logic.ts";

// The deadline is per invocation. A timed-out run promises only a prefix.
export function compareTraces(pub, seed, expected, actual) {
  const info = (r) => ({
    status: r.status,
    steps: r.steps.length,
    nodes: r.nodes,
    ms: r.ms,
  });
  const context = JSON.stringify({
    seed,
    pub,
    expected: info(expected),
    actual: info(actual),
  });
  const timeout = [expected, actual].some((r) => r.status === "TIMEOUT");
  if (timeout) console.warn("TIMEOUT (incomplete trace)", context);
  const complete = (r) => {
    const full = r.status === "TIMEOUT" ? logical(pub, { ms: 5000 }) : r;
    assert(
      [
        "SOLVED_LOGICALLY",
        "SOLVED_WITH_BOUNDED_ASSUMPTIONS",
        "STALLED",
      ].includes(full.status),
      context + " " + JSON.stringify(info(full)),
    );
    if (full !== r) {
      assert.deepEqual(r.rows, full.rows, context);
      assert.deepEqual(r.steps, full.steps.slice(0, r.steps.length), context);
    }
    return full;
  };
  const left = complete(expected),
    right = complete(actual);
  assert.equal(right.status, left.status, context);
  assert.deepEqual(right.rows, left.rows, context);
  assert.deepEqual(right.steps, left.steps, context);
  return left;
}
