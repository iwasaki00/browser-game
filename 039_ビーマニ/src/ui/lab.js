import { VERSION } from '../version.js';
import { alignSource, buildMix, firstSignal, LANES, MAX_NOTES } from '../audio/processing.js';
import { createDemo } from '../audio/demo.js';
import { readAudio } from '../audio/files.js';
import { Transport } from '../audio/playback.js';
import { compareMix, loadRecords, showReport, storeRecords } from './report.js';
import { Waveform } from './wave.js';

const el = id => document.getElementById(id);
const wave = new Waveform(el('wave'), el('wave-scale'), time => { el('note-time').value = time; });
const mode = () => document.querySelector('input[name="mode"]:checked').value;
const state = { notes: [], nextId: 1, generation: 0, loads: { original: 0, source: 0 }, records: loadRecords() };
const shortcuts = ['A', 'S', 'D', 'J', 'K', '␣'];
const keyCodes = ['KeyA', 'KeyS', 'KeyD', 'KeyJ', 'KeyK', 'Space'];
const laneLabel = lane => lane === 'S' ? 'スクラッチ' : lane;
const pads = [];
let context;
let transport;
let pendingPlay = null;

function message(id, text, error = false) {
  el(id).textContent = text;
  el(id).dataset.error = error;
}

function inputNumber(id, label) {
  const input = el(id);
  if (!Number.isFinite(input.valueAsNumber) || !input.validity.valid) throw new Error(`${label}に有効な値を入力してください。`);
  return input.valueAsNumber;
}

function settings() {
  return {
    removal: inputNumber('removal', '除去率') / 100,
    backgroundGain: inputNumber('background-gain', '背景音量') / 100,
    masterGain: inputNumber('master-gain', '全体音量') / 100,
    timing: inputNumber('timing', 'ノート再生の位置補正') / 1000,
    noteLength: inputNumber('note-length', '標準切り抜き長') / 1000,
    fadeIn: inputNumber('fade-in', 'フェードイン') / 1000,
    fadeOut: inputNumber('fade-out', 'フェードアウト') / 1000,
  };
}

function getContext() {
  const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!Audio) throw new Error('このブラウザでは Web Audio を利用できません。');
  if (!context) {
    context = new Audio();
    transport = new Transport(context, renderTransport);
  }
  return context;
}

function timeline() {
  const { sampleRate, channels } = state.original;
  const from = Math.round(inputNumber('range-start', '区間開始') * sampleRate);
  const to = Math.round(inputNumber('range-end', '区間終了') * sampleRate);
  if (from < 0 || from >= to || to > channels[0].length) throw new Error('再生区間は音源の範囲内で、開始より終了を後ろに指定してください。');
  return { from, to };
}

function formatSource(track) {
  if (!track) return '未読み込み';
  const { sampleRate, channels, metadata } = track;
  const first = state.onsets.get(track);
  const native = metadata ? `WAV ${metadata.sampleRate} Hz / ${metadata.channels} ch → ` : track.synthetic ? '' : '入力形式のレート・ch数は未取得 → ';
  return `${track.name} · ${native}デコード ${sampleRate} Hz / ${channels.length} ch · ${(channels[0].length / sampleRate).toFixed(3)} s · 信号開始 ${first === null ? '検出なし' : `${(first / sampleRate * 1000).toFixed(2)} ms`}`;
}

function describeSources(aligned, usingFull) {
  const info = [`原曲　${formatSource(state.original)}`, `分離　${formatSource(state.source)}`];
  if (aligned) {
    if (usingFull) info.push('原曲の切り抜きで検証中。');
    else {
      const { sampleRate } = state.original;
      const first = firstSignal(aligned.channels);
      const shifted = first === null ? '検出なし' : `${(first / sampleRate * 1000).toFixed(2)} ms`;
      info.push(`位置補正 ${(aligned.offset / sampleRate * 1000).toFixed(3)} ms、補正後の信号開始 ${shifted}、原曲と重なる長さ ${(aligned.overlapFrames / sampleRate).toFixed(3)} s。`);
      if (state.original.channels.length !== state.source.channels.length) {
        info.push(state.original.channels.length === 1 ? '分離音源を左右の平均でモノラル化。' : '分離音源のモノラル信号を左右に複製。');
      }
    }
    info.push('信号開始は振幅0.001以上の最初のフレームです。波形と試聴でも位置を確認してください。');
  }
  el('source-info').textContent = info.join('\n');
}

