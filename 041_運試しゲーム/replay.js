'use strict';
const Replay = (() => {
  // Sample once, preserving event times even between regular samples.
  function record(motion) {
    const times = new Set([motion.hit, motion.duration, motion.impact, motion.length]);
    for (let i = 0; i / 120 < motion.length; i++) times.add(i / 120);
    const frames = Array.from(times).sort((a,b) => a-b).map(t => ({ t, ...motion.pose(t) }));
    return { frames, impact: motion.impact, length: motion.length };
  }

  function sample({ frames }, t) {
    let lo = 0, hi = frames.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (frames[mid].t <= t) lo = mid;
      else hi = mid;
    }
    const a = frames[lo], b = frames[hi];
    const f = Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
    const pose = {};
    for (const key of ['x','y','angle','depth']) pose[key] = a[key] + (b[key] - a[key]) * f;
    return pose;
  }

  function play(tape, rate, draw, sound, done) {
    let start, sounded = false;
    function tick(now) {
      start ??= now;
      const time = (now - start) * rate / 1000;
      draw(sample(tape, time), time - tape.impact);
      if (!sounded && time >= tape.impact) {
        sounded = true;
        sound();
      }
      if (time < tape.length) requestAnimationFrame(tick);
      else done();
    }
    requestAnimationFrame(tick);
  }
  return { record, sample, play };
})();
