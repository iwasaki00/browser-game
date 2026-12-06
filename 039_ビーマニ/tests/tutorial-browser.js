import { DEFAULT_KEYS } from '../player/keys.js';
import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export async function runTutorialScenario({ send, evaluate, wait, click, url, playerPackage, browser }) {
  await send('Page.navigate', { url });
  await send('Page.bringToFront');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 870, deviceScaleFactor: 1, mobile: false });
  await wait('document.querySelectorAll(".pad").length === 6', 'player initializes');
  const state = name => `document.querySelector('#status').dataset.state === '${name}'`;
  const frame = `Number(document.querySelector('#position').dataset.frame)`;
  const keyCodes = [...DEFAULT_KEYS];
  async function press(code) {
    const key = code === 'Space' ? ' ' : code.at(-1).toLowerCase();
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key });
  }
  assert.equal(await evaluate('document.querySelectorAll(".pad small")[3].textContent'), 'F');
  assert.equal(await evaluate('document.querySelectorAll(".pad small")[4].textContent'), 'G');
  assert.match(await evaluate('document.querySelector("#current-keys").textContent'), /KEY4：F.*SCRATCH：Space/);
  await click('#keys-open');
  await click('#keys-rows button:nth-child(4)');
  await press('KeyA');
  assert.match(await evaluate('document.querySelector("#keys-message").textContent'), /使用中/);
  await press('KeyH');
  assert.match(await evaluate('document.querySelector("#keys-rows button:nth-child(4)").textContent'), /H/);
  assert.match(await evaluate('document.querySelector("#keys-current").textContent'), /KEY4：H/);
  assert.match(await evaluate('document.querySelector("#keys-message").textContent'), /KEY4 = H/);
  if (process.env.LAB_TUTORIAL_ARTIFACTS) {
    await mkdir(process.env.LAB_TUTORIAL_ARTIFACTS, { recursive: true });
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await writeFile(join(process.env.LAB_TUTORIAL_ARTIFACTS, `${browser}-key-settings.png`), Buffer.from(shot.data, 'base64'));
  }
  await click('#keys-save');
  await send('Page.reload');
  await wait('document.querySelectorAll(".pad small")[3]?.textContent === "H"', 'restores remapped KEY4 after reload');
  assert.match(await evaluate('document.querySelector("#current-keys").textContent'), /KEY4：H/);
  keyCodes[3] = 'KeyH';
  async function hit(at, lane, rate) {
    await wait(`${frame} >= ${Math.max(0, at - Math.round(rate * .06))}`, `lane ${lane + 1}`);
    await press(keyCodes[lane]);
  }
  await evaluate(`{
    const Audio = window.AudioContext;
    window.AudioContext = class extends Audio {
      createBufferSource() {
        const node = super.createBufferSource();
        const start = node.start.bind(node);
        node.start = (at, ...args) => {
          if (node.buffer.duration >= 4) window.qaAnchor = { context: this, at };
          return start(at, ...args);
        };
        return node;
      }
    };
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = blob => { if (blob.type === 'application/json') window.qaLog = blob.text().then(JSON.parse); return create(blob); };
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (!this.download) click.call(this); };
  }`);
  async function playNotes(notes, rate) {
    if (browser !== 'Edge') {
      for (const [time, lane] of notes) await hit(Math.round(time * rate), lane, rate);
      return;
    }
    // Run timed inputs together in the page so CDP delivery stalls do not shift the test beats.
    await evaluate(`(async () => {
      const { context, at } = window.qaAnchor;
      const codes = ${JSON.stringify(keyCodes)};
      await Promise.all(${JSON.stringify(notes)}.map(([time, lane]) => new Promise(resolve => {
        setTimeout(() => {
          const code = codes[lane];
          const key = code === 'Space' ? ' ' : code.at(-1).toLowerCase();
          for (const type of ['keydown', 'keyup']) document.body.dispatchEvent(new KeyboardEvent(type, { code, key, bubbles: true }));
          resolve();
        }, Math.max(0, (at + time - .015 - context.currentTime) * 1000));
      })));
    })()`);
  }
  await click('#practice-open');
  for (const [index, notes] of [[[1.5, 0]], [[1.5, 1], [2.2, 2], [2.9, 3], [3.6, 4]], [[1.7, 5]]].entries()) {
    await wait(`document.querySelector('#practice-title').textContent.startsWith('${index + 1} / 3') && ${state('ready')}`, 'practice stage ready');
    assert.equal(await evaluate('document.querySelector("#practice-next").disabled'), true);
    if (index === 0) {
      await click('#play');
      await wait(`${state('playing')} && ${frame} > 0`, 'audio started before testing focused input');
      assert.equal(await evaluate(`(() => {
        const input = document.createElement('textarea');
        document.body.append(input);
        input.focus();
        const allowed = ['KeyA', 'Space'].every(code => input.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true })));
        input.remove();
        return allowed;
      })()`), true);
      const deadline = Date.now() + 14000;
      while (!await evaluate(state('ended')) && Date.now() < deadline) {
        if (await evaluate(state('interrupted'))) {
          await send('Page.bringToFront');
          await click('#play');
        }
        await delay(100);
      }
      assert.equal(await evaluate(state('ended')), true, await evaluate('document.querySelector("#status").textContent'));
      assert.equal(await evaluate('document.querySelector("#practice-next").disabled'), true);
      assert.match(await evaluate('document.querySelector("#practice-result").textContent'), /リトライ/);
    }
    const nextEnabled = '!document.querySelector("#practice-next").disabled';
    for (let attempt = 0; attempt < 3; attempt++) {
      await click(attempt === 0 && index !== 0 ? '#play' : '#retry');
      await wait(`${state('playing')} && ${frame} < 24000`, 'explicit start at zero');
      await playNotes(notes, 48000);
      if (await evaluate(nextEnabled)) break;
    }
    if (!await evaluate(nextEnabled)) {
      await click('#save-log');
      const attempt = await evaluate('window.qaLog');
      throw new Error(`${browser} 練習 ${index + 1} ${JSON.stringify(attempt?.inputs.map(input => [input.lane, input.grade, input.judgedFrame]))}`);
    }
    if (index === 1 && process.env.LAB_TUTORIAL_ARTIFACTS) {
      await mkdir(process.env.LAB_TUTORIAL_ARTIFACTS, { recursive: true });
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      await writeFile(join(process.env.LAB_TUTORIAL_ARTIFACTS, `${browser}-tutorial.png`), Buffer.from(shot.data, 'base64'));
    }
    await click('#practice-next');
  }
  await wait('document.querySelector("#practice-guide").hidden && document.querySelector("#song").textContent.includes("LAB DEMO")', 'returns to normal play');
  const path = await realpath(playerPackage);
  const manifest = JSON.parse(await readFile(join(path, 'song.json'), 'utf8'));
  const { root } = await send('DOM.getDocument');
  const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '#folder' });
  await send('DOM.setFileInputFiles', { nodeId, files: [path] });
  const loaded = `document.querySelector('#song').textContent.includes(${JSON.stringify(manifest.title)}) && ${state('ready')}`;
  if (await evaluate(`${state('ready')} && !(${loaded})`)) {
    if (await evaluate('document.querySelector("#folder").files.length > 0'))
      await evaluate('document.querySelector("#folder").dispatchEvent(new Event("change", { bubbles: true }))');
    else {
      const files = (await readdir(path, { recursive: true, withFileTypes: true }))
        .filter(item => item.isFile() && (item.name === 'song.json' || item.name.endsWith('.wav')))
        .map(item => join(item.parentPath, item.name));
      const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '#files' });
      await send('DOM.setFileInputFiles', { nodeId, files });
      if (await evaluate(`${state('ready')} && !(${loaded})`))
        await evaluate('document.querySelector("#files").dispatchEvent(new Event("change", { bubbles: true }))');
    }
  }
  const loadDeadline = Date.now() + 22000;
  while (!await evaluate(loaded) && Date.now() < loadDeadline) {
    if (await evaluate(state('error'))) break;
    await delay(125);
  }
  assert.equal(await evaluate(loaded), true, `actual editor package: ${await evaluate('document.querySelector("#status").textContent')}`);
  const first = manifest.notes[0];
  let log;
  for (let attempt = 0; attempt < 3; attempt++) {
    await click(attempt === 0 ? '#play' : '#retry');
    await wait(state('playing'), 'editor package starts');
    await playNotes([[first.judgeSample / manifest.sampleRate, first.lane - 1]], manifest.sampleRate);
    await click('#pause');
    await click('#save-log');
    log = await evaluate('window.qaLog');
    if (log.inputs.some(input => input.sounds.some(sound => sound.noteId === first.id))) break;
  }
  assert.equal(log.title, manifest.title);
  assert.ok(log.inputs.some(input => input.sounds.some(sound => sound.noteId === first.id)), JSON.stringify(log.inputs));
  assert.match(await evaluate('document.querySelector("#current-keys").textContent'), /KEY4：H.*SCRATCH：Space/);
  if (process.env.LAB_TUTORIAL_ARTIFACTS) {
    const folder = process.env.LAB_TUTORIAL_ARTIFACTS;
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await writeFile(join(folder, `${browser}-player.png`), Buffer.from(shot.data, 'base64'));
    await writeFile(join(folder, `${browser}-tutorial-take.json`), JSON.stringify(log, null, 2) + '\n');
  }
  await click('#keys-open');
  await click('#keys-reset');
  await click('#keys-save');
  assert.equal(await evaluate('document.querySelectorAll(".pad small")[3].textContent'), 'F');
  console.log(`${browser} · キー変更・復元・初期化、文字入力抑制、練習3段階、MISS後リトライ、WinForms出力の手動発音とログ保存 OK`);
}