function clearComparison() {
  state.generation++;
  state.result = null;
  showReport(el('metrics'), null);
  message('comparison-status', '');
}

function rebuild(refreshNotes = false) {
  clearComparison();
  pendingPlay = null;
  if (transport?.mix) transport.stop();
  state.mix = null;
  state.sourceReady = false;
  describeSources();
  try {
    if (!state.original) return;
    const config = settings();
    const { from, to } = timeline();
    const usingFull = el('source-kind').value === 'full';
    const stem = state.source;
    state.sourceReady = usingFull || Boolean(stem);
    const blank = () => state.original.channels.map(channel => new Float32Array(channel.length));
    const aligned = usingFull ? { channels: state.original.channels } : stem
      ? alignSource(state.original, stem, inputNumber('stem-offset', '分離音源の位置補正')) : { channels: blank() };
    describeSources(state.sourceReady ? aligned : null, usingFull);
    if (!usingFull && stem && !aligned.overlapFrames) state.sourceReady = false;
    const activeNotes = state.notes;
    const totalLength = activeNotes.reduce((seconds, note) => seconds + (note.length ?? config.noteLength), 0);
    if (totalLength > 90) throw new Error('ノートの切り抜き長の合計を90秒以内にしてください。');
    state.mix = buildMix(state.original, aligned.channels, activeNotes, config);
    Object.assign(state, { from, to });
    wave.setData(state.mix, aligned.channels, from, to);
    transport.configure(state.mix, mode(), from, to);
    message('status', state.sourceReady ? '再生を開始できます。' : '再構成に使う分離音源を読み込むか、原曲の切り抜きを選択してください。');
  } catch (error) {
    state.mix = null;
    message('status', error.message, true);
  } finally {
    if (!state.mix) wave.setData(null, null, 0, 0);
    renderTransport();
    if (refreshNotes) renderNotes();
    else updateNotePositions();
  }
}

function renderTransport() {
  const playing = Boolean(state.mix && transport.state === 'playing');
  const usableMode = state.sourceReady || mode() === 'original';
  el('play').disabled = !state.mix || !usableMode || playing || pendingPlay !== null;
  el('play').textContent = transport?.state === 'paused' ? '再開' : '再生';
  el('pause').disabled = !playing;
  el('stop').disabled = !state.mix || (!pendingPlay && transport.state === 'stopped');
  el('compare').disabled = !state.mix || !state.sourceReady || !state.notes.length || playing || state.comparing === true;
  el('add-note').disabled = !state.original;
  el('save-evaluation').disabled = !state.mix || !state.sourceReady || playing;
  for (const pad of pads) pad.disabled = !playing || mode() !== 'manual';
  if (state.mix && transport.state === 'ended') message('status', '区間の再生が終了しました。');
  drawPosition();
}

function drawPosition() {
  const frame = state.mix ? transport.frame : 0;
  const seconds = state.mix ? frame / state.mix.sampleRate : 0;
  el('position').textContent = `${seconds.toFixed(3)} s`;
  wave.draw(frame);
  const hints = new Set();
  if (state.mix && transport.state === 'playing' && mode() === 'manual') {
    for (const clip of state.mix.clips) {
      const soon = (clip.start - frame) / state.mix.sampleRate;
      if (soon >= -0.18 && soon <= 0.35 && clip.start >= state.from && clip.start < state.to
        && !transport.events.some(event => event.clip === clip)) hints.add(clip.lane);
    }
  }
  pads.forEach((pad, index) => { pad.dataset.ready = hints.has(LANES[index]); });
}

