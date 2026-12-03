import assert from 'node:assert/strict';
import test from 'node:test';
import { AudioTransport, resumeAudio } from '../player/audio.js';
import { qualityDemo, qualityZip } from '../player/demo.js';
import { drawWindow, Game, scratchDistance } from '../player/game.js';
import { importSong } from '../player/song.js';
import { restoreProfiles } from '../player/timing.js';
import { zipFiles } from '../player/zip.js';

test('analysis demo ZIP reloads the same 30-second six-lane chart and audio identity', async () => {
  const demo = await qualityDemo();
  const read = await importSong(await zipFiles(qualityZip()));
  assert.equal(read.duration / read.rate, 30);
  assert.ok(read.notes.length >= 30);
  assert.equal(new Set(read.notes.map(note => note.lane)).size, 6);
  assert.ok(read.notes.some((note, i) => note.judge === read.notes[i + 1]?.judge));
  assert.deepEqual(demo.identity, read.identity);
});

test('v0.5 offsets and named device profiles restore independently', () => {
  const old = restoreProfiles({ active: '別設定', profiles: [['別設定', { displayMs: -25, inputMs: 80 }]] });
  assert.equal(old.active, '別設定');
  assert.deepEqual(old.profiles.get('別設定'), { displayMs: -25, inputMs: 80, memo: '', trial: null });
  assert.equal(old.profiles.get('Bluetoothイヤホン').inputMs, 0);
  old.profiles.get('有線イヤホン').trial = { count: 8, medianMs: 12, evaluatedAt: '2026-12-03T00:00:00Z' };
  old.profiles.get('有線イヤホン').memo = 'テスト';
  const restored = restoreProfiles(JSON.parse(JSON.stringify({ active: '有線イヤホン', profiles: [...old.profiles] })));
  assert.deepEqual(restored.profiles.get(restored.active), old.profiles.get('有線イヤホン'));
});

function denseSong() {
  const key = { file: 'key.wav' };
  return { rate: 8000, duration: 100000, background: 'bed.wav',
    notes: Array.from({ length: 2000 }, (_, i) => ({ id: i + 1, lane: i % 6,
      judge: 2000 + i * 44, playback: 2000 + i * 44, key, start: 0, length: 400, gain: 1 })) };
}

test('drawing selects the visible range and judging advances each note only once', () => {
  const song = denseSong();
  const game = new Game(song);
  const [first, end] = drawWindow(song.notes, 36000, song.rate);
  assert.ok(first > 0 && end < 2000 && end - first < 450);
  const target = song.notes[900];
  assert.equal(game.hit(target.lane, target.judge).notes[0].id, target.id);
  assert.equal(game.advance(song.duration, 'manual', true).length, 1999);
  assert.equal(game.advance(song.duration, 'manual', true).length, 0);
  for (const x of [22, -22]) assert.ok(scratchDistance({ x: 0, y: 0 }, { x, y: 0 }));
});

test('large auto reserves a bounded window and keeps the exact song anchor after interruption', async () => {
  const song = denseSong();
  const context = {
    state: 'running', currentTime: 0, sampleRate: song.rate, destination: {},
    createGain: () => ({ gain: {}, connect() {}, disconnect() {} }),
    createBufferSource: () => ({ connect() {}, disconnect() {}, start() {}, stop() {} }),
    addEventListener(_, callback) { this.onstate = callback; }, removeEventListener() {},
    async resume() { this.state = 'running'; },
  };
  const engine = new AudioTransport(context, song, () => {}, new Map());
  try {
    await engine.play('auto');
    assert.equal(engine.nodes.size, 1);
    context.currentTime = engine.anchor + 0.22;
    engine.pump();
    assert.ok(engine.nodes.size > 1 && engine.nodes.size < 65);
    context.state = 'suspended';
    context.onstate();
    assert.equal(engine.state, 'interrupted');
    assert.equal(engine.frame, 1760);
    await engine.play('auto');
    assert.equal(engine.frame, 1760);
    assert.equal(engine.late, 0);
  } finally { engine.dispose(); }
  await assert.rejects(resumeAudio({ state: 'interrupted', resume: () => new Promise(() => {}) }, 10), /再開/);
});
