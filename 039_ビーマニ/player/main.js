import { keyboardLayout, keys, paintBar } from './keyboard.js';
import { stageController } from './visuals.js';
import { showAddresses } from './access.js';
import { readFreeKeys, feedbackAlpha } from './feedback.js';
import { AudioTransport, estimateInput, measureOffline } from './audio.js';
import { demoSong, practiceComplete, practiceLessons, practiceSong, qualityDemo, qualityZip } from './demo.js';
import { drawWindow, Game, laneForKey, noteY, scratchDistance } from './game.js';
import { bindKeySettings, currentKeyText, keyLabel, loadBindings, textInput } from './keys.js';
import { importSong, LANES } from './song.js';
import { installTiming, judgmentFrame, shiftFrame } from './timing.js';
import { mountLibrary, fetchSong, importZip } from './library.js';

const $ = id => document.getElementById(id);
const canvas = $('highway');
const stage = stageController(document.querySelector('#stage canvas'), $('visual-cue'), $('speed'));
const paint = canvas.getContext('2d');
const pads = [];
let bindings = loadBindings({ getItem: key => localStorage.getItem(key) });
const pointerStarts = new Map();
const pressedKeys = new Map();
const lanePressStarted = Array(LANES.length).fill(null);
const laneFlashMs = 140;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const mode = () => $('mode').value;
const freeBox = $('free-keys');
let freePreference = readFreeKeys({ getItem: key => localStorage.getItem(key) });
const freeEnabled = () => mode() === 'manual' && freePreference;
const laneGrades = Array(6).fill(null);
function markGrade(lane, grade) {
  laneGrades[lane] = { grade, at: performance.now() };
  if (grade === 'BAD' || grade === 'MISS') stage.grade(song, transport.frame, grade);
}
let freeFlashTimer;
freeBox.addEventListener('click', () => {
  if (freeBox.disabled) return;
  freePreference = !freePreference;
  try { localStorage.setItem('ral.freeKeys', freePreference ? 'on' : 'off'); }
  catch { $('feedback').textContent = 'アドリブ設定はこの画面だけで使用します。'; }
  refresh();
});
const timing = installTiming(ensureContext, () => transport?.pause());
let song, context, transport, game;
let log, drawSample, lastFeedback;
let settledLoad = 0;
let loading = false;
let measuring = false;
let observedOutput = null, previousRaf, fps, lastDiagnostic = -Infinity;
let deviceScratch = null, deviceTouches = 0;
let rebuildContext = false, observedContextTime, lastClockAdvance;
let contextRateRequest = null;
let practiceReturn, practiceHits = new Set();
const deviceEvents = [];
const MISS_DELIVERY_GRACE_MS = 75;
const browserInfo = () => ({ userAgent: navigator.userAgent || null, platform: navigator.userAgentData?.platform || navigator.platform || null });

function deviceEvent(state, reason = null) {
  deviceEvents.push({ state, reason, at: new Date().toISOString(), performanceMs: performance.now(), frame: transport?.frame ?? null,
    contextState: context?.state ?? null, contextTime: context?.currentTime ?? null });
  if (deviceEvents.length > 150) deviceEvents.shift();
}

function summary() {
  return { score: game.score, maxCombo: game.maxCombo, counts: { ...game.counts } };
}

function status(message, state) {
  $('status').textContent = message;
  $('status').dataset.state = state;
}

function showTrack() {
  $('badge').textContent = 'TRACK READY';
  $('meta').textContent = ['BPM '+song.bpm,(song.duration/song.rate).toFixed(2)+' 秒',song.notes.length+' ノート',
    song.difficulty].filter(Boolean).join('　');
  const lanes = document.createElement('span');
  lanes.className = 'lane-summary';
  lanes.textContent = '　SCRATCH ' + song.notes.filter(n => n.lane === 5).length + ' 件';
  $('meta').append(lanes);
}

function showResult() {
  const played = Object.values(game.counts).reduce((a,b)=>a+b,0) - game.counts.MISS;
  $('result-title').textContent = $('mode').selectedOptions[0].textContent + '　演奏 ' + played + ' / ' + song.notes.length + ' ノート';
  $('grades').replaceChildren(...Object.entries(game.counts).map(([grade,n])=>{
    const row = document.createElement('div');
    const value = document.createElement('strong');
    value.textContent = n;
    row.append(grade,value);
    return row;
  }));
  $('breakdown').textContent = 'MISS位置（秒）\n' +
    (log.misses.map(m => (m.judgeSample/song.rate).toFixed(3)).join(' / ') || 'なし') +
    '\n\n入力ログ\n' + log.inputs.map(i=>[i.lane,i.grade ?? (i.freeSounds?.length?'FREE':'—'),i.deltaMs==null?'':i.deltaMs.toFixed(1)+' ms'].join(' ')).join('\n');
}