function animate() {
  if (state.mix && transport.state === 'playing') drawPosition();
  requestAnimationFrame(animate);
}

function setTrack(key, track) {
  state[key] = track;
  if (track) state.onsets.set(track, firstSignal(track.channels));
}

function resetRange() {
  const duration = state.original.channels[0].length / state.original.sampleRate;
  el('range-start').value = 0;
  el('range-end').value = duration;
  el('note-time').value = 0;
}

async function loadFile(event, key) {
  const input = event.currentTarget;
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  const ticket = ++state.loads[key];
  message('status', `${file.name} を読み込んでいます。`);
  try {
    const track = await readAudio(getContext(), file);
    if (ticket !== state.loads[key]) return;
    if (key === 'original') {
      if (state.source?.synthetic) setTrack('source', null);
      state.notes = [];
      resetManualInfo();
    }
    setTrack(key, track);
    if (key === 'original') resetRange();
    if (key === 'source') {
      el('source-kind').value = 'stem';
      el('stem-offset').value = 0;
    }
    rebuild(true);
  } catch (error) {
    if (ticket === state.loads[key]) message('status', `${file.name} · ${error.message}`, true);
  }
}

function loadDemo() {
  try {
    const demo = createDemo(getContext().sampleRate);
    ++state.loads.original;
    ++state.loads.source;
    setTrack('original', demo.original);
    setTrack('source', demo.source);
    state.notes = demo.notes;
    state.nextId = demo.notes.length + 1;
    el('source-kind').value = 'stem';
    el('stem-offset').value = 0;
    resetRange();
    rebuild(true);
  } catch (error) {
    message('status', error.message, true);
  }
}

function laneOptions(select, value = LANES[0]) {
  LANES.forEach(lane => select.add(new Option(laneLabel(lane), lane, false, lane === value)));
}

function editNote(note, field, input) {
  const value = input.valueAsNumber;
  if (field === 'length' && input.value === '' && !input.validity.badInput) {
    delete note.length;
  } else {
    if (!input.validity.valid || !Number.isFinite(value) || (field === 'time' && !validNoteTime(value))) {
      input.value = field === 'time' ? note.time : (note.length ? note.length * 1000 : '');
      message('status', 'ノートの時刻または長さが範囲外です。', true);
      return;
    }
    note[field] = field === 'time' ? value : value / 1000;
  }
  rebuild();
}

function validNoteTime(value) {
  return value >= 0 && Math.round(value * state.original.sampleRate) < state.original.channels[0].length;
}

function renderNotes() {
  const body = el('notes');
  body.replaceChildren();
  el('note-count').textContent = `${state.notes.length} 件`;
  for (const note of [...state.notes].sort((a, b) => a.time - b.time || a.id - b.id)) {
    const row = body.insertRow();
    const time = document.createElement('input');
    Object.assign(time, { type: 'number', min: 0, step: 'any', value: note.time, required: true });
    time.setAttribute('aria-label', `ノート${note.id}の切り抜き開始（秒）`);
    time.addEventListener('change', () => editNote(note, 'time', time));
    row.insertCell().append(time);
    const lane = document.createElement('select');
    lane.setAttribute('aria-label', `ノート${note.id}の入力`);
    laneOptions(lane, note.lane);
    lane.addEventListener('change', () => { note.lane = lane.value; rebuild(); });
    row.insertCell().append(lane);
    const length = document.createElement('input');
    Object.assign(length, { type: 'number', min: 1, max: 3000, step: 'any', value: note.length ? note.length * 1000 : '', placeholder: '標準' });
    length.setAttribute('aria-label', `ノート${note.id}の長さ（ms）`);
    length.addEventListener('change', () => editNote(note, 'length', length));
    row.insertCell().append(length);
    row.insertCell().dataset.notePosition = note.id;
    const remove = document.createElement('button');
    remove.textContent = '削除';
    remove.setAttribute('aria-label', `ノート${note.id}を削除`);
    remove.addEventListener('click', () => { state.notes = state.notes.filter(item => item !== note); rebuild(true); });
    row.insertCell().append(remove);
  }
  updateNotePositions();
}

