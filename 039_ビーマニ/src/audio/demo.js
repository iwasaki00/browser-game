import { LANES } from './processing.js';

export function createDemo(sampleRate) {
  const length = sampleRate * 8;
  const original = [new Float32Array(length), new Float32Array(length)];
  const stem = [new Float32Array(length), new Float32Array(length)];
  const notes = [0.5, 1, 1.5, 2, 2.5, 2.625, 3, 3.5, 4, 4.5, 5, 5.5, 5.625, 6, 6.5, 7]
    .map((time, i) => ({ id: i + 1, time, lane: LANES[i % LANES.length] }));
  const tone = (frequency, time) => Math.sin(2 * Math.PI * frequency * time);
  for (const note of notes) {
    const frequency = [261.63, 293.66, 329.63, 392, 440, 523.25][LANES.indexOf(note.lane)];
    const start = Math.round(note.time * sampleRate);
    for (let i = 0; i < Math.round(0.22 * sampleRate); i++) {
      const t = i / sampleRate;
      const envelope = Math.min(1, t / 0.003, (0.22 - t) / 0.025) * Math.exp(-12 * t);
      const sample = (0.29 * tone(frequency, t) + 0.08 * tone(frequency * 2.01, t)) * envelope;
      stem[0][start + i] += sample;
      stem[1][start + i] += sample * 0.8;
    }
  }
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const beat = t % 0.5;
    const bass = 0.19 * tone(65.4, t) * Math.exp(-9 * beat) * Math.min(1, beat / 0.008);
    const pad = 0.08 * (tone(130.81, t) + tone(196, t)) * Math.min(1, t * 10, (8 - t) * 10);
    original[0][i] = bass + pad + stem[0][i];
    original[1][i] = bass + pad * 0.72 + stem[1][i];
  }
  return {
    original: { name: 'デモ原曲', sampleRate, channels: original, synthetic: true },
    source: { name: 'デモ分離音源', sampleRate, channels: stem, synthetic: true },
    notes,
  };
}