const layoutSelect = $('keyboard-layout');
const preview = $('keyboard-preview');
const layoutKey = 'ral.keyboardLayout';
let layoutMode = 'piano';
try {
  if (localStorage.getItem(layoutKey) === 'equal') layoutMode = 'equal';
} catch { /* Storage is optional. */ }
layoutSelect.value = layoutMode;
for (const [index,key] of keys.entries()) {
  const cell = document.createElement('span');
  cell.dataset.key = key.kind;
  cell.textContent = index === 5 ? 'SCR' : String(index+1);
  preview.append(cell);
}

function columns(lanes) {
  return lanes.map(lane => lane.cssSize + 'fr').join(' ');
}

function previewLayout() {
  preview.dataset.layout = layoutMode;
  const width = canvas.clientWidth || document.querySelector('.shell').clientWidth;
  preview.style.gridTemplateColumns = columns(keyboardLayout(width, width, layoutMode));
}
previewLayout();
window.addEventListener('resize', previewLayout);
layoutSelect.onchange = () => {
  if (layoutSelect.disabled) {
    layoutSelect.value = layoutMode;
    return;
  }
  layoutMode = layoutSelect.value;
  previewLayout();
  try {
    localStorage.setItem(layoutKey, layoutMode);
    $('layout-warning').hidden = true;
  } catch {
    $('layout-warning').hidden = false;
  }
};

function switchScreen(state) {
  layoutSelect.disabled = !['ready','paused','interrupted'].includes(state);
  const page = state === 'ended' ? 'results' : state === 'ready' ? 'home' : 'game';
  if (document.body.dataset.page !== page) window.scrollTo(0,0);
  document.body.dataset.page = page;
  document.body.dataset.state = state;
  $('stop').textContent = '曲選択へ戻る';
  $('retry').textContent = page === 'results' ? 'もう一度プレイ' : 'リトライ';
  $('play').textContent = page === 'home' ? 'プレイ開始　▶' : '再開';
  $('badge').textContent = loading ? 'LOADING…' : song ? $('mode').selectedOptions[0].textContent + ($('repeat').checked?' ・ ループ':'') : 'NO TRACK';
  if (page==='results' && log && !$('repeat').checked) showResult();
  if (page==='game' && $('prefs').open) $('prefs').close();
}

for(const button of document.querySelectorAll('[data-open]')) button.onclick = () => {
  const id = button.dataset.open;
  $(id).showModal();
  if(id==='phone') showAddresses($('connection'),$('addresses'));
};
$('more').onclick = () => { $('setup').open=true; $('prefs').showModal(); };
$('repeat').onchange = refresh;

function refresh() {
  const state = transport?.state ?? 'ready';
  const available = Boolean(song) && !loading && !measuring;
  $('play').disabled = !available || ['starting', 'playing'].includes(state);
  switchScreen(state);
  $('pause').disabled = !available || !['playing', 'starting'].includes(state);
  $('stop').disabled = !available || state === 'ready';
  $('retry').disabled = !available;
  $('mode').disabled = !available || song?.practiceStage != null || ['playing', 'starting', 'paused', 'interrupted'].includes(state);
  $('verify').disabled = !available || !song.autoReference || ['playing', 'starting'].includes(state);
  $('save-log').disabled = !log;
  $('seek').hidden = $('seek-control').hidden = song?.version !== 3;
  $('seek').disabled = !available || state === 'starting';
  const active = state === 'playing' && mode() === 'manual';
  $('repeat').disabled = song?.practiceStage != null;
  freeBox.disabled = mode() !== 'manual' || ['playing', 'starting', 'paused', 'interrupted'].includes(state);
  freeBox.setAttribute('aria-pressed', String(freeEnabled()));
  $('free-state').textContent = mode() !== 'manual' ? '対象外' : freePreference ? 'ON' : 'OFF';
  $('free-help').textContent = mode() !== 'manual' ? '手動演奏で使えます' :
    freePreference ? 'ノート以外でもキー音を鳴らせます' : 'ノートの判定時のみ発音します';
  if (state !== 'playing') laneGrades.fill(null);
  if (!active) {
    clearInputs();
    $('free-flash').hidden = true;
  }
  $('timing-open').disabled = ['playing', 'starting'].includes(state);
  for (const pad of pads) pad.disabled = !active;
}

function stateChanged(state, reason) {
  if (state === 'ready') refreshPosition(0);
  if (state === 'playing' && song.practiceStage == null) document.querySelector('.panel').scrollTop = 0;
  const labels = {
    ready: '開始ボタンで演奏できます。', starting: '音声を準備しています。', playing: '再生中', paused: '一時停止しました。',
    interrupted: '画面切り替えまたは音声中断で停止しました。再開を押してください。', ended: '曲が終了しました。',
  };
  status(reason === 'background-buffer-underrun' || reason === 'background-read-error'
    ? '次の背景音を準備できなかったため一時停止しました。再開してください。' : labels[state], state);
  deviceEvent(state, reason);
  if (log) log.transitions.push({ state, frame: transport?.frame ?? 0, performanceMs: performance.now(),
    contextTime: context?.currentTime ?? null, contextSampleRate: context?.sampleRate ?? null,
    anchorContextTime: state === 'playing' ? transport?.anchor ?? null : null, reason });
  refresh();
  if (state === 'ended' && song?.practiceStage != null) refreshPractice(true);
}

