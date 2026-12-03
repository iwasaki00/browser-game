import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { calibrationMedian, judgmentFrame, shiftFrame } from '../player/timing.js';
import { importSong, parseSong } from '../player/song.js';
import { fingerprint, zipFiles } from '../player/zip.js';
import { Game } from '../player/game.js';

const chart = {
  format: 'rhythm-audio-lab-song', version: 2, title: '自作テスト', bpm: 120, sampleRate: 8000, channels: 1,
  durationSamples: 64, chartOffsetSamples: 0, background: 'background.wav',
  keySounds: [{ id: 'key', file: 'notes/one.wav', frames: 8 }],
  notes: [{ id: 1, lane: 6, judgeSample: 5, playbackSample: 5, keySoundId: 'key', sliceStartSample: 0, sliceLengthSamples: 8, gain: 1 }],
};
function wav(frames) {
  const bytes = Buffer.alloc(44 + frames * 2);
  bytes.write('RIFF'); bytes.write('WAVEfmt ', 8); bytes.write('data', 36);
  for (const [pos, n] of [[4, bytes.length - 8], [16, 16], [24, 8000], [28, 16000], [40, frames * 2]]) bytes.writeUInt32LE(n, pos);
  for (const [pos, n] of [[20, 1], [22, 1], [32, 2], [34, 16]]) bytes.writeUInt16LE(n, pos);
  bytes.writeInt16LE(4096, 44);
  return bytes;
}

function archive(entries, { corruptCrc = false, declaredSize } = {}) {
  const payload = [], central = [];
  let at = 0;
  for (const [path, bytes, compressed] of entries) {
    const name = Buffer.from(path);
    const data = compressed ? deflateRawSync(bytes) : bytes;
    const length = declaredSize ?? bytes.length;
    const crc = corruptCrc ? 0 : Number.parseInt(fingerprint(Uint8Array.from(bytes).buffer), 16);
    const local = Buffer.alloc(30), directory = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50, 0);
    directory.writeUInt32LE(0x02014b50, 0);
    for (const [buffer, start] of [[local, 6], [directory, 8]]) {
      buffer.writeUInt16LE(0x800, start);
      buffer.writeUInt16LE(compressed ? 8 : 0, start + 2);
      buffer.writeUInt32LE(crc, start + 8);
      buffer.writeUInt32LE(data.length, start + 12);
      buffer.writeUInt32LE(length, start + 16);
      buffer.writeUInt16LE(name.length, start + 20);
    }
    directory.writeUInt32LE(at, 42);
    payload.push(local, name, data);
    central.push(directory, name);
    at += local.length + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(central.reduce((sum, part) => sum + part.length, 0), 12);
  end.writeUInt32LE(at, 16);
  return new File([...payload, ...central, end], 'song.zip');
}

test('stored and deflated ZIP share exact song and WAV identity with a local folder', async () => {
  const json = Buffer.from(JSON.stringify(chart));
  const bed = wav(64), key = wav(8);
  const zipped = archive([['曲/song.json', json, true], ['曲/background.wav', bed, false], ['曲\\notes\\one.wav', key, true]]);
  const fromZip = await importSong(await zipFiles(zipped));
  const fromFolder = await importSong([new File([json], 'song.json'), new File([bed], 'background.wav'), new File([key], 'one.wav')]);
  assert.deepEqual(fromZip.identity, fromFolder.identity);
  assert.equal(fromZip.audio.get('notes/one.wav')[0][0], 0.125);
  assert.equal(fingerprint(new TextEncoder().encode('123456789').buffer), 'cbf43926');
});

test('rejects invalid ZIP traversal, missing assets, CRC damage and declared size or count abuse', async () => {
  const json = Buffer.from(JSON.stringify(chart));
  await assert.rejects(zipFiles(new File(['broken'], 'song.zip')), /ZIP/);
  await assert.rejects(zipFiles(archive([['../song.json', json, true]])), /ZIP/);
  await assert.rejects(zipFiles(archive([['..\\song.json', json, true]])), /ZIP/);
  await assert.rejects(zipFiles(archive(Array.from({ length: 2201 }, (_, i) => [`ignore/${i}.txt`, Buffer.alloc(1), false]))), /ZIP/);
  await assert.rejects(zipFiles(archive([['song.json', json, true]], { declaredSize: 41 * 1024 * 1024 })), /ZIP/);
  await assert.rejects(importSong(await zipFiles(archive([['song.json', json, false]], { corruptCrc: true }))), /JSON/);
  await assert.rejects(importSong(await zipFiles(archive([['song.json', json, true]]))), /必要なWAV/);
  const overflow = await zipFiles(archive([['song.json', json, true]], { declaredSize: 1 }));
  await assert.rejects(overflow[0].arrayBuffer(), /ZIP/);
});

test('loads the former 300-note boundary and rejects beyond the new ceiling', () => {
  const notes = Array.from({ length: 300 }, (_, i) => ({ ...chart.notes[0], id: i + 1, lane: i % 6 + 1 }));
  assert.equal(parseSong({ ...chart, notes }).notes.at(-1).id, 300);
  const expanded = Array.from({ length: 2000 }, (_, i) => ({ ...notes[i % 300], id: i + 1 }));
  assert.equal(parseSong({ ...chart, notes: expanded }).notes.at(-1).id, 2000);
  assert.throws(() => parseSong({ ...chart, notes: [...expanded, { ...notes[0], id: 2001 }] }), /件数/);
});

test('calibration median requires enough distinct beats and display correction has signed sample positions', () => {
  assert.equal(calibrationMedian([1, 2, 3, 4]), null);
  assert.equal(calibrationMedian([120, -40, 19, 11, 33, 20]), 20);
  assert.equal(shiftFrame(48000, 25, 48000), 49200);
  assert.equal(shiftFrame(48000, -25, 48000), 46800);
});

test('input compensation keeps a physically late hit inside the manual judgement window', () => {
  const song = parseSong({ ...chart, durationSamples: 8000, notes: [{ ...chart.notes[0], judgeSample: 4000, playbackSample: 4000 }] });
  const game = new Game(song);
  const at = judgmentFrame(5480, 180, song.rate);
  assert.equal(game.advance(at, 'manual').length, 0);
  assert.equal(game.hit(5, at).grade, 'PERFECT');
  assert.equal(new Game(song).advance(5480, 'manual').length, 1);
});
