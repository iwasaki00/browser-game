'use strict';
const Replay = (() => {
  // Sample once, preserving event times even between regular samples.
  function record(motion) {
    const times = new Set([motion.hit, motion.duration, motion.impact, motion.length]);
    for (const t of motion.keyTimes || []) times.add(t);
    for (let i = 0; i / 120 < motion.length; i++) times.add(i / 120);
    const frames = Array.from(times).sort((a,b) => a-b).map(t => ({ t, ...motion.pose(t) }));
    const channels = Object.keys(frames[0]).filter(key => key !== 't');
    return { frames, channels, rim: motion.rim, impact: motion.impact, length: motion.length,
      cues: motion.cues || [], finish: motion.finish };
  }

  function sample({ frames, channels }, t) {
    let lo = 0, hi = frames.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (frames[mid].t <= t) lo = mid;
      else hi = mid;
    }
    const a = frames[lo], b = frames[hi];
    const f = Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
    const pose = {};
    for (const key of channels) pose[key] = a[key] + (b[key] - a[key]) * f;
    return pose;
  }

  function play(tape, rate, draw, sound, done, rim) {
    let start, sounded = false, tapped = false, cue = 0;
    function tick(now) {
      start ??= now;
      const time = (now - start) * rate / 1000;
      draw(sample(tape, time), time - tape.impact);
      while (cue < tape.cues.length && time >= tape.cues[cue].time) {
        sound(tape.cues[cue++].name);
      }
      if (!tapped && time >= tape.rim) {
        tapped = true;
        rim?.();
      }
      if (!sounded && time >= tape.impact) {
        sounded = true;
        sound(tape.finish);
      }
      if (time < tape.length) frame = requestAnimationFrame(tick);
      else done();
    }
    let frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }
  return { record, sample, play };
})();