function install(next) {
  stage.shuffle();
  const previous = transport;
  transport = null;
  previous?.dispose();
  song = next;
  showTrack();
  if (innerHeight < 600 || innerWidth < 600) requestAnimationFrame(()=>$('play').scrollIntoView({block:'center'}));
  $('prefs').close();
  if (next.practiceStage == null) practiceReturn = null;
  practiceHits = new Set();
  if (next.practiceStage != null) $('mode').value = 'manual';
  refreshPractice();
  game = new Game(song);
  refreshNumbers();
  log = null;
  refreshPosition(0);
  drawSample = lastFeedback = observedOutput = null;
  $('song').textContent = song.title;
  library.markSelected(song.release);
  $('seek-seconds').max = Math.max(0, Math.floor((song.duration - 1) * 10 / song.rate) / 10);
  $('seek-seconds').value = 0;
  $('feedback').textContent = `${(song.duration / song.rate).toFixed(2)} 秒 · 曲データ v${song.version}`
    + (song.omittedNotes ? ` · 旧形式で省略されたノート ${song.omittedNotes} 件` : '');
  $('timing').textContent = '';
  $('judgment').textContent = '';
  status('開始ボタンで演奏できます。', 'ready');
  refresh();
}

let publicRequest;
const library = mountLibrary(entry => {
  const controller = new AbortController();
  load(progress => song?.release === entry ? song
    : fetchSong(entry, controller.signal, library.progress, progress), entry, controller);
});

async function load(loader, entry, controller) {
  publicRequest?.abort();
  publicRequest = controller;
  if (entry) library.begin(entry, controller);
  else library.finish('');
  const token = ++settledLoad;
  transport?.pause();
  loading = true;
  status('曲データを検証しています。', 'loading');
  refresh();
  try {
    const next = await loader((done, count) => {
      if (token === settledLoad) {
        if (entry) library.check(done, count);
        status(`WAVを確認しています。${done + 1} / ${count}`, 'loading');
      }
    });
    if (token === settledLoad) {
      controller?.signal.throwIfAborted();
      install(next);
      if (entry) library.finish('読込完了　' + entry.title + '　v' + entry.version);
    }
  } catch (error) {
    if (token === settledLoad) {
      const cancelled = controller?.signal.aborted;
      const reason = cancelled ? '曲の読み込みをキャンセルしました。' : error.message;
      if (entry) library.finish(reason);
      status(reason + (entry ? '' : ' ファイルを確認して選び直してください。') + (song?' 現在の曲は変更していません。':''), cancelled ? 'ready' : 'error');
    }
  } finally {
    if (token === settledLoad) { publicRequest = null; loading = false; refresh(); }
  }
}

function newRun(startFrame = 0) {
  stage.reset();
  laneGrades.fill(null);
  practiceHits.clear();
  refreshPractice();
  game = new Game(song, startFrame);
  drawSample = lastFeedback = observedOutput = null;
  $('judgment').textContent = '';
  $('feedback').textContent = keyboardHelp();
  $('timing').textContent = '';
  log = {
    format: 'rhythm-audio-lab-input', version: 2, title: song.title, mode: mode(), chartFormatVersion: song.version,
    package: song.identity ?? null,
    takeId: Array.from(crypto.getRandomValues(new Uint32Array(4)), item => item.toString(16).padStart(8, '0')).join(''),
    startedAt: new Date().toISOString(),
    browser: browserInfo(), inputDevices: [],
    clock: {
      performanceTimeOriginMs: Number.isFinite(performance.timeOrigin) ? performance.timeOrigin : null,
      position: 'offsetFrame + floor((AudioContext.currentTime - anchorContextTime) * sourceSampleRate)',
      event: 'performance.now() - event.timeStamp, when in [0,5000] ms; otherwise null',
      input: 'clockFrame - round(event delivery delta * sourceSampleRate / 1000); null for incompatible timestamps',
      judgment: 'inputFrame (or handler clockFrame for live judgement) - round(inputMs * sourceSampleRate / 1000), clamped to zero',
      missDeliveryGraceMs: MISS_DELIVERY_GRACE_MS,
      sound: 'scheduledFrame on source sample grid; scheduledContextTime is an AudioContext reservation',
    },
    freeKeys: freeEnabled(), initialTiming: timing(), inputStates: [],
    sourceSampleRate: song.rate, contextSampleRate: context.sampleRate, durationSamples: song.duration, chartOffsetSamples: song.shift,
    chartNotes: song.notes.map(note => ({ id: note.id, lane: LANES[note.lane], judgeSample: note.judge, playbackSample: note.playback,
      keySoundId: note.key.id, sliceStartSample: note.start, sliceLengthSamples: note.length, gain: note.gain })),
    transitions: [], inputs: [], misses: [], startFrame,
  };
}

