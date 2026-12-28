// One exclusive clock. A phase ends when the next phase begins.
export const probe = {
  enabled: false,
  mode: "base",
  phase: "other",
  at: 0,
  costs: {} as Record<string, number>,
  steps: 0,
  candidates: 0,
  predictions: 0,
  checks: 0,
  crossings: 0,
  particles: 0,
  bytes: 0,
};
export function mark(next: string) {
  if (!probe.enabled) return;
  const now = performance.now(),
    k = probe.phase;
  probe.costs[k] = (probe.costs[k] || 0) + now - probe.at;
  probe.at = now;
  probe.phase = next;
}
export function beginFrame() {
  Object.assign(probe, {
    phase: "other",
    at: performance.now(),
    costs: {},
    steps: 0,
    candidates: 0,
    predictions: 0,
    checks: 0,
    crossings: 0,
    particles: 0,
    bytes: 0,
  });
}
