import { measure, renderSamples } from '../audio/processing.js';
import { renderWebAudio } from '../audio/playback.js';

export async function compareMix(mix, from, to, manualEvents) {
  const calculatedOriginal = renderSamples(mix, 'original', from, to);
  const rows = [
    { label: '計算・原曲', ...measure(calculatedOriginal) },
    { label: '計算・背景のみ', ...measure(renderSamples(mix, 'background', from, to), calculatedOriginal) },
    { label: '計算・オート再構成', ...measure(renderSamples(mix, 'auto', from, to), calculatedOriginal) },
  ];
  const result = { rows, clipEdgePeak: mix.edgePeak };
  try {
    const original = await renderWebAudio(mix, 'original', from, to);
    const auto = await renderWebAudio(mix, 'auto', from, to);
    rows.push({ label: 'Web Audio・原曲', ...measure(original) });
    rows.push({ label: 'Web Audio・オート再構成', ...measure(auto, original) });
    if (manualEvents) {
      const manual = await renderWebAudio(mix, 'manual', from, to, manualEvents);
      rows.push({ label: 'Web Audio・手動入力の再現', ...measure(manual, original) });
    }
  } catch (error) {
    result.offlineError = error.message;
  }
  return result;
}

export function showReport(target, result) {
  target.replaceChildren();
  if (!result) return;
  const table = document.createElement('table');
  const header = table.createTHead().insertRow();
  for (const text of ['比較対象', 'ピーク', '最大誤差', 'RMS誤差', 'SNR（dB）', '±1超のサンプル']) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = text;
    header.append(cell);
  }
  const body = table.createTBody();
  for (const row of result.rows) {
    const values = [row.label, row.peak.toFixed(5), row.errorPeak.toExponential(3), row.rmsError.toExponential(3),
      typeof row.snr === 'number' ? row.snr.toFixed(2) : row.snr, `${row.clipped.toLocaleString()} / ${row.count.toLocaleString()}`];
    const line = body.insertRow();
    for (const value of values) line.insertCell().textContent = value;
  }
  const summary = document.createElement('p');
  summary.className = 'hint';
  summary.textContent = `全ノートの切り抜き両端の最大振幅 ${result.clipEdgePeak.toExponential(3)}（音量適用前）。±1超はクリッピングの目安です。`;
  target.append(table, summary);
}

const STORAGE_KEY = 'rhythm-audio-lab-evaluations';

export function loadRecords() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

export function storeRecords(records) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    return true;
  } catch {
    return false;
  }
}