async function start(retry = false) {
  if (document.hidden || !song || loading || measuring || transport?.state === 'starting' && !retry) return;
  try {
    ensureContext();
    if (!transport) transport = new AudioTransport(context, song, stateChanged);
    if (retry || ['ended', 'ready'].includes(transport.state)) {
      log = null;
      transport.reset();
      newRun();
    }
    transport.setVolume(Number($('volume').value));
    log.freeKeys = freeEnabled();
    await transport.play(mode(), log.freeKeys);
  } catch (error) {
    if (context?.state !== 'running') rebuildContext = true;
    deviceEvent('error', error.message);
    status(error.message, 'error');
    refresh();
  }
}

function ensureContext() {
  // Create/resume the context directly in the user's activation handler for WebKit.
  const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!Context) throw new Error('このブラウザでは Web Audio API を利用できません。');
  const requestedRate = song?.version === 3 ? song.rate : null;
  if (!context || context.state === 'closed' || rebuildContext || requestedRate !== contextRateRequest) {
    const previous = context;
    let replacement;
    try { replacement = requestedRate === null ? new Context() : new Context({ sampleRate: requestedRate }); }
    catch (error) { if (requestedRate === null) throw error; replacement = new Context(); }
    transport?.replaceContext(replacement);
    context = replacement;
    contextRateRequest = requestedRate;
    rebuildContext = false;
    if (previous && previous.state !== 'closed') previous.close().catch(() => {});
  }
  return context;
}

function stop() {
  if (log && transport) log.transitions.push({ state: 'stopped', frame: transport.frame, performanceMs: performance.now() });
  transport?.reset();
  if (song) { if (log) log.summary = summary(); game = new Game(song); }
  refreshNumbers();
  refresh();
  $('judgment').textContent = '';
}

function outputMetrics() {
  const finite = value => Number.isFinite(value) ? value * 1000 : null;
  const timestamp = context.getOutputTimestamp?.();
  return {
    baseLatencyMs: finite(context.baseLatency), outputLatencyMs: finite(context.outputLatency),
    outputContextTime: Number.isFinite(timestamp?.contextTime) ? timestamp.contextTime : null,
    outputPerformanceTimeMs: Number.isFinite(timestamp?.performanceTime) ? timestamp.performanceTime : null,
  };
}

function hit(lane, timestamp, kind) {
  if (!transport?.started || mode() !== 'manual') return;
  const now = performance.now();
  const clockFrame = transport.frame;
  if (clockFrame >= song.duration) return;
  const raw = estimateInput(now, timestamp, clockFrame, song.rate);
  const correction = timing();
  const correctedFrame = judgmentFrame(raw.frame, correction.inputMs, song.rate);
  const { result, free } = game.press(lane, correctedFrame, clockFrame, log.freeKeys);
  const sounds = result ? transport.hit(result.notes) : [];
  const freeSounds = free.length ? transport.hit(free, true) : [];
  if (result) markGrade(lane, result.grade);
  if (freeSounds.length) {
    markGrade(lane, 'FREE');
    $('feedback').textContent = LANES[lane] + ' · FREE（採点対象外）';
    const tag = $('free-flash');
    tag.textContent = '♪ FREE  ·  ' + LANES[lane];
    tag.hidden = false;
    clearTimeout(freeFlashTimer);
    freeFlashTimer = setTimeout(() => { tag.hidden = true; }, 420);
  }
  if (song.practiceStage != null && result && result.grade !== 'BAD') {
    for (const sound of sounds) practiceHits.add(sound.noteId);
    refreshPractice();
  }
  observedOutput = outputMetrics();
  if (!result && log.inputs.length >= 5000) {
    log.omittedUnmatchedInputs = (log.omittedUnmatchedInputs ?? 0) + 1;
    return;
  }
  log.inputs.push({ lane: LANES[lane], kind, eventTimestampMs: Number.isFinite(timestamp) ? timestamp : null, handlerTimeMs: now,
    inputHandlerDelayMs: raw.handlerDelayMs, clockFrame, contextTime: context.currentTime,
    inputFrame: raw.handlerDelayMs === null ? null : raw.frame,
    correctedInputFrame: raw.handlerDelayMs === null ? null : correctedFrame,
    ...(log.freeKeys && !result ? { freeSounds } : {}),
    judgedFrame: correctedFrame, grade: result?.grade ?? null,
    judgeSample: result?.notes[0]?.judge ?? null, rawDeltaMs: raw.handlerDelayMs !== null && result ? (raw.frame - result.notes[0].judge) * 1000 / song.rate : null,
    deltaMs: result?.deltaMs ?? null, correction, noteIds: result?.notes.map(note => note.id) ?? [], sounds, lastDraw: drawSample, output: observedOutput });
  refreshNumbers();
  if (result) {
    $('feedback').textContent = `${LANES[lane]} · ${result.grade} ${result.deltaMs >= 0 ? '+' : ''}${result.deltaMs.toFixed(1)} ms`;
    const print = value => value === null || value === undefined ? '—' : `${value.toFixed(1)} ms`;
    $('timing').textContent = `判定差 補正前 ${print(log.inputs.at(-1).rawDeltaMs)} → 補正後 ${print(result.deltaMs)}`;
  }
}

