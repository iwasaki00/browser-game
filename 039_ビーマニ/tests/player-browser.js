import { DEFAULT_KEYS } from '../player/keys.js';
import assert from 'node:assert/strict';
import { mkdir, readdir, realpath, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export async function runPlayerScenario({ send, evaluate, wait, click, value, url, playerPackage, browser }) {
  const root = await realpath(playerPackage);
  const files = (await readdir(root, { recursive: true, withFileTypes: true }))
    .filter(item => item.isFile() && (item.name === 'chart.json' || /\.wav$/i.test(item.name)))
    .map(item => join(item.parentPath, item.name));
  assert.ok(files.length > 3 && files.some(file => file.endsWith('chart.json')));
  await send('Page.navigate', { url });
  await send('Page.bringToFront');
  await send('Emulation.setDeviceMetricsOverride', { width: 1160, height: 760, deviceScaleFactor: 1, mobile: false });
  await wait('document.querySelectorAll(".pad").length === 6', 'プレイ画面の初期化');
  await evaluate(`{
    const NativeAudio = window.AudioContext;
    window.AudioContext = class extends NativeAudio { constructor(...args) { super(...args); window.qaAudio = this; } };
    document.addEventListener('change', event => { if (event.target.type === 'file') window.qaFiles = [...event.target.files]; }, true);
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = object => { if (object.type === 'application/json') window.qaLog = object.text().then(JSON.parse); return create(object); };
    const anchorClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download && this.href.startsWith('blob:')) window.qaDownload = this.download;
      else anchorClick.call(this);
    };
  }`);
  const nativeFiles = async (selector, files) => {
    const { root } = await send('DOM.getDocument');
    const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector });
    await send('DOM.setFileInputFiles', { nodeId, files });
  };
  const state = name => `document.querySelector('#status').dataset.state === '${name}'`;
  const frame = () => evaluate('Number(document.querySelector("#position").dataset.frame)');
  let foregroundResumes = 0;
  async function showPage() {
    if (!await evaluate('document.hidden')) return;
    await send('Page.bringToFront');
    await wait('!document.hidden', 'タブを表示');
  }
  async function play() {
    await showPage();
    await click('#play');
  }
  async function recoverPage() {
    await showPage();
    if (await evaluate(state('interrupted'))) {
      await play();
      foregroundResumes++;
    }
  }
  const untilFrame = async f => {
    try {
      const deadline = Date.now() + 8500;
      while (Date.now() < deadline) {
        const before = await evaluate(`({ at: Number(document.querySelector('#position').dataset.frame),
          hidden: document.hidden, interrupted: ${state('interrupted')} })`);
        if (before.hidden || before.interrupted) await recoverPage();
        else if (before.at >= f) return;
        await delay(35);
      }
      throw new Error(`待機タイムアウト · 再生フレーム ${f}`);
    } catch (error) {
      const snapshot = await evaluate(`({
        state: document.querySelector('#status').dataset.state,
        frame: Number(document.querySelector('#position').dataset.frame),
        visibility: document.visibilityState,
        audio: window.qaAudio?.state,
        time: window.qaAudio?.currentTime,
      })`);
      throw new Error(`${browser}: ${error.message} · ${JSON.stringify(snapshot)}`, { cause: error });
    }
  };
  await nativeFiles('#folder', [root]);
  await wait(state('ready'), 'WinForms v2曲フォルダ');
  assert.match(await evaluate('document.querySelector("#feedback").textContent'), /曲データ v2/);
  const measured = await evaluate(`(async () => {
    const { importSong } = await import('./song.js');
    const { measureOffline } = await import('./audio.js');
    const song = await importSong(window.qaFiles);
    const testNotes = [...new Map([...song.notes.slice(0, 3), song.notes.find(note => note.lane === 5)]
      .filter(Boolean).map(note => [note.judge + ':' + note.lane, { frame: note.judge, lane: note.lane, id: note.id }])).values()].sort((a, b) => a.frame - b.frame);
    const replayNotes = testNotes.filter(note => note.frame < song.rate * 4);
    const validation = song.title === 'REAL SONG VALIDATION 自作デモ';
    const skipped = validation ? song.notes.find(note => note.judge > replayNotes.at(-1).frame && note.judge < song.rate * 4) : null;
    return { frames: [song.notes[0].judge, song.notes[0].playback], duration: song.duration, rate: song.rate,
      replayNotes: replayNotes.length ? replayNotes : testNotes.slice(0, 1), validation, skipped: skipped && { id: skipped.id, frame: skipped.judge },
      same: await measureOffline(song), resampled: await measureOffline(song, 44100) };
  })()`);
  assert.ok(measured.same.maximum <= 0.0001 && measured.same.clipped === 0, JSON.stringify(measured));
  assert.ok(measured.resampled.rms <= 0.003, JSON.stringify(measured));
  await click('#verify');
  await wait(state('measured'), '画面からオート再構成測定');
  await value('#mode', 'background');
  await play();
  await untilFrame(2400);
  assert.equal(await evaluate('document.querySelector("#score").textContent'), '0');
  await click('#stop');
  await value('#mode', 'auto');
  await play();
  await untilFrame(measured.frames[0] + 1000);
  assert.ok(Number(await evaluate('document.querySelector("#score").textContent')) > 0);
  await click('#pause');
  await wait(state('paused'), 'ポーズ');
  await click('#save-log');
  const paused = await evaluate("window.qaLog.then(log => log.transitions.findLast(item => item.state === 'paused').frame)");
  await showPage();
  await wait(`Number(document.querySelector('#position').dataset.frame) === ${paused}`, '停止フレームを描画');
  await delay(100);
  assert.equal(await frame(), paused);
  await play();
  await untilFrame(paused + 1000);
  await evaluate('window.qaAudio.suspend()');
  await wait(state('interrupted'), 'AudioContext中断');
  const interrupted = await frame();
  await play();
  await untilFrame(interrupted + 1000);
  await evaluate('window.qaAudio.close()');
  await wait(state('interrupted'), 'AudioContext終了');
  const closedAt = await frame();
  await play();
  await untilFrame(closedAt + 1000);
  await evaluate('window.dispatchEvent(new PageTransitionEvent("pagehide"))');
  await wait(state('interrupted'), 'ページ離脱による一時停止');
  await click('#retry');
  await wait(state('playing'), 'リトライ');
  await wait('Number(document.querySelector("#position").dataset.frame) < 25000', 'リトライ後の描画位置');
  await click('#stop');
  await wait(state('ready'), '停止');
  const reportFolder = process.env.LAB_PLAYER_ARTIFACTS;
  const artifactName = browser.split(' ')[0].toLowerCase();
  const screenshot = async tag => {
    if (!reportFolder) return;
    const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await mkdir(reportFolder, { recursive: true });
    await writeFile(join(reportFolder, `${artifactName}-${tag}.png`), Buffer.from(data, 'base64'));
  };
  if (process.env.LAB_CHECK_FREE === '1') {
    await value('#mode','manual');
    const freeOn = 'document.querySelector("#free-keys").getAttribute("aria-pressed") === "true"';
    assert.equal(await evaluate(freeOn), true);
    await click('#free-keys');
    assert.equal(await evaluate(freeOn), false);
    assert.equal(await evaluate('localStorage.getItem("ral.freeKeys")'), 'off');
    await screenshot('free-off');
    await click('#free-keys');
    assert.equal(await evaluate('localStorage.getItem("ral.freeKeys")'), 'on');
    await screenshot('free-settings');
    const pressKey5 = async () => {
      for (const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent',{type,code:'KeyG',key:'g'});
    };
    await play();
    // Trigger the scored key inside the test tab. Polling over CDP can overshoot the judgement window.
    await evaluate(`new Promise((resolve,reject)=>{
      const deadline=performance.now()+7000;
      const tick=()=>{
        if (performance.now()>deadline) return reject(new Error('KEY5 playback clock stalled'));
        if (+document.querySelector('#position').dataset.frame<76425) return requestAnimationFrame(tick);
        for (const type of ['keydown','keyup']) document.dispatchEvent(new KeyboardEvent(type,{code:'KeyG',key:'g',bubbles:true}));
        resolve();
      };
      tick();
    })`);
    await untilFrame(105840);
    await pressKey5();
    await delay(66);
    await pressKey5();
    assert.equal(await evaluate('document.querySelector("#free-flash").hidden'),false);
    assert.equal(await evaluate('document.querySelector("#free-keys").disabled'),true);
    assert.equal(await evaluate('document.querySelector("#max-combo").textContent'), '1');
    await screenshot('free');
    await click('#pause');
    await play();
    await untilFrame(231525);
    await pressKey5();
    await untilFrame(245000);
    await click('#pause');
    await click('#save-log');
    const take = await evaluate('window.qaLog');
    if(reportFolder) await writeFile(join(reportFolder,artifactName+'-free.json'),JSON.stringify(take,null,2));
    assert.equal(take.inputs[0]?.sounds[0]?.noteId,1, JSON.stringify(take.inputs[0]));
    assert.deepEqual(take.inputs.flatMap(i=>i.freeSounds??[]).map(s=>s.noteId),[3,3,9]);
    assert.ok([3,9].every(id=>take.misses.some(m=>m.noteId===id)));
    assert.equal(take.summary.maxCombo,1);
    assert.equal(take.inputs.filter(i=>i.grade).length,1);
    assert.ok(take.inputs.slice(1).every(i=>!i.sounds.length && !i.noteIds.length));
    await click('#stop');
    await click('#free-keys');
    console.log(browser+' · LazySong KEY5 #1, FREE #3 #3 #9 OK');
  }
  if (process.env.LAB_PLAYER_ZIP) {
    await nativeFiles('#zip', [resolve(process.env.LAB_PLAYER_ZIP)]);
    await wait(`${state('ready')} || ${state('error')}`, 'WinForms曲ZIP');
    assert.equal(await evaluate(state('ready')), true, await evaluate('document.querySelector("#status").textContent'));
    assert.match(await evaluate('document.querySelector("#feedback").textContent'), /曲データ v2/);
  }
  await click('#timing-open');
  await value('#profile', artifactName === 'edge' ? 'Windowsスピーカー' : 'Windowsヘッドホン');
  await value('#profile-memo', 'ブラウザ自動試験');
  await value('#display-offset', '35');
  const lateTest = measured.replayNotes.at(-1).frame + 0.25 * measured.rate < measured.duration;
  const inputMs = lateTest ? 180 : 12;
  await value('#input-offset', String(inputMs));
  await screenshot('timing');
  await evaluate('document.querySelector("#timing-dialog").close()');
  await value('#mode', 'manual');
  await play();
  for (const { frame: target, lane } of measured.replayNotes) {
    await untilFrame(Math.max(0, target + Math.round(measured.rate * (lateTest ? 0.155 : -0.025))));
    const code = DEFAULT_KEYS[lane];
    const key = code === 'Space' ? ' ' : code.slice(-1).toLowerCase();
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key });
  }
  const finishFrame = measured.skipped?.frame ?? measured.replayNotes.at(-1).frame;
  const missWait = measured.skipped ? 0.45 : lateTest ? 0.25 : 0.08;
  await untilFrame(Math.min(measured.duration, finishFrame + Math.round(measured.rate * missWait)));
  await click('#pause');
  await click('#save-log');
  const packageLog = await evaluate('window.qaLog');
  assert.equal(await evaluate('window.qaDownload'), 'rhythm-input-log.json');
  assert.equal(packageLog.version, 2);
  assert.match(packageLog.takeId, /^[0-9a-f]{32}$/);
  assert.ok(Number.isFinite(Date.parse(packageLog.startedAt)) && packageLog.summary.score > 0);
  assert.ok(packageLog.inputDevices.includes('keyboard'));
  assert.match(packageLog.package.id, /^crc32-[0-9a-f]{8}$/);
  assert.equal(packageLog.chartFormatVersion, 2);
  assert.ok(packageLog.inputStates.some(input => input.state === 'up'));
  const hand = packageLog.inputs.find(input => input.sounds.length > 0);
  assert.ok(hand);
  assert.ok(packageLog.inputs.filter(input => input.sounds.length).length >= Math.min(3, measured.replayNotes.length));
  if (lateTest) assert.ok(hand.rawDeltaMs > 130, 'log preserves a raw input outside the uncorrected window');
  assert.equal(hand.inputFrame - hand.correctedInputFrame, Math.round(packageLog.sourceSampleRate * inputMs / 1000));
  assert.equal(hand.lastDraw.displayFrame - hand.lastDraw.songFrame, Math.round(packageLog.sourceSampleRate * 0.035));
  assert.ok(hand.sounds[0].scheduledContextTime > 0);
  if (measured.validation) {
    const [first, second, scratch] = measured.replayNotes;
    assert.equal(first.frame, second.frame, 'WinForms chord time');
    assert.notEqual(first.lane, second.lane, 'WinForms chord lanes');
    assert.equal(scratch.lane, 5, 'WinForms scratch lane');
    assert.ok(measured.skipped && packageLog.misses.some(note => note.noteId === measured.skipped.id), 'WinForms chart MISS');
    const sounded = new Set(packageLog.inputs.flatMap(input => input.sounds.map(sound => sound.noteId)));
    assert.ok([first, second, scratch].every(note => sounded.has(note.id)), 'WinForms chart chord and scratch sounded');
    assert.ok(!sounded.has(measured.skipped.id), 'WinForms chart MISS did not sound');
  }
  if (reportFolder) {
    await writeFile(join(reportFolder, `${artifactName}-replay.json`), JSON.stringify(packageLog, null, 2) + '\n');
    await screenshot('player');
  }
  if (process.env.LAB_CHECK_SIX === '1') {
    const targets = await evaluate(`(async () => {
      const { importSong } = await import('./song.js');
      const song = await importSong(window.qaFiles);
      return Array.from({length:6}, (_, lane) => song.notes.find(n => n.lane === lane)?.judge);
    })()`);
    assert.ok(targets.every(Number.isFinite), 'all lanes have a playable note');
    await click('#stop');
    await click('#timing-open');
    await value('#input-offset', '0');
    await evaluate('document.querySelector("#timing-dialog").close()');
    await play();
    for (const [lane, at] of [...targets.entries()].sort((a,b) => a[1]-b[1])) {
      await untilFrame(at);
      const code = DEFAULT_KEYS[lane];
      const key = code === 'Space' ? ' ' : code.slice(-1).toLowerCase();
      await send('Input.dispatchKeyEvent', { type:'keyDown', code, key });
      await send('Input.dispatchKeyEvent', { type:'keyUp', code, key });
    }
    await screenshot('six-lanes');
    await click('#pause');
    await click('#save-log');
    const actual = await evaluate('window.qaLog');
    if (reportFolder) await writeFile(join(reportFolder, artifactName + '-six.json'), JSON.stringify(actual));
    assert.equal(new Set(actual.inputs.filter(i => i.sounds.length).map(i => i.lane)).size, 6);
    console.log(browser, '全6レーンの発音予約 OK');
  }
  await click('#diagnostics-open');
  await value('#device-report', 'Windows・自動試験・出力推定と復帰');
  await wait('document.querySelector("#diagnostics-data").textContent.includes("出力推定")', '診断モード');
  await screenshot('diagnostics');
  await click('#diagnostics-save');
  assert.equal(await evaluate('window.qaDownload'), 'rhythm-diagnostics.json');
  assert.equal((await evaluate('window.qaLog')).physicalLatencyMeasured, false);
  await evaluate('document.querySelector("#diagnostics").close()');
  await click('#stop');
  await click('#timing-open');
  await click('#timing-reset');
  await value('#profile', '標準');
  await evaluate('document.querySelector("#timing-dialog").close()');
  await nativeFiles('#files', files);
  await wait('document.querySelector("#feedback").textContent.includes("曲データ v1")', '旧chart.json・複数ファイル読込');
  await evaluate(`{
    const data = new DataTransfer();
    data.items.add(new File(['{broken'], 'song.json'));
    const picker = document.querySelector('#files');
    picker.files = data.files;
    picker.dispatchEvent(new Event('change', { bubbles: true }));
  }`);
  await wait(state('error'), '不正JSONの拒否');
  assert.match(await evaluate('document.querySelector("#status").textContent'), /JSON/);
  await click('#demo');
  await wait('document.querySelector("#song").textContent.includes("LAB DEMO")', '10秒の内蔵自作曲');
  await value('#mode', 'manual');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  let chord;
  for (let attempt = 0; attempt < 3; attempt++) {
    await play();
    await untilFrame(46800);
    await evaluate('document.querySelector("#play").focus()');
    for (const [code, key] of [['KeyA', 'a'], ['KeyD', 'd']]) await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key });
    for (const [code, key] of [['KeyA', 'a'], ['KeyD', 'd']]) await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key });
    await click('#save-log');
    chord = await evaluate('window.qaLog');
    const matched = chord.inputs.filter(input => input.kind === 'keyboard').flatMap(input => input.sounds.map(sound => sound.noteId));
    if (matched.includes(1) && matched.includes(2) && chord.summary.score >= 1000) break;
    await click('#stop');
  }
  assert.deepEqual(chord.inputs.filter(input => input.kind === 'keyboard').flatMap(input => input.sounds.map(sound => sound.noteId)), [1, 2], 'keyboard chord key sounds');
  assert.ok(chord.summary.score >= 1000, 'keyboard chord score');
  await click('#stop');

  await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.bringToFront');
  let priorResumes = foregroundResumes;
  await play();
  const points = await evaluate(`[...document.querySelectorAll('.pad')].map(pad => { const r = pad.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })`);
  assert.equal(await evaluate('document.documentElement.scrollWidth === innerWidth'), true);
  assert.ok(points.every(point => point.y < 390 && point.x < 844));
  const activeCount = 'document.querySelectorAll(".pad[data-active=true]").length';
  for (let attempt = 0; attempt < 3; attempt++) {
    await untilFrame(45600);
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points.slice(0, 5).map((point, i) => ({ ...point, id: 20 + i })) });
    await wait(`${activeCount} === 5 || document.hidden || ${state('interrupted')}`, '5指を個別追跡');
    if (await evaluate(`${activeCount} === 5 && Number(document.querySelector('#score').textContent) >= 1000`)) break;
    await send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    assert.ok(await evaluate(`document.hidden || ${state('interrupted')}`), '5指と同時押しを開始');
    await showPage();
    priorResumes = foregroundResumes;
    await click('#retry');
  }
  assert.equal(await evaluate(activeCount), 5);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await wait(`${activeCount} === 0`, '5指の解除');
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...points[4], id: 4 }] });
  await send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await untilFrame(81600);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...points[5], id: 3 }] });
  await untilFrame(93600);
  await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...points[5], x: points[5].x - 25, id: 3 }] });
  await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...points[5], x: points[5].x - 48, id: 3 }] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await screenshot('landscape');
  await untilFrame(213600);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...points[5], id: 5 }] });
  await untilFrame(224300);
  await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...points[5], x: points[5].x + 26, id: 5 }] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const finishDeadline = Date.now() + 15000;
  while (Date.now() < finishDeadline && !await evaluate(state('ended'))) {
    await recoverPage();
    await delay(100);
  }
  assert.equal(await evaluate(state('ended')), true, '最後まで演奏すると終了');
  assert.match(await evaluate('document.querySelector("#feedback").textContent'), /最高コンボ.*MISS/);
  await click('#save-log');
  const log = await evaluate('window.qaLog');
  if (reportFolder) await writeFile(join(reportFolder, `${artifactName}-touch.json`), JSON.stringify(log, null, 2) + '\n');
  assert.deepEqual(log.inputs.filter(input => input.kind === 'touch').flatMap(input => input.sounds.map(sound => sound.noteId)).sort(), [1, 2],
    `multi-touch chord · ${JSON.stringify(log.inputs.filter(input => input.kind === 'touch').map(input => [input.lane, input.judgedFrame, input.grade]))}`);
  const swipes = log.inputs.filter(input => input.kind === 'swipe');
  assert.equal(swipes.length, 2, 'one input per left/right scratch gesture');
  assert.deepEqual(swipes[0].sounds.map(sound => sound.noteId), [4], `scratch schedule at frame ${swipes[0].judgedFrame}`);
  assert.deepEqual(swipes[1].sounds.map(sound => sound.noteId), [10],
    `right scratch · ${JSON.stringify([swipes[1].judgedFrame, swipes[1].clockFrame, swipes[1].inputHandlerDelayMs, log.misses.find(note => note.noteId === 10)])}`);
  assert.ok(log.misses.some(note => note.noteId === 3), 'unplayed middle note recorded as MISS');
  assert.ok(!log.inputs.some(input => input.sounds.some(sound => sound.noteId === 3)), 'missed key sound was not scheduled');
  assert.ok(log.inputStates.some(input => input.lane === 'KEY5' && input.state === 'cancel'), 'touch cancellation recorded');
  assert.equal(log.transitions.filter(transition => transition.state === 'playing').length, 1 + foregroundResumes - priorResumes);
  const maxDraw = Math.max(...log.inputs.map(input => Math.abs(input.clockFrame - input.lastDraw.songFrame) * 1000 / log.sourceSampleRate));
  assert.ok(maxDraw < 110, `draw vs audio clock: ${maxDraw} ms`);
  await click('#stop');
  if (process.env.LAB_CHECK_FREE === '1') {
    await click('#free-keys');
    await click('#repeat');
    await play();
    await untilFrame(125000);
    const touch = async (index,id) => {
      await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...points[index],id}]});
      if(index===5) await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...points[index],x:points[index].x-32,id}]});
      await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    };
    await touch(5,32);
    await click('#save-log');
    const firstRound=await evaluate('window.qaLog');
    assert.equal(firstRound.inputs[0]?.freeSounds?.[0]?.noteId,4);
    await untilFrame(445000);
    await wait(`Number(document.querySelector('#position').dataset.frame)<30000 && ${state('playing')}`,'次の周回');
    await untilFrame(6000);
    await touch(0,33);
    await click('#save-log');
    const nextRound=await evaluate('window.qaLog');
    assert.notEqual(firstRound.takeId,nextRound.takeId);
    assert.equal(nextRound.inputs[0].freeSounds.length,0);
    assert.equal(nextRound.summary.score,0);
    await click('#stop');
    await click('#free-keys');
    assert.equal(await evaluate('localStorage.getItem("ral.freeKeys")'), 'off');
    await send('Page.reload');
    await wait('document.querySelectorAll(".pad").length === 6 && document.querySelector("#free-keys").getAttribute("aria-pressed") === "false"', '明示OFFの復元');
    assert.equal(await evaluate('document.querySelector("#free-help").textContent'), 'ノートの判定時のみ発音します');
    console.log(browser+' · swipe FREE #4, silent before first note on repeat, saved OFF after reload OK');
  }
  if (foregroundResumes) console.log(`${browser} · 非表示から再表示して再開 ${foregroundResumes} 回`);
  console.log(`${browser} · WinForms曲フォルダ、v1、3モード、停止／再開／リトライ、中断、同時押し、スワイプ、入力ログ OK`);
  console.log(`${browser} · 判定/発音フレーム ${measured.frames.join('/')} · offline ${JSON.stringify({ same: measured.same, resampled: measured.resampled })} · 入力時の直近描画との差 最大 ${maxDraw.toFixed(2)} ms`);
}
