import assert from 'node:assert/strict';
import test from 'node:test';
import { importSong, parseSong, pcm16 } from '../player/song.js';
import { AudioTransport, estimateInput, plannedEvents, segment } from '../player/audio.js';
import { Game, laneForKey, noteY, scratchDistance } from '../player/game.js';
import { currentKeyText, DEFAULT_KEYS, loadBindings, saveBindings, textInput } from '../player/keys.js';
import { demoSong, practiceComplete, practiceSong } from '../player/demo.js';

function fixture(overrides = {}) {
  return { format: 'rhythm-audio-lab-song', version: 2, title: 'test', bpm: 120, sampleRate: 8000, channels: 1,
    durationSamples: 1600, chartOffsetSamples: 8, background: 'background.wav',
    keySounds: [{ id: 'key', file: 'notes/key.wav', frames: 400 }],
    notes: [{ id: 1, lane: 1, judgeSample: 800, playbackSample: 804, keySoundId: 'key', sliceStartSample: 30, sliceLengthSamples: 120,
      sourceCutStartSample: 100, sourceCutLengthSamples: 120, gain: 0.5 }], ...overrides };
}

test('tutorial loads three distinct playable stages, and needs sounding input in each taught lane', () => {
  const practice = [0, 1, 2].map(practiceSong);
  assert.deepEqual(practice.map(song => [...new Set(song.notes.map(note => note.lane))]), [[0], [1, 2, 3, 4], [5]]);
  for (const song of practice) {
    assert.equal(song.duration, song.rate * 5);
    assert.ok(song.notes.every(note => song.audio.has(note.key.file)));
    assert.equal(practiceComplete(song, new Set()), false);
    assert.equal(practiceComplete(song, new Set(song.notes.map(note => note.id))), true);
  }
  assert.equal(practiceComplete(practice[1], new Set([1])), false);
  assert.equal(demoSong().duration, 480000);
});

function wav(frames, sample = 4096) {
  const buffer = new ArrayBuffer(44 + 2 * frames);
  const view = new DataView(buffer);
  for (const [at, value] of [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'data']]) [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  for (const [at, value] of [[4, 36 + 2 * frames], [16, 16], [24, 8000], [28, 16000], [40, 2 * frames]]) view.setUint32(at, value, true);
  for (const [at, value] of [[20, 1], [22, 1], [32, 2], [34, 16]]) view.setUint16(at, value, true);
  for (let i = 0; i < frames; i++) view.setInt16(44 + 2 * i, sample, true);
  return buffer;
}

test('v2 preserves judgment, playback, source-cut and asset slice frames', () => {
  const song = parseSong(fixture());
  const [note] = song.notes;
  assert.deepEqual([note.judge, note.playback, note.sourceCutStartSample, note.start], [808, 812, 100, 30]);
  assert.deepEqual(plannedEvents(song, 'auto')[1], { noteId: 1, frame: 812, file: 'notes/key.wav', start: 30, length: 120, gain: 0.5 });
  assert.equal(noteY(note.judge, note.judge, song.rate, 250), 250);
  assert.equal(noteY(note.judge, note.judge - song.rate * 1.7, song.rate, 250), 0);
});

test('section packages retain local timing regardless of their original-song position', () => {
  const base = fixture();
  const earlier = parseSong({ ...base, section: { id: 'A', name: 'A', startSample: 80000, endSample: 81600, sampleRate: 8000 } });
  const later = parseSong({ ...base, section: { id: 'B', name: 'B', startSample: 720000, endSample: 721600, sampleRate: 8000 } });
  assert.deepEqual(plannedEvents(earlier, 'auto'), plannedEvents(later, 'auto'));
  assert.equal(later.notes[0].judge, 808);
  assert.equal(later.notes[0].playback, 812);
});

test('legacy chart keeps its sample-based trigger and judgment (or uses the trigger as fallback)', () => {
  const legacy = { schema: 'rhythm-audio-lab-preview', schemaVersion: 1, title: 'legacy', bpm: 120, channels: 1,
    timeline: { sampleRate: 8000, durationSamples: 1600, originSample: 0 }, audio: { background: 'background.wav' },
    notes: [{ id: 1, lane: 6, startSample: 800, noteStartSample: 780, frames: 100, audioFile: 'notes/a.wav', gain: 1 },
      { id: 2, lane: 1, startSample: 600, frames: 50, audioFile: 'notes/b.wav', gain: 1 }] };
  const chart = parseSong(legacy);
  assert.equal(chart.version, 1);
  assert.deepEqual(chart.notes.map(note => [note.judge, note.playback, note.lane]), [[600, 600, 0], [780, 800, 5]]);
});

