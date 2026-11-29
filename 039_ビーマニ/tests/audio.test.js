import test from 'node:test';
import assert from 'node:assert/strict';
import { alignSource, buildMix, clipSpan, firstSignal, measure, renderSamples } from '../src/audio/processing.js';
import { readAudio, wavMetadata } from '../src/audio/files.js';
import { Transport } from '../src/audio/playback.js';

const track = (...channels) => ({ sampleRate: 1000, channels: channels.map(values => Float32Array.from(values)) });
const options = { removal: 1, timing: 0, noteLength: 0.004, backgroundGain: 1, masterGain: 1, fadeIn: 0, fadeOut: 0 };
const note = (id, frame, lane = '1') => ({ id, time: frame / 1000, lane });

test('subtracts a scaled stem and adds exactly the removed samples', () => {
  const original = track([0.5, 0.75, 0.5, 0.25, 0.125]);
  const source = track([0.25, 0.5, 0.25, 0.125, 0]);
  const mix = buildMix(original, source.channels, [note(1, 1)], { ...options, removal: 0.5 });
  assert.deepEqual([...mix.background[0]], [0.5, 0.5, 0.375, 0.1875, 0.125]);
  assert.deepEqual([...renderSamples(mix, 'auto', 0, 5)[0]], [...original.channels[0]]);
});

test('overlapping stereo clips share the removed signal, including their fades', () => {
  const original = track(Array(10).fill(0.625), Array(10).fill(-0.75));
  const source = track(Array(10).fill(0.4), Array(10).fill(-0.5));
  const mix = buildMix(original, source.channels, [note(1, 2), note(2, 2), note(3, 3)], { ...options, fadeIn: 0.002, fadeOut: 0.001 });
  assert.equal(mix.edgePeak, 0);
  const auto = renderSamples(mix, 'auto', 0, 10);
  const metrics = measure(auto, original.channels);
  assert.ok(metrics.errorPeak < 1e-7);
  assert.ok(mix.clips.every(clip => clip.channels[0].some(value => value !== 0)));
  assert.ok(mix.background[0][4] > 0.2);
});

test('alignment pads, crops and maps channels with explicit sample offsets', () => {
  const stereo = track([0, 0, 0], [0, 0, 0]);
  const mono = track([0.25, 0.5, 0.75, 1]);
  const left = alignSource(stereo, mono, -1);
  assert.deepEqual(left.channels.map(c => [...c]), [[0.5, 0.75, 1], [0.5, 0.75, 1]]);
  const right = alignSource(track([0, 0, 0]), track([0.25, 0.5], [0.75, 0.5]), 1);
  assert.deepEqual([...right.channels[0]], [0, 0.5, 0.5]);
  assert.equal(firstSignal(right.channels), 1);
  assert.equal(alignSource(stereo, mono, 10).overlapFrames, 0);
  assert.throws(() => alignSource(stereo, { ...mono, sampleRate: 48000 }, 0), /サンプルレート/);
});

test('clip offsets stay in bounds at the start, end and selected playback range', () => {
  const original = track([0.5, 0.5, 0.5, 0.5]);
  const mix = buildMix(original, original.channels, [note(1, 0), note(2, 3)], { ...options, timing: -0.001 });
  assert.equal(mix.clips[1].size, 1);
  assert.deepEqual(clipSpan(-1, 4, 0, 2), { first: 0, offset: 1, length: 2 });
  assert.equal(clipSpan(3, 1, 0, 3), null);
  assert.equal(renderSamples(mix, 'auto', 0, 4)[0].length, 4);
  assert.ok(renderSamples(mix, 'auto', 0, 4)[0].every(Number.isFinite));
});

test('gain applies to the correct inputs and reports clipping by channel sample', () => {
  const original = track([0.75, -0.5, 0.05]);
  const mix = buildMix(original, original.channels, [note(1, 0)], { ...options, noteLength: 0.001, backgroundGain: 0.5, masterGain: 2 });
  const samples = renderSamples(mix, 'auto', 0, 3);
  assert.equal(samples[0][0], 1.5);
  assert.equal(samples[0][1], -0.5);
  assert.equal(measure(samples).clipped, 1);
  assert.equal(measure(renderSamples(mix, 'original', 0, 3)).clipped, 1);
  assert.equal(measure(renderSamples(mix, 'background', 0, 3)).clipped, 0);
});

