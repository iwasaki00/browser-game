import { DEFAULT_KEYS } from '../player/keys.js';
import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export async function runFullSongScenario({ send, evaluate, wait, click, value, url, packages, browser }) {
  assert.equal(packages.length, 2, 'Give the 120- and 300-second folders');
  await send('Page.navigate', { url });
  await send('Page.bringToFront');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 860, deviceScaleFactor: 1, mobile: false });
  await wait('document.querySelectorAll(".pad").length === 6', 'player ready');
  await evaluate(`{
    document.addEventListener('change', event => { if (event.target.id === 'folder') window.qaFiles = [...event.target.files]; }, true);
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = blob => { if (blob.type === 'application/json') window.qaLog = blob.text().then(JSON.parse); return create(blob); };
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (!this.download) click.call(this); };
  }`);
  const state = name => `document.querySelector('#status').dataset.state === '${name}'`;
  const frame = `Number(document.querySelector('#position').dataset.frame)`;
  const results = [];
  for (const folder of packages) {
    const song = JSON.parse(await readFile(join(folder, 'song.json'), 'utf8'));
    const rate = song.sampleRate;
    const duration = song.durationSamples / rate;
    if (process.env.LAB_FULL_ONLY_SECONDS && duration !== Number(process.env.LAB_FULL_ONLY_SECONDS)) continue;
    const t0 = performance.now();
    const { root } = await send('DOM.getDocument');
    const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '#folder' });
    await send('DOM.setFileInputFiles', { nodeId, files: [folder] });
    await wait(`!document.querySelector('#seek').hidden && ${state('ready')} && document.querySelector('#feedback').textContent.includes('${duration.toFixed(2)} 秒')`, 'full song folder');
    const loadMs = performance.now() - t0;
    const seamless = await evaluate(`(async () => {
      const { pcm16 } = await import('./song.js');
      const parts = ${JSON.stringify(song.backgroundChunks.slice(0, 2))};
      if (parts.length < 2) return null;
      const rate = ${rate}, channels = ${song.channels}, length = 4096;
      const context = new OfflineAudioContext(channels, length * 2, rate);
      const signals = [];
      for (const [index, part] of parts.entries()) {
        const file = window.qaFiles.find(item => item.name === part.file);
        const pcm = pcm16(await file.arrayBuffer(), rate, channels, part.frames);
        const buffer = context.createBuffer(channels, length, rate);
        const samples = pcm.map(channel => index === 0 ? channel.subarray(channel.length - length) : channel.subarray(0, length));
        samples.forEach((channel, ch) => buffer.copyToChannel(channel, ch));
        signals.push(samples);
        const node = context.createBufferSource(); node.buffer = buffer; node.connect(context.destination); node.start(index * length / rate);
      }
      const rendered = await context.startRendering();
      let maximum = 0;
      for (let channel = 0; channel < channels; channel++) {
        const output = rendered.getChannelData(channel);
        for (let i = 0; i < output.length; i++) maximum = Math.max(maximum, Math.abs(output[i] - signals[Math.floor(i / length)][channel][i % length]));
      }
      return maximum;
    })()`);
    if (seamless !== null) assert.ok(seamless <= 1 / 32768, `chunk seam ${seamless}`);
    await value('#mode', 'auto');
    const playStart = performance.now();
    await click('#play');
    await wait(state('playing'), 'auto starts');
    const startMs = performance.now() - playStart;
    const fullRun = process.env.LAB_FULL_RUN === '1' || duration <= 120 && process.env.LAB_FULL_RUN === 'basic';
    if (fullRun) {
      const deadline = Date.now() + (duration + 35) * 1000;
      while (!await evaluate(state('ended')) && Date.now() < deadline) {
        assert.ok(!await evaluate(`${state('interrupted')} || ${state('error')}`), await evaluate('document.querySelector("#status").textContent'));
        await sleep(800);
      }
      assert.equal(await evaluate(state('ended')), true, 'uninterrupted song end');
      assert.equal(await evaluate('Number(document.querySelector("#score").textContent)'), song.notes.length * 1000);
      console.log(`${browser}: ${duration}秒の連続オート完走 / ${song.notes.length}ノート`);
      await click('#stop');
    } else {
      await wait(`${frame} > ${rate}`, 'first second');
      await click('#stop');
    }
    const target = duration === 300 ? 269.26 : 99.26;
    await value('#mode', 'manual');
    await value('#seek-seconds', String(target));
    const beforeSeek = performance.now();
    await click('#seek');
    await wait(`${state('paused')} && ${frame} === ${Math.round(target * rate)}`, 'seek late');
    const seekMs = performance.now() - beforeSeek;
    const beforeResume = performance.now();
    await click('#play');
    await wait(state('playing'), 'resume late');
    const resumeMs = performance.now() - beforeResume;
    const note = song.notes.find(note => note.judgeSample >= target * rate);
    await wait(`${frame} >= ${note.judgeSample - rate * .075}`, 'late manual input');
    const code = DEFAULT_KEYS[note.lane - 1];
    const key = code === 'Space' ? ' ' : code.slice(-1).toLowerCase();
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key });
    const beforePause = performance.now();
    await click('#pause');
    await wait(state('paused'), 'pause');
    const pauseMs = performance.now() - beforePause;
    await click('#save-log');
    const log = await evaluate('window.qaLog');
    const hit = log.inputs.find(input => input.sounds.some(sound => sound.noteId === note.id));
    assert.ok(hit, JSON.stringify(log.inputs));
    assert.equal(log.startFrame, Math.round(target * rate));
    assert.equal(log.chartFormatVersion, 3);
    await click('#diagnostics-open');
    await click('#diagnostics-save');
    const diag = await evaluate('window.qaLog');
    await evaluate('document.querySelector("#diagnostics").close()');
    const result = { browser, duration, fullRun, loadMs, startMs, seekMs, resumeMs, pauseMs, seamless,
      chunkBytes: diag.autoSchedule.peakChunkAudioBufferBytes, keyBytes: diag.estimatedPcmAndAudioBuffersBytes,
      underruns: diag.autoSchedule.chunkUnderruns, contextRate: diag.sampleRate,
      lateDrawDifferenceMs: (hit.clockFrame - hit.lastDraw.songFrame) * 1000 / rate };
    assert.equal(result.underruns, 0);
    results.push(result);
    if (process.env.LAB_FULL_ARTIFACTS) {
      const dir = process.env.LAB_FULL_ARTIFACTS;
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, `${browser}-${duration}-take.json`), JSON.stringify(log, null, 2) + '\n');
      if (duration === 300) {
        const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
        await writeFile(join(dir, `${browser}-full-player.png`), Buffer.from(data, 'base64'));
      }
    }
    const pausedFrame = log.transitions.findLast(item => item.state === 'paused').frame;
    const beforePausedResume = performance.now();
    await click('#play');
    await wait(`${state('playing')} && ${frame} >= ${pausedFrame + Math.round(rate * .03)}`, 'resume from the same paused position');
    result.pausedResumeMs = performance.now() - beforePausedResume;
    await click('#retry');
    await wait(`${state('playing')} && ${frame} < ${rate}`, 'retry resets to zero');
    const beforeStop = performance.now();
    await click('#stop');
    await wait(state('ready'), 'stop resets playback');
    result.stopMs = performance.now() - beforeStop;
    if (process.env.LAB_FULL_ARTIFACTS)
      await writeFile(join(process.env.LAB_FULL_ARTIFACTS, `${browser}-browser-results.json`), JSON.stringify(results, null, 2) + '\n');
    console.log(JSON.stringify(result));
  }
}
