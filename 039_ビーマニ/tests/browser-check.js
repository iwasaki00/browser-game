import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { labServer } from '../tools/serve.js';
import { runPlayerScenario } from './player-browser.js';
import { runQualityBenchmark } from './quality-browser.js';
import { runFullSongScenario } from './full-browser.js';
import { runTutorialScenario } from './tutorial-browser.js';
import { runInputFeedbackScenario } from './input-feedback-browser.js';

const playerOnly = process.argv[2] === '--player';
const qualityOnly = process.argv[2] === '--quality';
const fullOnly = process.argv[2] === '--full';
const tutorialOnly = process.argv[2] === '--tutorial';
const inputFeedbackOnly = process.argv[2] === '--input-feedback';
const playerPackage = process.argv[3];
if (playerOnly && !playerPackage) throw new Error('npm run test:player:browser -- <WinFormsで書き出した曲フォルダ>');

async function waitFor(check, label) {
  for (let i = 0; i < 140; i++) {
    const value = await check();
    if (value) return value;
    await delay(50);
  }
  throw new Error(`待機タイムアウト · ${label}`);
}

async function browserPaths() {
  const programs = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
  const candidates = [
    ['Chrome', process.env.LAB_CHROME, 'Google/Chrome/Application/chrome.exe'],
    ['Edge', process.env.LAB_EDGE, 'Microsoft/Edge/Application/msedge.exe'],
  ];
  const found = [];
  for (const [name, override, suffix] of candidates) {
    for (const path of override ? [override] : programs.map(dir => join(dir, suffix))) {
      try { await access(path); found.push([name, path]); break; } catch { /* 別のインストール先を確認 */ }
    }
  }
  return found;
}