function updateNotePositions() {
  const times = new Map(state.mix?.clips.map(clip => [clip.id, (clip.start / state.mix.sampleRate).toFixed(3)]));
  for (const cell of el('notes').querySelectorAll('[data-note-position]')) {
    cell.textContent = times.get(Number(cell.dataset.notePosition)) ?? '—';
  }
}

function resetManualInfo() {
  message('manual-info', '手動再構成では、波形の再生線がノートに近づいたら対応するキーまたはボタンを押します。');
}

function hit(lane) {
  if (!state.mix || transport.state !== 'playing' || mode() !== 'manual') return;
  const result = transport.hit(lane);
  if (!result) {
    message('manual-info', `${laneLabel(lane)} · 入力の近くに未演奏ノートがありません。`);
    return;
  }
  clearComparison();
  const pad = pads[LANES.indexOf(lane)];
  pad.dataset.hit = true;
  setTimeout(() => { pad.dataset.hit = false; }, 120);
  const delta = result.inputDeltaMs;
  message('manual-info', `${laneLabel(lane)} · ノートとの差 ${delta >= 0 ? '+' : ''}${delta.toFixed(1)} ms · 今回の入力 ${transport.events.length} 件`);
}

async function play() {
  if (!state.mix || pendingPlay) return;
  const ticket = Symbol();
  pendingPlay = ticket;
  renderTransport();
  try {
    await context.resume();
    if (pendingPlay !== ticket) return;
    if (transport.state === 'ended' && transport.events.length) clearComparison();
    transport.play();
    message('status', '再生中。');
  } catch (error) {
    if (pendingPlay === ticket) message('status', `再生できません · ${error.message}`, true);
  } finally {
    if (pendingPlay === ticket) pendingPlay = null;
    renderTransport();
  }
}

async function compare() {
  if (!state.mix || state.comparing) return;
  const { mix, from, to, generation } = state;
  if ((to - from) / mix.sampleRate > 30) {
    message('comparison-status', '比較する区間を30秒以内にしてください。', true);
    return;
  }
  const events = mode() === 'manual' ? [...transport.events] : null;
  state.comparing = true;
  renderTransport();
  message('comparison-status', '選択区間を比較しています。');
  try {
    const result = await compareMix(mix, from, to, events);
    if (generation !== state.generation) return;
    state.result = result;
    showReport(el('metrics'), result);
    message('comparison-status', result.offlineError ? `計算は完了しました。Web Audio 描画エラー · ${result.offlineError}`
      : `${((to - from) / mix.sampleRate).toFixed(3)} 秒の比較が完了しました。`, Boolean(result.offlineError));
  } catch (error) {
    if (generation === state.generation) message('comparison-status', error.message, true);
  } finally {
    state.comparing = false;
    renderTransport();
  }
}

function renderRecords() {
  const list = el('records');
  list.replaceChildren();
  for (const record of [...state.records].reverse()) {
    const entry = document.createElement('li');
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = `${new Date(record.date).toLocaleString('ja-JP')} · ${record.original} · ${record.memo || 'メモなし'}`;
    const value = document.createElement('p');
    value.textContent = `押した瞬間の違和感 ${record.attack || '未評価'} ／ ミス時の影響 ${record.missedInstruments || '未評価'}`;
    const metrics = document.createElement('div');
    metrics.className = 'table-wrap';
    showReport(metrics, record.metrics);
    details.append(summary, value, metrics);
    entry.append(details);
    list.append(entry);
  }
  el('export').disabled = !state.records.length;
}