function refreshNumbers() {
  $('score').textContent = String(game?.score ?? 0);
  $('max-combo').textContent = String(game?.maxCombo ?? 0);
  $('combo').textContent = String(game?.combo ?? 0);
  $('gauge').value = game?.gauge ?? 50;
  $('gauge-label').textContent = `${Math.round(game?.gauge ?? 50)}%`;
  if (game?.last && game.last !== lastFeedback) {
    lastFeedback = game.last;
    $('judgment').textContent = game.last.grade;
  }
}

function refreshPosition(frame) {
  $('position').dataset.frame = String(frame);
  $('position').textContent = song ? `${(frame / song.rate).toFixed(2)} / ${(song.duration / song.rate).toFixed(2)} 秒` : '0.00 / 0.00 秒';
}

function inputState(lane, kind, id, state, event = null) {
  if (log?.mode !== 'manual') return;
  const device = event?.pointerType || (kind === 'keyboard' ? 'keyboard' : null);
  if (device && !log.inputDevices.includes(device)) log.inputDevices.push(device);
  if (log.inputStates.length >= 10000) {
    log.omittedInputStates = (log.omittedInputStates ?? 0) + 1;
    return;
  }
  log.inputStates.push({ lane: LANES[lane], kind, id, state,
    eventTimestampMs: Number.isFinite(event?.timeStamp) ? event.timeStamp : null, handlerTimeMs: performance.now(),
    contextTime: context?.currentTime ?? null, clockFrame: transport?.frame ?? null });
}

function clearInputs() {
  stage.brake();
  for (const [id, pointer] of pointerStarts) inputState(pointer.index, pointer.kind, id, 'cancel');
  for (const [code, lane] of pressedKeys) inputState(lane, 'keyboard', code, 'cancel');
  pointerStarts.clear();
  pressedKeys.clear();
  pads.forEach((_, lane) => refreshLaneInput(lane));
}

function refreshLaneInput(lane) {
  const active = pressedKeys.get(bindings[lane]) === lane
    || [...pointerStarts.values()].some(pointer => pointer.index === lane && pointer.triggered);
  if (active === (lanePressStarted[lane] !== null) && pads[lane].dataset.active !== undefined) return;
  lanePressStarted[lane] = active ? performance.now() : null;
  pads[lane].dataset.active = String(active);
}

let geometry, geometryWidth, geometryPixels, geometryMode;
function draw(frame, rafMs) {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const cssWidth = Math.max(1, canvas.clientWidth);
  const width = Math.max(1, Math.round(cssWidth * ratio));
  const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  stage.render(song, frame, platter, rafMs, [...pointerStarts.values()].some(p=>p.index===5));
  if (geometryWidth !== cssWidth || geometryPixels !== width || geometryMode !== layoutMode) {
    geometryMode = layoutMode;
    geometryWidth = cssWidth;
    geometryPixels = width;
    geometry = keyboardLayout(cssWidth, width, layoutMode);
    $('pads').dataset.layout = layoutMode;
    $('pads').style.gridTemplateColumns = columns(geometry);
  }
  const line = Math.round(height * 0.88);
  for (let lane = 0; lane < 6; lane++) {
    const {left, width: span, key} = geometry[lane];
    paint.fillStyle = key.track;
    paint.fillRect(left, 0, Math.ceil(span), height);
    const started = lanePressStarted[lane];
    if (started !== null) {
      const flash = reduceMotion.matches ? 0 : Math.max(0, 1 - Math.max(0, rafMs - started) / laneFlashMs);
      const color = key.light;
      paint.fillStyle = `rgba(${color}, ${0.14 + flash * 0.15})`;
      paint.fillRect(left, 0, Math.ceil(span), height);
      paint.fillStyle = `rgba(${color}, ${0.19 + flash * 0.12})`;
      paint.fillRect(left, line, Math.ceil(span), height - line);
    }
    paint.fillStyle = key.kind === 'scratch' ? '#c27749' : '#31465e';
    paint.fillRect(Math.floor(left), 0, ratio, height);
  }
  paint.save();
  paint.shadowColor = paint.fillStyle = '#56f6ff';
  paint.shadowBlur = 8 * ratio;
  paint.fillRect(0, line, width, 2 * ratio);
  paint.restore();
  for (const {center, noteWidth, key} of geometry) {
    paint.fillStyle = key.edge;
    paint.fillRect(center - noteWidth/2, line - ratio, noteWidth, 2*ratio);
  }
  if (!song || mode() === 'background') return;
  const displayFrame = shiftFrame(frame, timing().displayMs, song.rate);
  const speed = Number($('speed').value);
  const [start, end] = drawWindow(song.notes, displayFrame, song.rate / speed);
  for (let i = start; i < end; i++) {
    const note = song.notes[i];
    if (game.used.has(note.id)) continue;
    const y = noteY(note.judge, displayFrame, song.rate, line, 1.7 / speed);
    if (y < -14 || y > line) continue;
    paintBar(paint, geometry[note.lane], y, ratio);
  }
  // The strip below the judgment line is outside the incoming notes.
  for (let lane = 0; lane < 6; lane++) {
    const mark = laneGrades[lane];
    if (!mark) continue;
    const alpha = feedbackAlpha(performance.now() - mark.at);
    if (!alpha) { laneGrades[lane] = null; continue; }
    const h = Math.min(height - line - 3 * ratio, 26 * ratio);
    if (h < 5 * ratio) continue;
    const {center: cx, left, width: span} = geometry[lane];
    const y = line + 3 * ratio;
    paint.save();
    paint.globalAlpha = alpha * (mark.grade === 'FREE' ? .58 : mark.grade === 'GOOD' ? .8 : 1);
    paint.fillStyle = mark.grade === 'FREE' ? '#6846a6' : ['MISS', 'BAD'].includes(mark.grade) ? '#973541' : '#0c646d';
    paint.fillRect(left + 1, y, span - 2, h);
    paint.fillStyle = ['PERFECT','GREAT'].includes(mark.grade) ? '#87ffff' : 'white';
    paint.font = 'bold ' + Math.round(h * .63) + 'px system-ui';
    paint.textAlign = 'center';
    paint.textBaseline = 'middle';
    paint.fillText(mark.grade === 'FREE' ? '♪ FREE' : mark.grade, cx, y + h / 2, Math.max(1, span - 5 * ratio));
    paint.restore();
  }
}