test('WAV metadata remains distinct from decoded metadata and malformed chunks are safe', async () => {
  const bytes = new ArrayBuffer(36);
  const view = new DataView(bytes);
  for (const [offset, text] of [[0, 'RIFF'], [8, 'WAVE'], [12, 'fmt ']]) {
    [...text].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)));
  }
  view.setUint32(16, 16, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 44100, true);
  assert.deepEqual(wavMetadata(bytes), { channels: 1, sampleRate: 44100 });
  const file = { size: bytes.byteLength, name: 'sample.wav', arrayBuffer: async () => bytes };
  const samples = Float32Array.of(0, 1);
  const context = { decodeAudioData: async () => ({ length: 2, duration: 2 / 48000, numberOfChannels: 1, sampleRate: 48000, getChannelData: () => samples }) };
  assert.deepEqual(await readAudio(context, file), { name: 'sample.wav', metadata: { channels: 1, sampleRate: 44100 }, sampleRate: 48000, channels: [samples] });
  view.setUint32(16, 1000, true);
  assert.equal(wavMetadata(bytes), null);
});

test('file reading distinguishes empty files, read failures and decode failures', async () => {
  await assert.rejects(readAudio({}, {}), /空/);
  await assert.rejects(readAudio({}, { size: 1, arrayBuffer: async () => { throw Error(); } }), /読み取り/);
  const invalid = { size: 1, arrayBuffer: async () => new ArrayBuffer(1) };
  await assert.rejects(readAudio({ decodeAudioData: async () => { throw Error(); } }, invalid), /デコード/);
});

function fakeContext() {
  return {
    currentTime: 0, destination: {}, nodes: [],
    createGain: () => ({ gain: {}, connect() {}, disconnect() {} }),
    createBuffer: () => ({ copyToChannel() {} }),
    createBufferSource() {
      const source = { connect() {}, disconnect() {}, start(...args) { this.args = args; }, stop() { this.stopped = true; } };
      this.nodes.push(source);
      return source;
    },
  };
}

test('play schedules by audio clock, pause cancels nodes, resume keeps sample offsets, stop resets', () => {
  const context = fakeContext();
  const original = track(Array(1000).fill(0.5));
  const mix = buildMix(original, original.channels, [note(1, 100)], { ...options, noteLength: 0.2 });
  const transport = new Transport(context, () => {});
  transport.configure(mix, 'auto', 0, 800);
  transport.play();
  assert.deepEqual(context.nodes.map(node => node.args), [[0.075, 0, 0.8], [0.175, 0, 0.2]]);
  context.currentTime = 0.225;
  transport.pause();
  assert.equal(transport.frame, 150);
  assert.ok(context.nodes.every(node => node.stopped));
  transport.play();
  assert.deepEqual(context.nodes.slice(2).map(node => node.args), [[0.3, 0.15, 0.65], [0.3, 0.05, 0.15]]);
  transport.stop();
  assert.equal(transport.frame, 0);
  assert.ok(context.nodes.every(node => node.stopped));
});

test('manual hits trigger each note once and resume the tail of the recorded hit', () => {
  const context = fakeContext();
  const original = track(Array(1000).fill(0.5));
  const mix = buildMix(original, original.channels, [note(1, 200)], { ...options, noteLength: 0.3 });
  const transport = new Transport(context, () => {});
  transport.configure(mix, 'manual', 0, 800);
  transport.play();
  assert.equal(transport.hit('1'), null);
  context.currentTime = 0.275;
  assert.equal(transport.hit('2'), null);
  assert.equal(transport.hit('1').start, 212);
  assert.equal(transport.hit('1'), null);
  context.currentTime = 0.375;
  transport.pause();
  transport.play();
  assert.deepEqual(context.nodes.at(-1).args, [0.45, 0.088, 0.212]);
  transport.stop();
  assert.equal(transport.events.length, 0);
});
