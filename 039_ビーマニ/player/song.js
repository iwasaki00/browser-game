import { readVisuals } from './visuals.js';
import { fingerprint } from './zip.js';

const MAX_NOTES = 2000;
const MAX_TOTAL_BYTES = 160 * 1024 * 1024;
export const LANES = ['KEY1', 'KEY2', 'KEY3', 'KEY4', 'KEY5', 'SCRATCH'];

function requireValue(ok, message) {
  if (!ok) throw new Error(message);
}

function integer(value, label, min = 0, max = Number.MAX_SAFE_INTEGER) {
  requireValue(Number.isSafeInteger(value) && value >= min && value <= max, `${label}が範囲外です。`);
  return value;
}

function pathOf(path) {
  requireValue(typeof path === 'string' && path.length <= 240 && !/[\\:%?#\x00-\x1f]/.test(path)
    && path.split('/').every(part => part && part !== '.' && part !== '..') && /\.wav$/i.test(path), 'WAV参照パスが不正です。');
  return path;
}

function upgradeLegacy(doc) {
  requireValue(doc.timeline?.originSample === 0, '旧形式の原点が0以外です。');
  requireValue(Array.isArray(doc.notes), '旧形式のノート一覧が不正です。');
  return {
    version: 1, title: doc.title, bpm: doc.bpm, sampleRate: doc.timeline?.sampleRate, channels: doc.channels,
    durationSamples: doc.timeline?.durationSamples, chartOffsetSamples: 0, background: doc.audio?.background, autoReference: doc.audio?.auto,
    omittedNotes: doc.omittedNotes ?? 0,
    keySounds: doc.notes.map(note => ({ id: `legacy-${note?.id}`, file: note?.audioFile, frames: note?.frames })),
    notes: doc.notes.map(note => ({ id: note?.id, lane: note?.lane, judgeSample: note?.noteStartSample ?? note?.startSample,
      playbackSample: note?.startSample, keySoundId: `legacy-${note?.id}`, sliceStartSample: 0, sliceLengthSamples: note?.frames,
      gain: note?.gain, sourceCutStartSample: note?.cutStartSample, sourceCutLengthSamples: note?.cutLengthSamples,
      sourceId: note?.sourceId, resolvedSourceId: note?.resolvedSourceId })),
  };
}

export function parseSong(doc) {
  requireValue(doc && typeof doc === 'object', '曲データが見つかりません。');
  if (doc.schema === 'rhythm-audio-lab-preview' && doc.schemaVersion === 1) doc = upgradeLegacy(doc);
  else requireValue(doc.format === 'rhythm-audio-lab-song' && [2, 3].includes(doc.version), '対応していない曲データ形式・バージョンです。');
  requireValue(typeof doc.title === 'string' && doc.title.trim() && doc.title.length <= 200, '曲名が不正です。');
  requireValue(Number.isFinite(doc.bpm) && doc.bpm >= 1 && doc.bpm <= 999, 'BPMが範囲外です。');
  const rate = integer(doc.sampleRate, 'サンプルレート', 8000, 192000);
  const channels = integer(doc.channels, 'チャンネル数', 1, 2);
  const full = doc.version === 3;
  const duration = integer(doc.durationSamples, '曲の長さ', 1, full ? rate * 300 : Math.min(rate * 180, Math.floor(18_000_000 / channels)));
  const game = doc.gameLength;
  if (game != null) {
    const start = integer(game.start, '使用開始', 0, 2147483646);
    const end = integer(game.end, '使用終了', start + 1, 2147483647);
    integer(game.curve, 'フェード方式', 0, 2);
    integer(game.fadeIn, 'フェードイン', 0, end - start);
    integer(game.fadeOut, 'フェードアウト', 0, end - start - game.fadeIn);
    integer(doc.section?.startSample ?? start, '使用位置', start, end - duration);
    requireValue(doc.section != null || start + duration === end, '曲尺が一致しません。');
  }
  const shift = integer(doc.chartOffsetSamples, '譜面開始オフセット', -duration, duration);
  requireValue(Array.isArray(doc.keySounds) && doc.keySounds.length <= MAX_NOTES && Array.isArray(doc.notes)
    && doc.notes.length <= MAX_NOTES && (doc.version === 1 || doc.notes.length > 0), 'ノートまたはキー音の件数が範囲外です。');
  const files = new Map();
  function register(file, frames) {
    const name = pathOf(file);
    requireValue(!files.has(name) || files.get(name) === frames, `WAVのフレーム数指定が重複しています。${name}`);
    files.set(name, frames);
    return name;
  }
  requireValue(!full || shift === 0 && doc.background == null && doc.autoReference == null && doc.original == null, '全曲の音源参照または原点が不正です。');
  const background = full ? null : register(doc.background, duration);
  let cursor = 0;
  if (full) requireValue(Array.isArray(doc.backgroundChunks) && doc.backgroundChunks.length >= 1 && doc.backgroundChunks.length <= 300, '背景チャンク一覧が不正です。');
  const backgroundChunks = full ? doc.backgroundChunks.map(chunk => {
    requireValue(chunk?.startSample === cursor && !files.has(chunk.file), '背景チャンクに欠損または重複があります。');
    const length = integer(chunk.frames, '背景チャンク長', 1, duration - cursor);
    const event = { file: register(chunk.file, length), frame: cursor, start: 0, length, gain: 1 };
    cursor += length;
    return event;
  }) : null;
  requireValue(!full || cursor === duration, '背景チャンクが曲の終端に達していません。');
  const autoReference = doc.autoReference == null ? null : register(doc.autoReference, duration);
  const original = doc.original == null ? null : register(doc.original, duration);
  const keys = new Map();
  const backgroundPaths = new Set(backgroundChunks?.map(chunk => chunk.file.toLowerCase()));
  for (const key of doc.keySounds) {
    requireValue(key && typeof key.id === 'string' && key.id.length > 0 && key.id.length <= 100 && !keys.has(key.id), 'キー音IDが不正または重複しています。');
    const frames = integer(key.frames, 'キー音の長さ', 1, duration);
    requireValue(!backgroundPaths.has(pathOf(key.file).toLowerCase()), '背景WAVをキー音に指定できません。');
    keys.set(key.id, { id: key.id, file: register(key.file, frames), frames });
  }
  const ids = new Set();
  const initial = doc.initialKeys ?? [];
  requireValue(Array.isArray(initial) && initial.length + doc.notes.length <= MAX_NOTES &&
    initial.every(n => n?.judgeSample === 0 && n.playbackSample === 0), '開始時のアドリブ設定が不正です。');
  const parseNote = note => {
    requireValue(note && typeof note === 'object', '不正なノートです。');
    const id = integer(note.id, 'ノートID', 1, 2147483647);
    requireValue(!ids.has(id), `ノートID #${id} が重複しています。`);
    ids.add(id);
    const lane = integer(note.lane, `レーン #${id}`, 1, LANES.length) - 1;
    const judgeSample = integer(note.judgeSample, 'ノート判定時刻', 0, duration - 1);
    const playbackSample = integer(note.playbackSample, 'オート発音時刻', 0, duration - 1);
    const judge = integer(judgeSample + shift, '補正後の判定時刻', 0, duration - 1);
    const playback = integer(playbackSample + shift, '補正後のオート発音時刻', 0, duration - 1);
    const key = keys.get(note.keySoundId);
    requireValue(key, `ノート #${id} のキー音がありません。`);
    const start = integer(note.sliceStartSample, 'キー音開始位置', 0, key.frames - 1);
    const length = integer(note.sliceLengthSamples, 'キー音の長さ', 1, Math.min(key.frames - start, duration - playback));
    const sourceCutStartSample = integer(note.sourceCutStartSample ?? playbackSample, '元音の切り抜き開始', 0, duration - 1);
    const sourceCutLengthSamples = integer(note.sourceCutLengthSamples ?? length, '元音の切り抜き長さ', 1, duration - sourceCutStartSample);
    requireValue(Number.isFinite(note.gain) && note.gain >= 0 && note.gain <= 2, `ノート #${id} の音量が不正です。`);
    return { id, lane, judgeSample, playbackSample, judge, playback, key, start, length, gain: note.gain, sourceCutStartSample, sourceCutLengthSamples };
  };
  const initialKeys = initial.map(note => ({ ...parseNote(note), initial: true }));
  const notes = doc.notes.map(parseNote).sort((a, b) => a.judge - b.judge || a.id - b.id);
  requireValue([...files.values()].reduce((total, frames) => total + frames * channels * 2, 0) <= MAX_TOTAL_BYTES, 'PCM16の合計サイズが上限を超えています。');
  return { version: doc.version, difficulty: ['string', 'number'].includes(typeof doc.difficulty) ? String(doc.difficulty) : null, title: doc.title, bpm: doc.bpm, rate, channels, duration, shift, background, backgroundChunks, autoReference, original, notes, files, initialKeys, gameLength: game && { ...game, origin: doc.section?.startSample ?? game.start },
    omittedNotes: integer(doc.omittedNotes ?? 0, '省略ノート件数', 0, MAX_NOTES) };
}

export function pcm16(buffer, expectedRate, expectedChannels, expectedFrames, decode = true) {
  const view = new DataView(buffer);
  const tag = (offset, value) => view.getUint32(offset, false) === value;
  requireValue(buffer.byteLength >= 12 && tag(0, 0x52494646) && tag(8, 0x57415645), 'RIFF WAVではありません。');
  const end = 8 + view.getUint32(4, true);
  requireValue(end >= 12 && end <= buffer.byteLength, 'WAVが途中で切れています。');
  let format, data;
  for (let offset = 12; offset + 8 <= end;) {
    const size = view.getUint32(offset + 4, true);
    const start = offset + 8;
    requireValue(start + size <= end, 'WAVチャンクが途中で切れています。');
    if (tag(offset, 0x666d7420) && !format) format = { start, size };
    if (tag(offset, 0x64617461) && !data) data = { start, size };
    offset = start + size + (size % 2);
  }
  requireValue(format?.size >= 16 && data, 'WAVの形式または音声データがありません。');
  const f = format.start;
  const channels = view.getUint16(f + 2, true);
  const rate = view.getUint32(f + 4, true);
  requireValue(view.getUint16(f, true) === 1 && view.getUint16(f + 14, true) === 16 && view.getUint16(f + 12, true) === channels * 2
    && view.getUint32(f + 8, true) === rate * channels * 2, 'PCM16 WAVを選んでください。');
  requireValue(channels === expectedChannels && rate === expectedRate && data.size === expectedFrames * channels * 2, 'WAVのレート・チャンネル数・長さが譜面と一致しません。');
  if (!decode) return null;
  const samples = Array.from({ length: channels }, () => new Float32Array(expectedFrames));
  for (let frame = 0, pos = data.start; frame < expectedFrames; frame++)
    for (const channel of samples) { channel[frame] = view.getInt16(pos, true) / 32768; pos += 2; }
  return samples;
}

export async function importSong(fileList, progress = () => {}) {
  const items = Array.from(fileList);
  requireValue(items.length <= 2200, '選択ファイルが多すぎます。曲フォルダを選んでください。');
  const byPath = new Map();
  for (const file of items) {
    const path = file.webkitRelativePath || file.name;
    requireValue(!byPath.has(path), `同名ファイルが複数あります。${path}`);
    byPath.set(path, file);
  }
  const manifests = [...byPath.keys()].filter(path => /(^|\/)(song|chart)\.json$/.test(path));
  const roots = new Set(manifests.map(path => path.slice(0, path.lastIndexOf('/') + 1)));
  requireValue(roots.size === 1, 'song.json または chart.json を含む1曲分のファイルを選んでください。');
  const [root] = roots;
  const manifest = byPath.get(`${root}song.json`) ?? byPath.get(`${root}chart.json`);
  requireValue(manifest.size <= 2 * 1024 * 1024, '曲データJSONが大きすぎます。');
  let doc, manifestBytes;
  try { manifestBytes = await manifest.arrayBuffer(); doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(manifestBytes)); }
  catch { throw new Error('曲データJSONを読み込めません。'); }
  const song = parseSong(doc);
  const flat = items.every(file => !file.webkitRelativePath);
  const lazy = new Set(song.backgroundChunks?.map(chunk => chunk.file) ?? []);
  const selected = [...song.files].map(([path, frames]) => {
    const file = byPath.get(root + path) ?? (flat ? byPath.get(path.split('/').at(-1)) : undefined);
    requireValue(file, `必要なWAVがありません。${path}`);
    requireValue(file.size <= frames * song.channels * 2 + 1024 * 1024, `WAVファイルが大きすぎます。${path}`);
    requireValue(song.version !== 3 || file.size <= 40 * 1024 * 1024, `単一WAVが40 MiBを超えています。${path}`);
    return { path, frames, file };
  });
  requireValue(new Set(selected.map(item => item.file)).size === selected.length, '別パスのWAVが同名です。曲フォルダを選んでください。');
  const audio = new Map(), waves = [];
  for (const { path, frames, file } of selected) {
    progress(waves.length, selected.length);
    try {
      const bytes = await file.arrayBuffer();
      const available = !lazy.has(path) && (path !== song.original || path === song.background || path === song.autoReference || song.notes.some(note => note.key.file === path));
      const samples = pcm16(bytes, song.rate, song.channels, frames, available);
      if (available) audio.set(path, samples);
      waves.push({ path, crc32: fingerprint(bytes) });
    }
    catch (error) { throw new Error(`${path} · ${error.message}`); }
  }
  const manifestCrc32 = fingerprint(manifestBytes);
  const sources = new Map(selected.filter(item => lazy.has(item.path)).map(item => [item.path, item]));
  const readChunk = async path => {
    const { file, frames } = sources.get(path);
    return pcm16(await file.arrayBuffer(), song.rate, song.channels, frames);
  };
  return { ...song, visuals: await readVisuals(byPath, root), audio, readChunk, identity: { id: `crc32-${manifestCrc32}`, manifest: manifest.name, manifestCrc32, waves } };
}
