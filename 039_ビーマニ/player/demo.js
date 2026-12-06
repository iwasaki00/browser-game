import { importSong, parseSong } from './song.js';
import { storedZip } from './zip.js';

function pcm(samples, rate) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  for (const [at, tag] of [[0, 'RIFF'], [8, 'WAVE'], [12, 'fmt '], [36, 'data']])
    [...tag].forEach((character, i) => view.setUint8(at + i, character.charCodeAt(0)));
  for (const [at, value] of [[4, view.byteLength - 8], [16, 16], [24, rate], [28, rate * 2], [40, samples.length * 2]]) view.setUint32(at, value, true);
  for (const [at, value] of [[20, 1], [22, 1], [32, 2], [34, 16]]) view.setUint16(at, value, true);
  samples.forEach((value, i) => view.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(value * 32768))), true));
  return view.buffer;
}

export function qualityFiles() {
  const rate = 16000, duration = 30 * rate, frames = Math.round(0.14 * rate);
  const bed = Float32Array.from({ length: duration }, (_, i) => {
    const t = i / rate;
    return (0.17 * Math.sin(2 * Math.PI * 80 * t) * Math.exp(-14 * (t % 0.5))
      + 0.05 * Math.sin(2 * Math.PI * 220 * t)) * Math.min(1, t * 80, (30 - t) * 15);
  });
  const waves = new Map();
  const sounds = [];
  const keySounds = Array.from({ length: 6 }, (_, i) => {
    let seed = 1234 + i;
    const samples = Float32Array.from({ length: frames }, (_, j) => {
      const t = j / rate;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const source = i === 5 ? (seed / 2147483648 - 1) * Math.sin(100 * t) : Math.sin(2 * Math.PI * (110 + 57 * i) * t);
      return 0.15 * source * Math.exp(-20 * t) * Math.min(1, j / 32, (frames - 1 - j) / 100);
    });
    sounds.push(samples);
    const id = `key-${i + 1}`, file = `notes/${id}.wav`;
    waves.set(file, pcm(samples, rate));
    return { id, file, frames };
  });
  const auto = bed.slice(), notes = [];
  function note(seconds, lane) {
    const start = Math.round(seconds * rate);
    const id = notes.length + 1;
    for (let i = 0; i < frames; i++) auto[start + i] += sounds[lane - 1][i];
    notes.push({ id, lane, judgeSample: start, playbackSample: start, keySoundId: keySounds[lane - 1].id,
      sliceStartSample: 0, sliceLengthSamples: frames, gain: 1, sourceCutStartSample: start, sourceCutLengthSamples: frames });
  }
  for (let beat = 0; beat < 56; beat++) {
    const t = 1 + beat * 0.5;
    note(t, beat % 6 + 1);
    if (beat >= 16 && beat < 36) note(t + 0.25, (beat + 2) % 5 + 1);
    if (beat >= 36 && beat % 2 === 0) note(t, (beat + 3) % 6 + 1);
  }
  const reference = pcm(auto, rate);
  const manifest = { format: 'rhythm-audio-lab-song', version: 2, title: 'PLAY QUALITY DEMO', bpm: 120,
    sampleRate: rate, channels: 1, durationSamples: duration, chartOffsetSamples: 0, background: 'background.wav',
    autoReference: 'auto.wav', original: 'original.wav', keySounds, notes };
  waves.set('song.json', new TextEncoder().encode(JSON.stringify(manifest)).buffer);
  waves.set('background.wav', pcm(bed, rate));
  waves.set('auto.wav', reference);
  waves.set('original.wav', reference);
  return waves;
}

export function qualityDemo(progress) {
  return importSong([...qualityFiles()].map(([path, bytes]) => ({
    name: path.split('/').at(-1), webkitRelativePath: path, size: bytes.byteLength, arrayBuffer: async () => bytes,
  })), progress);
}

export const qualityZip = () => storedZip(qualityFiles());