async function runBrowser(name, executable, url) {
  const tempRoot = await realpath(tmpdir());
  const profile = await mkdtemp(join(tempRoot, 'rhythm-lab-cdp-'));
  const browser = spawn(executable, ['--headless=new', '--remote-debugging-port=0', '--no-first-run', '--mute-audio',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    ...(playerOnly || fullOnly || tutorialOnly || ['--ux','--library'].includes(process.argv[2]) ? [] : ['--autoplay-policy=no-user-gesture-required']), `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
  let processError;
  browser.on('error', error => { processError = error; });
  let socket;
  try {
    const endpoint = await waitFor(async () => {
      if (processError) throw processError;
      if (browser.exitCode !== null) throw new Error(`${name} が終了しました。`);
      try { return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; } catch { return null; }
    }, `${name} DevTools`);
    const targets = await (await fetch(`http://127.0.0.1:${endpoint}/json/list`)).json();
    const version = await (await fetch(`http://127.0.0.1:${endpoint}/json/version`)).json();
    socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    let id = 0;
    const waiting = new Map();
    const exceptions = [];
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails);
      waiting.get(message.id)?.(message);
    });
    function send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const callId = ++id;
        const action = params.type ? `${method} (${params.type})` : method;
        const timer = setTimeout(() => { waiting.delete(callId); reject(new Error(`${name} CDP timeout · ${action}`)); }, qualityOnly ? 25000 : 10000);
        waiting.set(callId, message => {
          clearTimeout(timer);
          waiting.delete(callId);
          if (message.error) reject(new Error(message.error.message));
          else resolve(message.result);
        });
        socket.send(JSON.stringify({ id: callId, method, params }));
      });
    }
    async function evaluate(expression) {
      const reply = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
      if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text);
      return reply.result.value;
    }
    const wait = (expression, label) => waitFor(() => evaluate(expression), label);
    const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const value = (selector, next) => evaluate(`{
      const input = document.querySelector(${JSON.stringify(selector)});
      input.value = ${JSON.stringify(next)};
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }`);
    const position = () => evaluate('parseFloat(document.querySelector("#position").textContent)');
    await send('Runtime.enable');
    if (process.argv[2] === '--keyboard') {
      const { keyboardCheck } = await import('./keyboard-browser.js');
      await keyboardCheck({send,evaluate,wait,click,name,url});
      assert.deepEqual(exceptions,[]);
      return;
    }
    if (process.argv[2] === '--library') {
      const { checkLibrary } = await import('./library-browser.js');
      await checkLibrary({send,evaluate,click,wait,name,url,fixture:playerPackage});
      assert.deepEqual(exceptions,[]);
      return;
    }
    if (process.argv[2] === '--access') {
      const { checkAccess } = await import('./access-browser.js');
      await checkAccess({send,evaluate,click,wait,name,url:playerPackage || new URL('player/',url).href});
      assert.deepEqual(exceptions,[]);
      return;
    }
    if (process.argv[2] === '--zip') {
      const { writeFile } = await import('node:fs/promises');
      assert.ok(playerPackage, 'Specify the editor-exported ZIP path(s)');
      const page = new URL('player/', url).href;
      await send('Page.navigate', { url: page });
      await send('Emulation.setDeviceMetricsOverride', { width: 1160, height: 760, deviceScaleFactor: 1, mobile: false });
      await wait('document.querySelectorAll(".pad").length === 6', 'プレイ画面の初期化');
      for (const arg of process.argv.slice(3)) {
        const file = await realpath(arg);
        const { root } = await send('DOM.getDocument');
        const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '#zip' });
        await evaluate('document.querySelector("#feedback").textContent = ""');
        await send('DOM.setFileInputFiles', { nodeId, files: [file] });
        const text = await waitFor(async () => {
          const info = await evaluate('document.querySelector("#feedback").textContent');
          if (info.includes('曲データ v')) return info;
          await delay(180);
        }, '曲ZIPの読込 ' + basename(file));
        const title = await evaluate('document.querySelector("#song").textContent');
        assert.ok(title);
        assert.match(await evaluate('document.querySelector("#meta").textContent'), /[1-9]\d* ノート/);
        const screenshot = await send('Page.captureScreenshot', { format: 'png' });
        await writeFile(join(dirname(file), name + '-' + basename(file) + '.png'), Buffer.from(screenshot.data, 'base64'), { flag: 'wx' });
        console.log(name, version.Browser, basename(file), title, text);
      }
      assert.deepEqual(exceptions, []);
      return;
    }
    if (process.argv[2] === '--ux') {
      const { run } = await import('./ux-browser.js');
      await run({send,evaluate,click,wait,name,url:new URL('player/',url).href});
      assert.deepEqual(exceptions,[]);
      return;
    }
    if (inputFeedbackOnly) {
      await runInputFeedbackScenario({ send, evaluate, wait, click, value, url: new URL('player/', url).href, browser: name });
      assert.deepEqual(exceptions, []);
      return;
    }
    if (tutorialOnly) {
      await runTutorialScenario({ send, evaluate, wait, click, url: new URL('player/', url).href, playerPackage, browser: name });
      assert.deepEqual(exceptions, []);
      return;
    }
    if (fullOnly) {
      await runFullSongScenario({ send, evaluate, wait, click, value, url: new URL('player/', url).href, packages: process.argv.slice(3), browser: name });
      assert.deepEqual(exceptions, []);
      return;
    }
    if (qualityOnly) {
      await runQualityBenchmark({ send, evaluate, wait, url: new URL('player/', url).href, browser: `${name} (${version.Browser})` });
      assert.deepEqual(exceptions, []);
      return;
    }
    if (playerOnly) {
      await runPlayerScenario({ send, evaluate, wait, click, value, url: new URL('player/', url).href, playerPackage, browser: `${name} (${version.Browser})` });
      assert.deepEqual(exceptions, []);
      return;
    }
    await send('Page.navigate', { url });
    await wait('document.querySelector("#version")?.textContent === "v0.1.1"', '初期表示');
    await click('#demo');
    assert.equal(await evaluate('document.querySelectorAll("#notes tr").length'), 16);
    assert.match(await evaluate('document.querySelector("#source-info").textContent'), /デコード \d+ Hz \/ 2 ch/);
    await click('#compare');
    await wait('document.querySelectorAll("#metrics tbody tr").length === 5', '原曲とオートのオフライン比較');
    const metrics = await evaluate('[...document.querySelectorAll("#metrics tbody tr")].map(row => [...row.cells].map(cell => cell.textContent))');
    assert.ok(Number(metrics[2][2]) < 1e-6, JSON.stringify(metrics));
    assert.ok(Number(metrics[4][2]) < 1e-6, JSON.stringify(metrics));
    await value('#memo', 'ブラウザ試聴テスト');
    await click('#save-evaluation');
    assert.equal(await evaluate('JSON.parse(localStorage.getItem("rhythm-audio-lab-evaluations"))[0].metrics.rows.length'), 5);
    await evaluate(`{
      const data = new DataTransfer();
      data.items.add(new File(['broken'], 'broken.wav', { type: 'audio/wav' }));
      const input = document.querySelector('#original-file');
      input.files = data.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }`);
    await wait('document.querySelector("#status").textContent.includes("デコードできません")', 'デコードエラー');
    assert.equal(await evaluate('document.querySelectorAll("#notes tr").length'), 16);
    await value('#note-time', '0.75');
    await click('#add-note');
    assert.equal(await evaluate('document.querySelectorAll("#notes tr").length'), 17);
    await click('[aria-label="ノート17を削除"]');
    assert.equal(await evaluate('document.querySelectorAll("#notes tr").length'), 16);
    await value('#range-start', '0.4');
    await value('#range-end', '1.2');
    for (const mode of ['original', 'background', 'auto']) {
      await click(`input[value=${mode}]`);
      await click('#play');
      await wait('parseFloat(document.querySelector("#position").textContent) > 0.47', `${mode} 再生`);
      await click('#pause');
      const paused = await position();
      await delay(100);
      assert.equal(await position(), paused);
      await click('#play');
      await wait(`parseFloat(document.querySelector("#position").textContent) > ${paused}`, `${mode} 再開`);
      await click('#stop');
      assert.equal(await position(), 0.4);
    }
    await click('input[value=manual]');
    await click('#play');
    await wait('parseFloat(document.querySelector("#position").textContent) > 0.45', '手動入力タイミング');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyA', key: 'a' });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyA', key: 'a' });
    await wait('document.querySelector("#manual-info").textContent.includes("今回の入力 1 件")', 'キーボード手動入力');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    const point = await evaluate(`(() => {
      const pad = document.querySelector('#pads button:nth-child(2)');
      pad.scrollIntoView({ block: 'center' });
      const rect = pad.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    })()`);
    await wait('parseFloat(document.querySelector("#position").textContent) > 0.87', '手動ボタンのタイミング');
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await wait('document.querySelector("#manual-info").textContent.includes("今回の入力 2 件")', 'ボタン手動入力');
    await wait('document.querySelector("#status").textContent.includes("終了しました")', '自然終了');
    await click('#compare');
    await wait('document.querySelectorAll("#metrics tbody tr").length === 6', '手動ログの描画');
    assert.equal(await evaluate('document.documentElement.scrollWidth === innerWidth'), true, 'モバイル幅でページ全体が横にはみ出さない');
    await evaluate(`{
      function wav(rate, name) {
        const frames = rate;
        const bytes = new ArrayBuffer(44 + frames * 2);
        const data = new DataView(bytes);
        for (const [start, text] of [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'data']]) {
          [...text].forEach((char, i) => data.setUint8(start + i, char.charCodeAt(0)));
        }
        for (const [start, value] of [[4, bytes.byteLength - 8], [16, 16], [24, rate], [28, rate * 2], [40, frames * 2]]) data.setUint32(start, value, true);
        for (const [start, value] of [[20, 1], [22, 1], [32, 2], [34, 16]]) data.setUint16(start, value, true);
        for (let i = rate / 10; i < frames; i++) data.setInt16(44 + 2 * i, 25000 * Math.sin(2 * Math.PI * 440 * i / rate), true);
        return new File([bytes], name, { type: 'audio/wav' });
      }
      for (const [selector, rate, name] of [['#original-file', 44100, 'original.wav'], ['#stem-file', 32000, 'stem.wav']]) {
        const transfer = new DataTransfer();
        transfer.items.add(wav(rate, name));
        const input = document.querySelector(selector);
        input.files = transfer.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }`);
    await wait('document.querySelector("#source-info").textContent.includes("WAV 44100 Hz") && document.querySelector("#source-info").textContent.includes("WAV 32000 Hz")', '異なるレートのWAVをデコード');
    const rates = await evaluate('[...document.querySelector("#source-info").textContent.matchAll(/デコード (\\d+) Hz/g)].map(match => match[1])');
    assert.equal(rates.length, 2);
    assert.equal(rates[0], rates[1]);
    await value('#note-time', '0.1');
    await click('#add-note');
    await value('#master-gain', '200');
    await click('input[value=auto]');
    await click('#compare');
    await wait('document.querySelectorAll("#metrics tbody tr").length === 5', '音量変更後の比較');
    assert.ok(await evaluate('[...document.querySelectorAll("#metrics tbody tr")].slice(-2).every(row => !row.cells[5].textContent.startsWith("0 /"))'), 'Web Audio のピーク超過を検出');
    assert.deepEqual(exceptions, []);
    console.log(`${name} (${version.Browser}) · 4モード、停止／再開、波形比較、記録、WAV・入力エラー、ノート編集、タッチ・モバイル幅、ピーク超過 OK`);
    console.log(`${name} 最大誤差 · 計算 ${metrics[2][2]} / Web Audio ${metrics[4][2]}`);
  } finally {
    if (browser.pid && browser.exitCode === null) {
      const closed = once(browser, 'exit');
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ id: 0, method: 'Browser.close' }));
        await Promise.race([closed, delay(1800)]);
      }
      if (browser.exitCode === null && browser.signalCode === null) {
        browser.kill();
        await Promise.race([closed, delay(1500)]);
      }
    }
    socket?.close();
    const exactProfile = await realpath(profile);
    if (dirname(exactProfile) === tempRoot && basename(exactProfile).startsWith('rhythm-lab-cdp-')) {
      await rm(exactProfile, { recursive: true, maxRetries: 8, retryDelay: 200 });
    }
  }
}

const server = labServer().listen(0, '127.0.0.1');
await once(server, 'listening');
try {
  const requestedBrowser = process.env.LAB_TEST_BROWSER || (fullOnly ? process.env.LAB_FULL_BROWSER : null);
  const browsers = (await browserPaths()).filter(([name]) => !requestedBrowser || name === requestedBrowser);
  assert.ok(browsers.length, 'Chrome／Edge のパスを LAB_CHROME または LAB_EDGE に指定してください。');
  const run = ([name, path]) => runBrowser(name, path, `http://127.0.0.1:${server.address().port}/`);
  if (fullOnly) {
    const results = await Promise.allSettled(browsers.map(browser => run(browser).catch(error => {
      console.error(`${browser[0]} full song`, error.message);
      throw error;
    })));
    for (const result of results) if (result.status === 'rejected') throw result.reason;
  } else for (const browser of browsers) await run(browser);
} finally {
  server.close();
}