function saveRecord(event) {
  event.preventDefault();
  if (!state.mix) return;
  const { mix, from, to } = state;
  const record = {
    version: VERSION, date: new Date().toISOString(), original: state.original.name, source: state.source?.name ?? null,
    sourceKind: el('source-kind').value, stemOffsetMs: el('stem-offset').valueAsNumber,
    mode: mode(), range: [from / mix.sampleRate, to / mix.sampleRate], sampleRate: mix.sampleRate, channels: mix.channels.length,
    settings: settings(), notes: state.notes.map(note => ({ ...note })),
    manualHits: transport.events.map(({ clip, start, inputDeltaMs }) => ({ id: clip.id, start: start / mix.sampleRate, inputDeltaMs })),
    metrics: state.result, attack: el('attack-rating').value, missedInstruments: el('miss-rating').value, memo: el('memo').value.trim(),
  };
  state.records.push(record);
  const saved = storeRecords(state.records);
  renderRecords();
  message('record-status', saved ? `ブラウザに記録しました（${state.records.length} 件）。` : 'このブラウザには保存できません。ページを閉じる前にJSONで保存してください。', !saved);
}

function exportRecords() {
  const file = new Blob([JSON.stringify(state.records, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = `rhythm-audio-lab-${VERSION}-evaluations.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

state.onsets = new WeakMap();
el('version').textContent = `v${VERSION}`;
laneOptions(el('note-lane'));
LANES.forEach((lane, index) => {
  const button = document.createElement('button');
  const key = document.createElement('small');
  key.textContent = shortcuts[index];
  button.type = 'button';
  button.append(lane === 'S' ? 'SCR' : lane, key);
  button.setAttribute('aria-label', `${laneLabel(lane)}（${lane === 'S' ? 'Space' : shortcuts[index]}）`);
  button.addEventListener('pointerdown', event => { if (event.button === 0) hit(lane); });
  button.addEventListener('click', event => { if (event.detail === 0) hit(lane); });
  button.addEventListener('contextmenu', event => event.preventDefault());
  el('pads').append(button);
  pads.push(button);
});
document.addEventListener('keydown', event => {
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || mode() !== 'manual' || transport?.state !== 'playing') return;
  if (event.target.closest?.('input, select, textarea, [contenteditable]')) return;
  const index = keyCodes.indexOf(event.code);
  if (index < 0) return;
  event.preventDefault();
  hit(LANES[index]);
});
el('demo').addEventListener('click', loadDemo);
el('original-file').addEventListener('change', event => loadFile(event, 'original'));
el('stem-file').addEventListener('change', event => loadFile(event, 'source'));
el('modes').addEventListener('change', () => {
  pendingPlay = null;
  if (state.mix) {
    clearComparison();
    transport.configure(state.mix, mode(), state.from, state.to);
    resetManualInfo();
    message('status', state.sourceReady || mode() === 'original' ? '再生モードを切り替えました。' : '再構成に使う音源を指定してください。');
  }
});
for (const id of ['source-kind', 'stem-offset', 'range-start', 'range-end', 'removal', 'background-gain', 'master-gain', 'timing', 'note-length', 'fade-in', 'fade-out']) {
  el(id).addEventListener('change', () => rebuild());
}
el('play').addEventListener('click', play);
el('pause').addEventListener('click', () => { transport.pause(); message('status', '一時停止しました。'); });
el('stop').addEventListener('click', () => {
  pendingPlay = null;
  if (mode() === 'manual') clearComparison();
  transport.stop();
  resetManualInfo();
  message('status', '停止しました。');
});
el('compare').addEventListener('click', compare);
el('note-form').addEventListener('submit', event => {
  event.preventDefault();
  const time = el('note-time').valueAsNumber;
  if (!validNoteTime(time) || state.notes.length >= MAX_NOTES) {
    message('status', `ノートの開始は音源内に指定してください。上限は${MAX_NOTES}件です。`, true);
    return;
  }
  state.notes.push({ id: state.nextId++, time, lane: el('note-lane').value });
  rebuild(true);
});
el('evaluation-form').addEventListener('submit', saveRecord);
el('export').addEventListener('click', exportRecords);
describeSources();
renderTransport();
renderRecords();
requestAnimationFrame(animate);