function animate(rafMs) {
  if (!document.hidden && transport?.state === 'playing') {
    if (observedContextTime !== context.currentTime || lastClockAdvance == null) {
      observedContextTime = context.currentTime;
      lastClockAdvance = rafMs;
    } else if (rafMs - lastClockAdvance > 650) {
      rebuildContext = true;
      transport.pause('interrupted', 'audio-clock-stalled');
      status('音声クロックが止まりました。「再開」で音声を作り直します。', 'interrupted');
    }
  } else { observedContextTime = lastClockAdvance = null; }
  const frame = transport?.frame ?? 0;
  if (transport?.started) {
    const finished = frame >= song.duration;
    const modeAtFrame = mode();
    const checkFrame = modeAtFrame === 'manual' ? judgmentFrame(frame, timing().inputMs + MISS_DELIVERY_GRACE_MS, song.rate) : frame;
    const previous = game.cursor;
    const misses = game.advance(checkFrame, modeAtFrame, finished);
    if (modeAtFrame === 'auto') {
      for (let i = previous; i < game.cursor; i++) markGrade(song.notes[i].lane, 'PERFECT');
    } else for (const note of misses) markGrade(note.lane, 'MISS');
    log.misses.push(...misses.map(note => ({ noteId: note.id, judgeSample: note.judge, recordedFrame: frame })));
    refreshNumbers();
    if (finished) {
      transport.finish();
      if ($('repeat').checked && song.practiceStage == null && !document.hidden) {
        const from = game.startFrame;
        transport.seek(from);
        newRun(from);
        refreshNumbers();
        void start();
      } else $('feedback').textContent = `最高コンボ ${game.maxCombo} · MISS ${game.counts.MISS}`;
    }
  }
  if (document.body.dataset.page==='game') draw(transport?.frame ?? frame, rafMs);
  if (previousRaf != null && rafMs > previousRaf) {
    const rate = 1000 / (rafMs - previousRaf);
    fps = fps == null ? rate : fps * 0.9 + 0.1 * rate;
  }
  previousRaf = rafMs;
  drawSample = { songFrame: frame, displayFrame: song ? shiftFrame(frame, timing().displayMs, song.rate) : null,
    rafMs, callbackDelayMs: Math.max(0, performance.now() - rafMs) };
  if ($('diagnostics').open && rafMs - lastDiagnostic >= 200) {
    $('diagnostics-data').textContent = JSON.stringify(diagnostics(), null, 2); lastDiagnostic = rafMs;
  }
  refreshPosition(frame);
  requestAnimationFrame(animate);
}

const platter = document.createElement('span');
platter.className = 'platter';
LANES.forEach((lane, index) => {
  const pad = document.createElement('button');
  pad.type = 'button';
  pad.className = 'pad';
  pad.dataset.key = keys[index].kind;
  const hint = document.createElement('small');
  const cap = document.createElement('span');
  cap.className = index === 5 ? 'caption' : 'cap';
  cap.append(index === 5 ? 'SCR' : lane, hint);
  if (index === 5) pad.append(platter);
  pad.append(cap);
  pad.setAttribute('aria-label', index === 5 ? 'スクラッチ、スワイプ' : lane);
  pad.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !transport?.started || mode() !== 'manual' || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    try { if (!pad.hasPointerCapture?.(event.pointerId)) pad.setPointerCapture?.(event.pointerId); }
    catch { /* document listeners still process release if WebKit does not grant capture */ }
    const kind = index === 5 ? 'swipe' : event.pointerType || 'pointer';
    pointerStarts.set(event.pointerId, { index, kind, type: event.pointerType, x: event.clientX, y: event.clientY, triggered: index < 5 });
    if (event.pointerType === 'touch') deviceTouches++;
    inputState(index, kind, event.pointerId, 'down', event);
    if (index < 5) hit(index, event.timeStamp, event.pointerType || 'pointer');
    refreshLaneInput(index);
  });
  pad.addEventListener('contextmenu', event => event.preventDefault());
  $('pads').append(pad);
  pads.push(pad);
});

