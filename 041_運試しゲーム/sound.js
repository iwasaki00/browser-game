'use strict';
function createSound(button) {
  let context, enabled = true;
  function unlock() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!enabled || !Audio) return;
    context ??= new Audio();
    if (context.state !== 'running') context.resume().catch(() => {});
  }
  button.onclick = () => {
    enabled = !enabled;
    button.setAttribute('aria-pressed', String(enabled));
    if (enabled) unlock();
    else context?.suspend().catch(() => {});
  };
  function knock() {
    if (!enabled || !context) return;
    for (const [hz, volume, offset, length] of [[920,.12,0,.034],[330,.36,.009,.106],[174,.23,.02,.11]]) {
      const t = context.currentTime + offset;
      const osc = context.createOscillator(), amp = context.createGain();
      osc.frequency.setValueAtTime(hz, t);
      osc.frequency.exponentialRampToValueAtTime(hz * .68, t + length);
      amp.gain.setValueAtTime(0, t);
      amp.gain.linearRampToValueAtTime(volume, t + .002);
      amp.gain.exponentialRampToValueAtTime(.0001, t + length);
      osc.connect(amp).connect(context.destination);
      osc.start(t);
      osc.stop(t + length);
    }
  }
  return { unlock, knock };
}
