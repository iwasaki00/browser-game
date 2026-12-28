import type { SoundEvent } from "./action.ts";
export let maxVoices = 0;
let timer: number | undefined;
export function stopPlayback() {
  window.clearTimeout(timer);
}
export function listen(notes: SoundEvent[], v: number) {
  unlock();
  stopPlayback();
  let i = 0;
  function next() {
    const n = notes[i++];
    if (!n) return;
    tone(n.hz, v, n.d);
    if (notes[i]) timer = window.setTimeout(next, (notes[i].at - n.at) * 1000);
  }
  next();
}
import { kinds } from "./catalog.ts";
import type { Game } from "./stage.ts";
export const soundCounts = () => ({
  voices: voices.length,
  bgm: activeMusic.size,
  connectedPairs,
});
let connectedPairs = 0;
const voices: OscillatorNode[] = [];
export function tone(hz: number, v: number, d = 0.34, end = hz) {
  if (!audio || !v) return;
  const a = audio,
    t = a.currentTime,
    o = a.createOscillator(),
    g = a.createGain();
  if (voices.length >= 6) voices.shift()!.stop();
  voices.push(o);
  maxVoices = Math.max(maxVoices, voices.length);
  connectedPairs++;
  o.onended = () => {
    connectedPairs--;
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
export function sound(g: Game, v: number, pitch = 1) {
  const i = kinds.indexOf(g.kind);
  const effect = g.fox.gear[8];
  if (!g.melody && effect)
    tone(
      [0, 1050, 420, 340][effect] * pitch,
      v,
      0.16,
      [0, 1460, 195, 880][effect] * pitch,
    );
  else if (!g.melody)
    tone((230 + i * 24) * pitch, v, 0.12 + i * 0.007, (490 + i * 39) * pitch);
  if (g.combo > 1)
    tone(640 * pitch * 2 ** (Math.min(g.combo, 12) / 12), v * 0.55, 0.3);
}
let audio: AudioContext | undefined;
export function unlock() {
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch {}
}

import { worlds } from "./world.ts";
import { scale } from "./catalog.ts";
let lastBeat = -1;
const activeMusic = new Set<OscillatorNode>();
export function silence() {
  for (const o of activeMusic) o.stop();
  activeMusic.clear();
  lastBeat = -1;
}
export function music(g: Game, volume: number) {
  if (!audio || !volume || !g.live) return;
  const s = g.sky,
    a = audio,
    beat = Math.floor(g.time / worlds[s.id].beat);
  if (lastBeat === beat) return;
  lastBeat = beat;
  for (const [id, level] of [
    [s.from, 1 - s.mix],
    [s.id, s.mix],
  ]) {
    if (level <= 0) continue;
    const w = worlds[id];
    for (const bass of [false, true]) {
      if (activeMusic.size >= 6 || (bass && beat % 2)) continue;
      const o = a.createOscillator(),
        v = a.createGain(),
        t = a.currentTime,
        d = w.beat * (bass ? 1.9 : 1.3);
      o.type = id === 1 || id === 2 ? "triangle" : "sine";
      o.frequency.value =
        scale[bass ? w.notes[beat % 4] : w.notes[beat % 8]] /
        (bass ? 4 : g.a.fever >= 0 || s.event === 6 ? 1 : 2);
      v.gain.setValueAtTime(0.00001, t);
      v.gain.linearRampToValueAtTime(
        volume * 0.0009 * level * (g.melody ? 0.4 : 1),
        t + 0.025,
      );
      v.gain.exponentialRampToValueAtTime(0.00001, t + d);
      activeMusic.add(o);
      connectedPairs++;
      o.onended = () => {
        connectedPairs--;
        o.disconnect();
        v.disconnect();
        activeMusic.delete(o);
      };
      o.connect(v).connect(a.destination);
      o.start();
      o.stop(t + d);
    }
  }
}
