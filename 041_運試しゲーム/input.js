'use strict';
function bindFlick(board, target, onGrab, onRelease, onCancel) {
  let active = null, points = [], scale;
  function cancel(e) {
    if (active === null || (e.pointerId != null && e.pointerId !== active)) return;
    active = null;
    onCancel();
  }
  function track(e) {
    if (e.pointerId !== active) return;
    points.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
    while (points.length > 2 && points[1].t <= e.timeStamp - 75) points.shift();
  }
  board.addEventListener('contextmenu', e => e.preventDefault());
  target.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0 || active !== null || !onGrab(e)) return;
    e.preventDefault();
    active = e.pointerId;
    points = [];
    scale = 340 / board.getBoundingClientRect().width;
    track(e);
    target.setPointerCapture(active);
  });
  target.addEventListener('pointermove', track);
  target.addEventListener('pointerup', e => {
    if (active !== e.pointerId) return;
    track(e);
    active = null;
    const end = points.at(-1);
    // Ignore the initial drag, including a long stationary hold before a flick.
    let from = points[0];
    // A first move after holding still has no recent starting timestamp.
    // Keep its displacement unless the release itself followed a pause.
    if (end.t - points.at(-2).t > 75) from = end;
    else if (points.length>2 && from.t<end.t-75 && points[1].t-from.t<=75) {
      // Interpolate at the window boundary so sparse touch and dense mouse
      // samples represent the same travel at constant speed.
      const next=points[1], u=(end.t-75-from.t)/(next.t-from.t);
      from={x:from.x+(next.x-from.x)*u,y:from.y+(next.y-from.y)*u,t:end.t-75};
    }
    const dt = Math.min(75, Math.max(16, end.t - from.t));
    const factor = 1000 * scale / dt;
    onRelease((end.x - from.x) * factor, (end.y - from.y) * factor);
  });
  target.addEventListener('pointercancel', cancel);
  target.addEventListener('lostpointercapture', cancel);
  window.addEventListener('blur', cancel);
  document.addEventListener('visibilitychange', cancel);
  return () => cancel({});
}