export const practiceLessons = [
  { title: 'KEY1で判定ラインを覚える', chart: [[1.5, 1], [2.4, 1], [3.3, 1]], touch: '左端のKEY1パッドをタップ' },
  { title: '複数のキーを使う', chart: [[1.5, 2], [2.2, 3], [2.9, 4], [3.6, 5]], touch: 'KEY2〜KEY5のパッドを順にタップ' },
  { title: 'スクラッチを演奏する', chart: [[1.7, 6], [3, 6]], touch: '右端のSCRパッドを左右にスワイプ' },
];

export function practiceSong(stage) {
  const lesson = practiceLessons[stage];
  if (!lesson) throw new RangeError('練習ステージがありません。');
  return { ...makeDemoSong(lesson), practiceStage: stage };
}

export function practiceComplete(song, sounded) {
  return song.notes.some(note => sounded.has(note.id)) && [...new Set(song.notes.map(note => note.lane))]
    .every(lane => song.notes.some(note => note.lane === lane && sounded.has(note.id)));
}

export const demoSong = () => makeDemoSong(null);

function makeDemoSong(practice) {
  const rate = 48000;
  const duration = rate * (practice ? 5 : 10);
  const bed = new Float32Array(duration);
  const tone = (hz, t) => Math.sin(2 * Math.PI * hz * t);
  for (let i = 0; i < duration; i++) {
    const t = i / rate;
    const pulse = t % 0.5;
    bed[i] = (0.15 * tone(55, t) * Math.exp(-9 * pulse) + 0.045 * tone(110, t) + 0.035 * tone(164.81, t))
      * Math.min(1, t * 100, (duration / rate - t) * 20);
  }
  const audio = new Map([['background.wav', [bed]]]);
  const keys = Array.from({ length: 6 }, (_, lane) => {
    const frames = rate * 0.18;
    const wav = new Float32Array(frames);
    let noise = lane + 7;
    for (let i = 0; i < frames; i++) {
      const t = i / rate;
      noise = (Math.imul(noise, 1664525) + 1013904223) >>> 0;
      const hiss = noise / 0x80000000 - 1;
      const sound = lane === 0 ? tone(45, t) + 0.35 * tone(106, t) : lane === 1 ? 0.60 * hiss + 0.40 * tone(178, t)
        : lane === 5 ? hiss * tone(20, t) : tone([0, 0, 261.63, 329.63, 392][lane], t);
      wav[i] = 0.23 * sound * Math.exp(-22 * t) * Math.min(1, 400 * t, (frames - 1 - i) / 240);
    }
    const id = `key-${lane + 1}`;
    const file = `notes/${id}.wav`;
    audio.set(file, [wav]);
    return { id, file, frames };
  });
  const chart = practice?.chart ?? [[1, 1], [1, 3], [1.5, 2], [2, 6], [2.5, 4], [3, 5], [3.5, 1], [4, 2], [4.5, 3], [4.75, 6],
    [5, 4], [5, 5], [5.5, 1], [6, 2], [6.5, 3], [7, 6], [7.5, 5], [8, 1], [8, 4], [8.5, 2], [9, 6]];
  const reference = bed.slice();
  const notes = chart.map(([seconds, lane], i) => {
    const frame = Math.round(seconds * rate);
    const key = keys[lane - 1];
    audio.get(key.file)[0].forEach((sample, index) => { reference[frame + index] += sample; });
    return { id: i + 1, lane, judgeSample: frame, playbackSample: frame, keySoundId: key.id,
      sliceStartSample: 0, sliceLengthSamples: key.frames, gain: 1, sourceCutStartSample: frame, sourceCutLengthSamples: key.frames };
  });
  audio.set('auto.wav', [reference]);
  return { ...parseSong({ format: 'rhythm-audio-lab-song', version: 2, title: practice ? `練習 · ${practice.title}` : 'LAB DEMO', bpm: 120, sampleRate: rate, channels: 1,
    durationSamples: duration, chartOffsetSamples: 0, background: 'background.wav', autoReference: 'auto.wav', keySounds: keys, notes }), audio };
}
