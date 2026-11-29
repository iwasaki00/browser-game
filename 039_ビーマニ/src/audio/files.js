import { MAX_SECONDS } from './processing.js';

function tag(view, offset) {
  return String.fromCharCode(...new Uint8Array(view.buffer, offset, 4));
}

export function wavMetadata(bytes) {
  const view = new DataView(bytes);
  if (view.byteLength < 12 || tag(view, 0) !== 'RIFF' || tag(view, 8) !== 'WAVE') return null;
  for (let pos = 12; pos + 8 <= view.byteLength;) {
    const size = view.getUint32(pos + 4, true);
    const data = pos + 8;
    if (size > view.byteLength - data) break;
    if (tag(view, pos) === 'fmt ' && size >= 16) {
      return { channels: view.getUint16(data + 2, true), sampleRate: view.getUint32(data + 4, true) };
    }
    pos = data + size + (size % 2);
  }
  return null;
}

export async function readAudio(context, file) {
  if (!file?.size) throw new Error('空のファイルです。');
  if (file.size > 100 * 1024 * 1024) throw new Error('ファイルは100 MiB以下にしてください。');
  let bytes;
  try {
    bytes = await file.arrayBuffer();
  } catch {
    throw new Error('ファイルの読み取りに失敗しました。');
  }
  const metadata = wavMetadata(bytes);
  let buffer;
  try {
    buffer = await context.decodeAudioData(bytes);
  } catch {
    throw new Error('音声をデコードできません。対応形式またはファイルの破損を確認してください。');
  }
  if (!buffer.length || buffer.duration > MAX_SECONDS) throw new Error(`音声は${MAX_SECONDS}秒以下にしてください。`);
  if (buffer.numberOfChannels > 2) throw new Error('モノラルまたはステレオの音声を選んでください。');
  return {
    name: file.name,
    metadata,
    sampleRate: buffer.sampleRate,
    channels: Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c)),
  };
}