test('rejects unsupported versions, duplicated notes, traversal paths and invalid ranges', () => {
  const base = fixture();
  for (const [input, reason] of [
    [fixture({ version: 9 }), /バージョン/], [fixture({ background: '../x.wav' }), /参照/], [fixture({ bpm: 0 }), /BPM/],
    [fixture({ notes: [...base.notes, ...base.notes] }), /重複/], [fixture({ chartOffsetSamples: -1000 }), /範囲外/],
    [fixture({ notes: [{ ...base.notes[0], keySoundId: 'missing' }] }), /キー音がありません/],
    [fixture({ notes: [{ ...base.notes[0], sliceLengthSamples: 401 }] }), /キー音の長さ/],
  ]) assert.throws(() => parseSong(input), reason);
});

test('checks duration, channel samples and aggregate PCM capacity before opening WAVs', () => {
  const full = fixture({ sampleRate: 48000, channels: 2, durationSamples: 8_640_000, autoReference: 'auto.wav', original: 'original.wav' });
  assert.equal(parseSong(full).duration, 8_640_000);
  assert.throws(() => parseSong({ ...full, durationSamples: 8_640_001 }), /曲の長さ/);
  assert.throws(() => parseSong({ ...full, sampleRate: 96000, durationSamples: 9_000_001 }), /曲の長さ/);
  const keys = Array.from({ length: 17 }, (_, i) => ({ id: `key-${i}`, file: `notes/${i}.wav`, frames: 1_000_000 }));
  const chart = { ...full, notes: [{ ...full.notes[0], keySoundId: keys[0].id }], keySounds: keys };
  assert.equal(parseSong({ ...chart, keySounds: keys.slice(0, 15) }).files.size, 18);
  assert.throws(() => parseSong(chart), /PCM16の合計サイズ/);
});

test('local folder and flat picker validate references and exact WAV shape', async () => {
  const json = new File([JSON.stringify(fixture())], 'song.json');
  const bed = new File([wav(1600)], 'background.wav');
  const key = new File([wav(400)], 'key.wav');
  assert.equal((await importSong([json, bed, key])).audio.get('notes/key.wav')[0][5], 0.125);
  Object.defineProperties(json, { webkitRelativePath: { value: 'Demo/song.json' } });
  Object.defineProperties(bed, { webkitRelativePath: { value: 'Demo/background.wav' } });
  Object.defineProperties(key, { webkitRelativePath: { value: 'Demo/notes/key.wav' } });
  assert.equal((await importSong([json, bed, key])).notes.length, 1);
  await assert.rejects(importSong([json, bed]), /必要なWAV/);
  assert.throws(() => pcm16(wav(400), 44100, 1, 400), /一致/);
  assert.throws(() => pcm16(wav(400).slice(0, 100), 8000, 1, 400), /切れています/);
});

test('manual timing, chords, same-lane layers, miss and scratch mapping', () => {
  const base = fixture();
  const second = { ...base.notes[0], id: 2 };
  const third = { ...base.notes[0], id: 3, lane: 3 };
  const fourth = { ...base.notes[0], id: 4, lane: 6, judgeSample: 1200 };
  const game = new Game(parseSong(fixture({ notes: [...base.notes, second, third, fourth] })));
  assert.deepEqual(game.hit(0, 768).notes.map(note => note.id), [1, 2]);
  assert.equal(game.hit(2, 808).grade, 'PERFECT');
  assert.equal(game.hit(0, 808), null);
  assert.equal(game.score, 3000);
  assert.equal(game.combo, 3);
  assert.equal(game.advance(1600, 'manual', true)[0].id, 4);
  assert.equal(game.counts.MISS, 1);
  assert.equal(laneForKey('Space'), 5);
  assert.equal(laneForKey('KeyQ', ['KeyQ']), 0);
  assert.ok(scratchDistance({ x: 0, y: 0 }, { x: 1, y: 25 }));
  assert.ok(!scratchDistance({ x: 0, y: 0 }, { x: 19, y: 1 }));
});

test('timestamp and scheduling diagnostics distinguish event delivery from chart-time error', () => {
  assert.deepEqual(estimateInput(1000, 988, 808, 8000), { frame: 712, handlerDelayMs: 12 });
  assert.deepEqual(estimateInput(1000, 1770000000000, 808, 8000), { frame: 808, handlerDelayMs: null });
  assert.deepEqual(segment({ frame: 8, start: 5, length: 10 }, 10, 16), { frame: 10, start: 7, length: 6 });
});