function keyboardHelp() {
  const labels = bindings.map(keyLabel);
  return `${labels.slice(0, 5).join(' / ')}、スクラッチは ${labels[5]} または専用パッドをスワイプ`;
}

function showKeys() {
  pads.forEach((pad, index) => {
    pad.querySelector('small').textContent = keyLabel(bindings[index]);
  });
  $('keymap').textContent = $('current-keys').textContent = currentKeyText(bindings, LANES);
}
showKeys();
bindKeySettings({
  dialog: $('keys-dialog'), open: $('keys-open'), rows: $('keys-rows'), message: $('keys-message'), current: $('keys-current'),
  reset: $('keys-reset'), save: $('keys-save'), lanes: LANES, applied: () => bindings, storage: () => localStorage,
  beforeOpen: () => { transport?.pause(); clearInputs(); },
  onChange: values => { bindings = values; showKeys(); refreshPractice(); $('feedback').textContent = keyboardHelp(); },
});

document.addEventListener('pointermove', event => {
  const start = pointerStarts.get(event.pointerId);
  if (start?.index === 5) stage.drag(start, event);
  if (!start || start.triggered || !scratchDistance(start, { x: event.clientX, y: event.clientY })) return;
  start.triggered = true;
  const dx = event.clientX - start.x, dy = event.clientY - start.y;
  deviceScratch = { direction: Math.abs(dy) > Math.abs(dx) ? 'vertical' : dx < 0 ? 'left' : 'right', performanceMs: performance.now() };
  hit(start.index, event.timeStamp, 'swipe');
  refreshLaneInput(start.index);
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) document.addEventListener(name, event => {
  const pointer = pointerStarts.get(event.pointerId);
  if (!pointer) return;
  inputState(pointer.index, pointer.kind, event.pointerId, name === 'pointerup' ? 'up' : 'cancel', event);
  if (pointer.index === 5 && name === 'pointercancel') stage.brake();
  pointerStarts.delete(event.pointerId);
  refreshLaneInput(pointer.index);
}, true);

document.addEventListener('keydown', event => {
  if (transport?.state !== 'playing' || mode() !== 'manual' || document.querySelector('dialog[open]') || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (textInput(event.target) || event.isComposing) return;
  if (event.code === 'Space') event.preventDefault();
  if (!transport.started) return;
  const lane = laneForKey(event.code, bindings);
  if (lane < 0) return;
  event.preventDefault();
  if (event.repeat || pressedKeys.has(event.code)) return;
  pressedKeys.set(event.code, lane);
  inputState(lane, 'keyboard', event.code, 'down', event);
  hit(lane, event.timeStamp, 'keyboard');
  refreshLaneInput(lane);
});
document.addEventListener('keyup', event => {
  const lane = pressedKeys.get(event.code);
  if (lane == null) return;
  inputState(lane, 'keyboard', event.code, 'up', event);
  pressedKeys.delete(event.code);
  refreshLaneInput(lane);
});
window.addEventListener('blur', clearInputs);
document.querySelector('.playfield').addEventListener('contextmenu', event => event.preventDefault());
document.addEventListener('visibilitychange', () => {
  deviceEvent(document.hidden ? 'hidden' : 'visible', 'visibilitychange');
  if (document.hidden) transport?.pause('interrupted', 'visibilitychange');
});
window.addEventListener('pagehide', () => { deviceEvent('hidden', 'pagehide'); transport?.pause('interrupted', 'pagehide'); });
window.addEventListener('pageshow', () => deviceEvent('shown', 'pageshow'));
$('demo').addEventListener('click', () => load(demoSong));
function refreshPractice(ended = false) {
  const stage = song?.practiceStage;
  $('practice-guide').hidden = stage == null;
  if (stage == null) return;
  const lesson = practiceLessons[stage];
  const passed = practiceComplete(song, practiceHits);
  $('practice-title').textContent = `${stage + 1} / 3　${lesson.title}`;
  const needed = [...new Set(song.notes.map(note => note.lane))];
  const instructions = needed.map(lane => `${LANES[lane]} は ${keyLabel(bindings[lane])}`);
  $('practice-keyboard').textContent = `Windowsキーボード　${instructions.join('、')}`;
  $('practice-touch').textContent = `iPhoneタッチ　${lesson.touch}`;
  const message = passed ? (stage === 2 ? '練習完了。曲フォルダを選んで演奏できます。' : 'できました。「次の練習」へ進めます。')
    : ended ? '判定ラインに合わせましょう。「リトライ」でこの段階をもう一度試せます。'
    : `この段階の各レーンで1音以上鳴らします。発音 ${practiceHits.size}件。`;
  if ($('practice-result').textContent !== message) $('practice-result').textContent = message;
  $('practice-next').disabled = !passed;
  $('practice-next').textContent = stage === 2 ? '練習完了' : '次の練習';
}

function leavePractice() {
  const prior = practiceReturn;
  practiceReturn = null;
  $('setup').open = true;
  if (prior) { $('mode').value = prior.mode; install(prior.song); }
  else load(demoSong);
}

$('practice-open').onclick = () => {
  if (song?.practiceStage == null && log?.inputs.length && !confirm('練習を開くと現在のテイクが終了します。必要なら先に入力ログを保存してください。開きますか？')) return;
  if (song?.practiceStage == null) practiceReturn = song ? { song, mode: mode() } : null;
  $('setup').open = false;
  load(() => practiceSong(0));
};
$('practice-next').onclick = () => {
  if (song.practiceStage === 2) leavePractice();
  else load(() => practiceSong(song.practiceStage + 1));
};
$('practice-exit').onclick = leavePractice;
$('quality-demo').onclick = () => load(qualityDemo);
$('quality-zip').onclick = () => download(qualityZip(), 'play-quality-demo.zip');
for (const id of ['folder', 'files']) $(id).addEventListener('change', event => {
  const files = Array.from(event.target.files);
  event.target.value = '';
  if (files.length) load(progress => importSong(files, progress));
});
$('zip').addEventListener('change', event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (file) load(progress => importZip(file, progress));
});
$('mode').addEventListener('change', () => { if (transport?.state === 'ended') stop(); refresh(); });
$('play').addEventListener('click', () => start());
$('pause').addEventListener('click', () => transport?.pause());
$('stop').addEventListener('click', stop);
$('retry').addEventListener('click', () => start(true));
$('seek').addEventListener('click', () => {
  if (song?.version !== 3 || !Number.isFinite($('seek-seconds').valueAsNumber)) return;
  try {
    ensureContext();
    transport ??= new AudioTransport(context, song, stateChanged);
    const frame = Math.max(0, Math.min(song.duration - 1, Math.round($('seek-seconds').valueAsNumber * song.rate)));
    log = null;
    transport.seek(frame);
    newRun(frame);
    log.transitions.push({ state: 'seek', frame, performanceMs: performance.now() });
    refreshNumbers();
    status('位置を移動しました。ここからの演奏は新しい記録になります。「再開」を押してください。', 'paused');
    refresh();
  } catch (error) { status(error.message, 'error'); }
});
$('volume').addEventListener('input', event => transport?.setVolume(Number(event.target.value)));
$('verify').addEventListener('click', async () => {
  const current = song;
  measuring = true;
  status('背景＋キー音をオフラインでレンダリングしています。', 'measuring');
  refresh();
  try {
    const result = await measureOffline(current);
    if (song === current) status(`オフライン ${result.rate} Hz · 最大 ${result.maximum.toExponential(3)} · RMS ${result.rms.toExponential(3)} · ±1超 ${result.clipped} 件`, 'measured');
  } catch (error) {
    if (song === current) status(error.message, 'error');
  } finally { measuring = false; refresh(); }
});
function diagnostics() {
  const frame = transport?.frame ?? null;
  const pcmBytes = song ? [...song.audio.values()].reduce((sum, channels) => sum + channels.reduce((bytes, channel) => bytes + channel.byteLength, 0), 0) : 0;
  return { format: 'rhythm-audio-lab-diagnostics', version: 2, contextState: context?.state ?? null, exportedAt: new Date().toISOString(),
    browser: browserInfo(), deviceReport: $('device-report').value.trim(), takeId: log?.takeId ?? null,
    touches: { total: deviceTouches, active: [...pointerStarts.values()].filter(pointer => pointer.type === 'touch').length },
    scratch: { active: [...pointerStarts.values()].some(pointer => pointer.index === 5), last: deviceScratch },
    autoSchedule: transport ? { reservations: transport.scheduled, late: transport.late, peakQueuedAndPlayingNodes: transport.peakNodes,
      chunkUnderruns: transport.chunkUnderruns, peakChunkAudioBufferBytes: transport.peakChunkBytes } : null,
    sampleRate: context?.sampleRate ?? null, contextTime: context?.currentTime ?? null, frame,
    drawDifferenceMs: frame != null && drawSample && song ? (frame - drawSample.songFrame) * 1000 / song.rate : null,
    correction: timing(), fps: fps ?? null,
    audioCount: song?.audio.size ?? 0, pcmBytes, estimatedPcmAndAudioBuffersBytes: transport ? 2 * pcmBytes : pcmBytes,
    browserOutputEstimate: context ? outputMetrics() : null, physicalLatencyMeasured: false,
    lastInput: log?.inputs.at(-1) ?? null, events: [...deviceEvents] };
}
$('diagnostics-open').onclick = () => $('diagnostics').showModal();
$('diagnostics-save').onclick = () => saveJson(diagnostics(), 'rhythm-diagnostics.json');
$('save-log').addEventListener('click', () => {
  if (log) {
    const stopped = log.transitions.findLast(item => item.state === 'stopped');
    saveJson({ ...log, summary: log.summary ?? summary(), capturedThroughFrame: stopped?.frame ?? transport?.frame ?? 0 }, 'rhythm-input-log.json');
  }
});

function saveJson(data, filename) {
  download(new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }), filename);
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

refresh();
requestAnimationFrame(animate);
