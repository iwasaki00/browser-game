// v0.9.4.5 wrote a browser preference only on a user change. No key meant implicit OFF.
export function readFreeKeys(storage) {
  try { return storage.getItem('ral.freeKeys') !== 'off'; }
  catch { return true; }
}

export function feedbackAlpha(ageMs) {
  return ageMs < 0 ? 0 : Math.min(1, Math.max(0, (420 - ageMs) / 280));
}
