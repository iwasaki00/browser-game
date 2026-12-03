import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

async function benchmark(count) {
  const { importSong } = await import('./song.js');
  const { qualityFiles } = await import('./demo.js');
  const { storedZip, zipFiles } = await import('./zip.js');
  const { AudioTransport } = await import('./audio.js');
  const { drawWindow, Game } = await import('./game.js');
  const files = qualityFiles();
  const doc = JSON.parse(new TextDecoder().decode(files.get('song.json')));
  const rate = doc.sampleRate;
  const asset = doc.keySounds[0];
  const assets = new Map();
  doc.notes = Array.from({ length: count }, (_, i) => {
    const frame = Math.round(rate * (0.4 + 6 * Math.floor(i / 4) / Math.ceil(count / 4)));
    const key = { ...asset, id: `unique-${i + 1}`, file: `notes/${i + 1}.wav` };
    assets.set(key.file, files.get(asset.file));
    return { id: i + 1, lane: (i % 6) + 1, keySoundId: key.id, judgeSample: frame, playbackSample: frame,
      sliceStartSample: 0, sliceLengthSamples: key.frames, gain: 0.05 };
  });
  doc.keySounds = [...assets.keys()].map((file, i) => ({ ...asset, file, id: `unique-${i + 1}` }));
  for (const key of [...files.keys()]) if (key.startsWith('notes/')) files.delete(key);
  for (const [file, bytes] of assets) files.set(file, bytes);
  files.set('song.json', new TextEncoder().encode(JSON.stringify(doc)).buffer);
  const zip = storedZip(files);
  const bytes = [...files.values()].reduce((sum, data) => sum + data.byteLength, 0);
  const begin = performance.now();
  const song = await importSong(await zipFiles(zip));
  const readMs = performance.now() - begin;
  const context = new AudioContext();
  await context.resume();
  const engineStart = performance.now();
  const engine = new AudioTransport(context, song);
  const decodedBytes = [...song.audio.values()].reduce((sum, tracks) => sum + tracks[0].byteLength, 0);
  const game = new Game(song);
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 480;
  const paint = canvas.getContext('2d');
  let maxVisible = 0, drawn = 0;
  const drawStart = performance.now();
  for (let i = 0; i < 360; i++) {
    const [first, end] = drawWindow(song.notes, rate * i / 60, rate);
    maxVisible = Math.max(maxVisible, end - first);
    paint.clearRect(0, 0, 960, 480);
    for (let j = first; j < end; j++) paint.fillRect(song.notes[j].lane * 160, (song.notes[j].judge - rate * i / 60) / 60, 140, 4);
    drawn += end - first;
  }
  const drawMs = (performance.now() - drawStart) / 360;
  const hitStart = performance.now();
  let hits = 0;
  for (const note of song.notes) if (game.hit(note.lane, note.judge)) hits++;
  const hitMs = performance.now() - hitStart;
  const boundaries = song.notes.flatMap(note => [[note.playback, 1], [note.playback + note.length, -1]]);
  boundaries.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let voices = 1, peakConcurrentVoices = voices;
  for (const [, change] of boundaries) peakConcurrentVoices = Math.max(peakConcurrentVoices, voices += change);
  const analyser = context.createAnalyser();
  const signal = new Float32Array(analyser.fftSize);
  let signalChecks = 0, silentChecks = 0;
  const sampleOutput = () => {
    if (context.currentTime < engine.anchor + 0.1) return;
    analyser.getFloatTimeDomainData(signal);
    signalChecks++;
    if (signal.every(sample => Math.abs(sample) < 0.00001)) silentChecks++;
  };
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  try {
    const startup = performance.now();
    await engine.play('auto');
    const startMs = performance.now() - startup;
    const firstQueued = engine.nodes.size;
    engine.master.connect(analyser);
    await sleep(1450);
    engine.pause();
    const paused = engine.frame;
    await sleep(90);
    if (paused !== engine.frame || paused === 0) throw new Error('pause position changed');
    await engine.play('auto');
    engine.master.connect(analyser);
    const limit = performance.now() + 7600;
    while (engine.frame < 6.6 * rate && performance.now() < limit) { sampleOutput(); await sleep(40); }
    if (engine.frame < 6.6 * rate) throw new Error('resume did not progress');
    const metrics = { notes: count, files: files.size, wavBytes: bytes - files.get('song.json').byteLength, zipBytes: zip.size,
      estimatedPcmAndAudioBufferBytes: 2 * decodedBytes, readMs, contextAndGameMs: drawStart - engineStart, drawMs, maxVisible, drawn,
      hitMs, inputGroupsHit: hits, judgedNotes: game.used.size, startMs, firstQueued, peakQueuedAndPlayingNodes: engine.peakNodes,
      reservations: engine.scheduled, lateReservations: engine.late, peakConcurrentVoices, signalChecks, silentChecks,
      pauseFrame: paused, continuedFrame: engine.frame };
    engine.reset();
    if (engine.nodes.size || engine.frame) throw new Error('stop did not clear audio');
    return metrics;
  } finally { engine.dispose(); await context.close(); }
}

export async function runQualityBenchmark({ evaluate, send, wait, url, browser }) {
  await send('Page.navigate', { url });
  await send('Page.bringToFront');
  await wait('document.querySelectorAll(".pad").length === 6', '負荷検証プレイヤー');
  const results = [];
  for (const count of [500, 1000, 2000]) {
    await send('Page.bringToFront');
    const row = await evaluate(`(${benchmark})(${count})`);
    assert.equal(row.judgedNotes, count);
    assert.ok(row.firstQueued < 60 && row.reservations >= count && row.lateReservations === 0 && row.signalChecks > 10 && row.silentChecks === 0, JSON.stringify(row));
    results.push(row);
    console.log(`${browser} ${JSON.stringify(row)}`);
  }
  if (process.env.LAB_PLAYER_ARTIFACTS) {
    const directory = process.env.LAB_PLAYER_ARTIFACTS;
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, `${browser.split(' ')[0].toLowerCase()}-performance.json`), JSON.stringify(results, null, 2) + '\n');
  }
}
