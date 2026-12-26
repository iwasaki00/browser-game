import { kinds } from "./catalog.ts";
import type { Game } from "./stage.ts";
const voices: OscillatorNode[] = [];
export function tone(hz: number, v: number, d = 0.34, end = hz) {
  if (!audio || !v) return;
  const a = audio,
    t = a.currentTime,
    o = a.createOscillator(),
    g = a.createGain();
  if (voices.length >= 6) voices.shift()!.stop();
  voices.push(o);
  o.onended = () => {
    const i = voices.indexOf(o);
    if (i >= 0) voices.splice(i, 1);
    o.disconnect();
    g.disconnect();
  };
  o.type = "triangle";
  o.frequency.setValueAtTime(hz, t);
  o.frequency.exponentialRampToValueAtTime(end, t + d);
  g.gain.setValueAtTime(v * 0.0016, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(a.destination);
  o.start();
  o.stop(t + d);
}
export function sound(g: Game, v: number) {
  const i = kinds.indexOf(g.kind);
  if (g.melody) tone(g.notes.at(-1)!.hz, v, 0.65);
  else tone(230 + i * 24, v, 0.12 + i * 0.007, 490 + i * 39);
  if (g.combo > 1) tone(640 * 2 ** (Math.min(g.combo, 12) / 12), v * 0.55, 0.3);
}
let audio: AudioContext | undefined;
export function unlock() {
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch {}
}