function fakeContext() {
  return {
    currentTime: 1, sampleRate: 8000, state: 'running', destination: {}, scheduled: [], stops: 0,
    createGain: () => ({ gain: {}, connect() {}, disconnect() {} }),
    createBufferSource() {
      return { connect() {}, disconnect() {}, start: (...args) => this.scheduled.push(args), stop: () => this.stops++ };
    },
    addEventListener(_, fn) { this.changed = fn; }, removeEventListener() {},
    async resume() { this.state = 'running'; },
  };
}

test('new keyboard defaults, remap, restore, reset and duplicate protection', () => {
  const data = new Map();
  const storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  assert.deepEqual(loadBindings(storage), ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'Space']);
  assert.equal(laneForKey('KeyJ'), -1);
  const changed = [...DEFAULT_KEYS];
  changed[3] = 'KeyH';
  saveBindings(storage, changed);
  assert.equal(laneForKey('KeyH', loadBindings(storage)), 3);
  assert.throws(() => saveBindings(storage, ['Space', ...DEFAULT_KEYS.slice(1)]), /重複/);
  assert.deepEqual(loadBindings(storage), changed);
  saveBindings(storage, DEFAULT_KEYS);
  assert.deepEqual(loadBindings(storage), DEFAULT_KEYS);
  assert.equal(textInput({ closest: selectors => selectors.includes('textarea') ? {} : null }), true);
  assert.equal(textInput({ closest: () => null }), false);
  assert.equal(currentKeyText(DEFAULT_KEYS, ['KEY1', 'KEY2', 'KEY3', 'KEY4', 'KEY5', 'SCRATCH']), 'KEY1：A / KEY2：S / KEY3：D / KEY4：F / KEY5：G / SCRATCH：Space');
});

test('cold and repeated starts reserve the initial samples only after audio is ready', async () => {
  const context = fakeContext();
  context.state = 'suspended';
  let finish = () => {};
  context.resume = () => new Promise(resolve => { finish = () => { context.state = 'running'; resolve(); }; });
  const rate = context.sampleRate;
  const attacks = [0, 0.02, 0.1, 0.5];
  const song = { rate, duration: rate, background: 'bed.wav',
    notes: attacks.map((time, id) => ({ id, playback: time * rate, key: { file: 'key.wav' }, start: 0, length: 8, gain: 1 })) };
  const engine = new AudioTransport(context, song, () => {}, new Map());
  const prepare = engine.play('auto');
  assert.equal(engine.state, 'starting');
  assert.equal(engine.started, false);
  assert.deepEqual(context.scheduled, []);
  finish();
  await prepare;
  for (let run = 0; run < 2; run++) {
    const anchor = engine.anchor;
    assert.equal(engine.started, false);
    context.currentTime = anchor + 0.3;
    engine.pump();
    assert.deepEqual(context.scheduled.slice(-5), [[anchor, 0, 1], ...attacks.map(time => [anchor + time, 0, 8 / rate])]);
    assert.equal(engine.late, 0);
    engine.reset();
    if (run === 0) await engine.play('auto');
  }
  context.state = 'suspended';
  context.resume = () => Promise.reject(new Error('fixture resume error'));
  await assert.rejects(engine.play('auto'), /fixture resume error/);
  assert.equal(engine.state, 'ready');
  context.state = 'running';
  await engine.play('auto');
  assert.equal(engine.state, 'playing');
  engine.dispose();
});

function longFixture() {
  const size = 8_000 * 30;
  return fixture({ version: 3, durationSamples: size * 10, chartOffsetSamples: 0, background: null,
    backgroundChunks: Array.from({ length: 10 }, (_, i) => ({ file: `background-${i}.wav`, startSample: i * size, frames: size })) });
}

test('v3 requires a gap-free, non-overlapping background covering the absolute timeline', () => {
  const doc = longFixture();
  const song = parseSong(doc);
  assert.deepEqual(plannedEvents(song, 'background').map(part => part.frame), doc.backgroundChunks.map(chunk => chunk.startSample));
  assert.throws(() => parseSong({ ...doc, backgroundChunks: doc.backgroundChunks.slice(1) }), /欠損/);
  assert.throws(() => parseSong({ ...doc, backgroundChunks: doc.backgroundChunks.slice(0, -1) }), /終端/);
  assert.throws(() => parseSong({ ...doc, chartOffsetSamples: 5 }), /原点/);
});

