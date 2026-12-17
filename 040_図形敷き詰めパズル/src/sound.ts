import { read, save } from "./metrics.ts";
export const defaults6 = {
  theme: 0,
  mute: true,
  sound: true,
  volume: 35,
  tone: 0,
  motion: 2,
  offset: 0,
  zoom: 76,
  hint: true,
};
export const style = { ...defaults6, ...read("sb6-style", {}) };
export function sync() {
  document.documentElement.dataset.theme = String(style.theme);
  document.documentElement.dataset.motion = String(style.motion);
  document.documentElement.style.setProperty("--zoom", style.zoom + "px");
  save("sb6-style", style);
  if (style.mute || !style.sound) void audio?.suspend().catch(() => {});
}
let audio: AudioContext | undefined;
function activate() {
  if (style.mute || !style.sound || !window.AudioContext || document.hidden)
    return;
  try {
    audio ??= new AudioContext();
    if (audio.state !== "running") void audio.resume().catch(() => {});
  } catch {
    /* Silent fallback */
  }
}
document.addEventListener("pointerdown", activate, true);
document.addEventListener("keydown", activate, true);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) void audio?.suspend().catch(() => {});
});
const notes = {
  select: [660],
  fit: [420],
  remove: [270, 205],
  undo: [330],
  invalid: [177],
  hint: [660, 880],
  clear: [523, 659, 784, 1047],
};
export function sound(k: keyof typeof notes) {
  const ctx = audio;
  if (!ctx || style.mute || !style.sound || document.hidden) return;
  const type = style.tone ? style.tone - 1 : style.theme;
  notes[k].forEach((hz, i) => {
    const t = ctx.currentTime + i * 0.085,
      length =
        k === "fit"
          ? 0.092
          : k === "select"
            ? 0.032
            : k === "clear"
              ? 0.28
              : 0.11;
    const osc = ctx.createOscillator(),
      gain = ctx.createGain();
    osc.type = k === "fit" && type % 2 ? "triangle" : "sine";
    const f = k === "fit" ? [760, 360, 520, 910][type] : hz;
    osc.frequency.setValueAtTime(f, t);
    if (k === "fit")
      osc.frequency.exponentialRampToValueAtTime(f * 0.38, t + 0.036);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(
      style.volume * (k === "select" ? 0.0009 : 0.0028),
      t + 0.003,
    );
    gain.gain.exponentialRampToValueAtTime(0.00001, t + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + length + 0.01);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  });
}
export function audition() {
  activate();
  sound("fit");
  return !!audio;
}
sync();
