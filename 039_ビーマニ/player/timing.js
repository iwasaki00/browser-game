import { resumeAudio } from './audio.js';

export const defaults = Object.freeze({ displayMs: 0, inputMs: 0 });
export const profileNames = ['標準', 'iPhone本体スピーカー', '有線イヤホン', 'Bluetoothイヤホン', 'Windowsスピーカー', 'Windowsヘッドホン'];
export const offsetMs = value => Math.max(-250, Math.min(250, Math.round(Number(value) || 0)));
export const shiftFrame = (frame, correctionMs, rate) => frame + Math.round(correctionMs * rate / 1000);
export const judgmentFrame = (frame, correctionMs, rate) => Math.max(0, frame - Math.round(correctionMs * rate / 1000));

export function calibrationMedian(values) {
  if (values.length < 5) return null;
  const ordered = [...values].sort((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2);
  return offsetMs(ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2);
}

export function restoreProfiles(saved) {
  const profiles = new Map(profileNames.map(name => [name, { ...defaults, memo: '', trial: null }]));
  for (const entry of Array.isArray(saved?.profiles) ? saved.profiles : []) {
    if (!Array.isArray(entry)) continue;
    const [name, value] = entry;
    if (typeof name !== 'string' || !name.trim() || name.length > 40 || !value || typeof value !== 'object') continue;
    if (!profiles.has(name) && profiles.size >= 32) continue;
    const trial = value.trial?.count >= 5 && value.trial.count <= 9 && Number.isInteger(value.trial.count) &&
      Number.isFinite(value.trial.medianMs) && Math.abs(value.trial.medianMs) <= 210 && Number.isFinite(Date.parse(value.trial.evaluatedAt))
      ? { count: value.trial.count, medianMs: value.trial.medianMs, evaluatedAt: value.trial.evaluatedAt } : null;
    profiles.set(name, { displayMs: offsetMs(value.displayMs), inputMs: offsetMs(value.inputMs),
      memo: typeof value.memo === 'string' ? value.memo.slice(0, 400) : '', trial });
  }
  return { profiles, active: profiles.has(saved?.active) ? saved.active : '標準' };
}

export function installTiming(getContext, onDialogOpened) {
  const $ = id => document.getElementById(id);
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem('rhythm-timing-v1'));
  } catch { /* 設定にアクセスできない場合もセッション内では使用可能 */ }
  let { profiles, active } = restoreProfiles(saved);
  let calibration, candidate, generation = 0;
  const timing = () => ({ profile: active, ...profiles.get(active) });
  function render() {
    $('profile').replaceChildren(...[...profiles.keys()].map(name => new Option(name, name, false, name === active)));
    const { displayMs, inputMs, memo, trial } = timing();
    $('display-offset').value = displayMs;
    $('input-offset').value = inputMs;
    $('profile-memo').value = memo;
    $('profile-trial').textContent = trial
      ? `${new Date(trial.evaluatedAt).toLocaleString()} · ${trial.count}入力 · 中央値 ${trial.medianMs} ms` : '試験記録なし';
    $('calibration-apply').disabled = candidate?.profile !== active;
  }
  function save() {
    try { localStorage.setItem('rhythm-timing-v1', JSON.stringify({ active, profiles: [...profiles] })); }
    catch { $('profile-status').textContent = '端末への保存に失敗しました。この画面を開いている間は設定を使えます。'; }
    render();
  }
  $('timing-open').onclick = () => { onDialogOpened(); render(); $('timing-dialog').showModal(); };
  $('profile').onchange = event => { cancel(); active = event.target.value; save(); };
  $('profile-add').onclick = () => {
    const name = $('profile-name').value.trim();
    if (!name || profiles.has(name) || profiles.size >= 32) return;
    cancel();
    profiles.set(name, { ...profiles.get(active), trial: null, memo: '' }); active = name;
    $('profile-name').value = ''; save();
  };
  for (const [id, field] of [['display-offset', 'displayMs'], ['input-offset', 'inputMs']])
    $(id).onchange = event => { profiles.get(active)[field] = offsetMs(event.target.value); save(); };
  $('profile-memo').onchange = event => { profiles.get(active).memo = event.target.value.slice(0, 400); save(); };
  $('timing-reset').onclick = () => { Object.assign(profiles.get(active), defaults); save(); };
  function cancel() {
    generation++;
    if (!calibration) return;
    clearTimeout(calibration.timer);
    calibration.context.removeEventListener('statechange', calibration.onState);
    for (const node of calibration.nodes) node.stop();
    calibration = null;
  }
  $('timing-dialog').addEventListener('close', cancel);
  window.addEventListener('pagehide', cancel);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });
  $('calibrate').onclick = async () => {
    cancel();
    const token = generation;
    candidate = null;
    $('calibration-apply').disabled = true;
    try {
      const context = getContext();
      await resumeAudio(context);
      if (token !== generation || !$('timing-dialog').open || document.hidden) return;
      if (context.state !== 'running') throw new Error('試験音を開始できません。もう一度押してください。');
      const start = context.currentTime + 0.7;
      calibration = { context, start, values: new Map(), nodes: [] };
      calibration.onState = () => {
        if (context.state === 'running') return;
        cancel();
        $('calibration-status').textContent = '試験音が中断されました。もう一度試験音を開始してください。';
      };
      context.addEventListener('statechange', calibration.onState);
      for (let beat = 0; beat < 11; beat++) {
        const at = start + beat * 0.5;
        const tick = context.createOscillator(), gain = context.createGain();
        tick.frequency.value = beat < 2 ? 900 : 650;
        gain.gain.setValueAtTime(0.09, at);
        gain.gain.exponentialRampToValueAtTime(0.001, at + 0.035);
        tick.connect(gain); gain.connect(context.destination);
        tick.onended = () => { tick.disconnect(); gain.disconnect(); };
        tick.start(at); tick.stop(at + 0.04); calibration.nodes.push(tick);
      }
      $('calibration-status').textContent = '最初の高い音2回の後、低い音に合わせてSpaceまたは下のボタンを押してください。';
      calibration.timer = setTimeout(() => {
        const raw = [...calibration.values.values()];
        const medianMs = calibrationMedian(raw);
        if (medianMs !== null) {
          candidate = { profile: active, medianMs };
          profiles.get(active).trial = { count: raw.length, medianMs, evaluatedAt: new Date().toISOString() };
          save();
        }
        $('calibration-status').textContent = medianMs === null ? '有効な入力が5回に届きませんでした。'
          : `${raw.length}回の中央値 ${medianMs} ms。現在の補正後の中央値 ${medianMs - timing().inputMs} ms。`;
        context.removeEventListener('statechange', calibration.onState);
        calibration = null;
      }, 6100);
    } catch (error) {
      if (token === generation) { cancel(); $('calibration-status').textContent = error.message; }
    }
  };
  function tap(event) {
    if (!calibration || calibration.context.state !== 'running') return;
    const delay = performance.now() - event.timeStamp;
    if (!Number.isFinite(delay) || delay < 0 || delay > 5000) return;
    const seconds = calibration.context.currentTime - calibration.start - delay / 1000;
    const beat = Math.round(seconds / 0.5);
    const delta = (seconds - beat * 0.5) * 1000;
    if (beat >= 2 && beat <= 10 && Math.abs(delta) <= 210 && !calibration.values.has(beat))
      calibration.values.set(beat, delta);
  }
  $('calibration-tap').onpointerdown = tap;
  $('timing-dialog').addEventListener('keydown', event => {
    if (event.code === 'Space' && !event.repeat && calibration && !event.target.matches('input, select')) {
      event.preventDefault(); tap(event);
    }
  });
  $('calibration-apply').onclick = () => {
    if (candidate?.profile === active) { profiles.get(active).inputMs = candidate.medianMs; save(); }
  };
  return timing;
}