test('v3 holds adjacent chunks on one audio clock at late seek and resume', async () => {
  const context = fakeContext();
  context.createBuffer = () => ({ copyToChannel() {} });
  const song = parseSong(longFixture());
  const loaded = [];
  song.readChunk = async file => { loaded.push(file); return [new Float32Array(1)]; };
  const transport = new AudioTransport(context, song, () => {}, new Map());
  try {
    transport.seek(269 * song.rate);
    await transport.play('background');
    const anchor = transport.anchor;
    assert.deepEqual(loaded, ['background-8.wav', 'background-9.wav']);
    assert.deepEqual(context.scheduled, [[anchor, 29, 1], [anchor + 1, 0, 30]]);
    context.currentTime = anchor + 1.25;
    transport.pause();
    assert.equal(transport.frame, 270.25 * song.rate);
    await transport.play('auto');
    assert.deepEqual(context.scheduled.at(-1), [transport.anchor, .25, 29.75]);
    assert.equal(transport.chunkUnderruns, 0);
  } finally { transport.dispose(); }
});

test('v3 prefetches the third chunk without moving the clock anchor, and drops ended buffers', async () => {
  const context = fakeContext();
  context.createBuffer = () => ({ copyToChannel() {} });
  const song = parseSong(longFixture());
  song.readChunk = async () => [new Float32Array(1)];
  const engine = new AudioTransport(context, song, () => {}, new Map());
  try {
    await engine.play('background');
    const anchor = engine.anchor;
    const firstNode = engine.chunkNodes.keys().next().value;
    firstNode.onended();
    assert.equal(engine.chunkNodes.size, 1);
    context.currentTime = anchor + 56.5;
    engine.pump();
    await engine.chunkTask;
    assert.deepEqual(context.scheduled.at(-1), [anchor + 60, 0, 30]);
    assert.equal(engine.chunkNodes.size, 2);
    assert.equal(engine.anchor, anchor);
  } finally { engine.dispose(); }
});

test('v3 pauses at a missing chunk and discards an obsolete decode when restarted', async () => {
  const context = fakeContext();
  context.createBuffer = () => ({ copyToChannel() {} });
  const song = parseSong(longFixture());
  let complete;
  song.readChunk = file => file === 'background-2.wav' ? new Promise(resolve => { complete = resolve; }) : Promise.resolve([new Float32Array(1)]);
  const engine = new AudioTransport(context, song, () => {}, new Map());
  try {
    await engine.play('background');
    context.currentTime = engine.anchor + 59.5;
    engine.pump();
    const pending = engine.chunkTask;
    context.currentTime = engine.anchor + 60.1;
    engine.pump();
    assert.equal(engine.state, 'interrupted');
    assert.equal(engine.chunkUnderruns, 1);
    engine.seek(269 * song.rate);
    await engine.play('background');
    complete([new Float32Array(1)]);
    await pending;
    assert.equal(context.scheduled.length, 4);
  } finally { engine.dispose(); }
});

test('auto schedules sample-accurately, pause/interruption reschedule tails, retry starts at zero', async () => {
  const context = fakeContext();
  const song = parseSong(fixture());
  const engine = new AudioTransport(context, song, () => {}, new Map());
  await engine.play('auto');
  const anchor = engine.anchor;
  assert.equal(context.scheduled[1][0], anchor + 812 / 8000);
  assert.deepEqual(context.scheduled[1].slice(1), [30 / 8000, 120 / 8000]);
  context.currentTime = anchor + 850 / 8000;
  context.state = 'suspended';
  context.changed();
  assert.equal(engine.state, 'interrupted');
  assert.equal(engine.frame, 850);
  await engine.play('auto');
  assert.deepEqual(context.scheduled.at(-1), [engine.anchor, 68 / 8000, 82 / 8000]);
  engine.reset();
  assert.equal(engine.frame, 0);
  assert.equal(context.stops, 4);
});

test('manual input uses the live clock and unsounded notes are absent from the schedule', async () => {
  const context = fakeContext();
  const song = parseSong(fixture());
  const engine = new AudioTransport(context, song, () => {}, new Map());
  await engine.play('manual');
  assert.equal(context.scheduled.length, 1);
  context.currentTime = engine.anchor + 800 / 8000;
  const [sound] = engine.hit(song.notes);
  assert.ok(sound.scheduledFrame >= 824 && sound.scheduledFrame <= 825);
  assert.ok(sound.schedulingLeadMs >= 2.99);
  context.currentTime = engine.anchor + 870 / 8000;
  engine.pause();
  await engine.play('manual');
  assert.equal(context.scheduled.length, 4);
  assert.equal(context.scheduled.at(-1)[0], engine.anchor);
});
