const MiB = 1024 * 1024;
export const byteLimit = 165 * MiB;
const table = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value;
});

export function fingerprint(buffer) {
  let sum = 0xffffffff;
  for (const byte of new Uint8Array(buffer)) sum = table[(sum ^ byte) & 255] ^ (sum >>> 8);
  return ((sum ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}

function valid(condition) {
  if (!condition) throw new Error('ZIPが不正か、サイズ・件数・対応形式の上限を超えています。');
}

export async function zipFiles(file) {
  valid(file.size >= 22 && file.size <= byteLimit);
  const tailOffset = Math.max(0, file.size - 65557);
  const tail = new DataView(await file.slice(tailOffset).arrayBuffer());
  let end = tail.byteLength - 22;
  while (end >= 0 && (tail.getUint32(end, true) !== 0x06054b50 || end + 22 + tail.getUint16(end + 20, true) !== tail.byteLength)) end--;
  valid(end >= 0 && tail.getUint16(end + 4, true) === 0 && tail.getUint16(end + 6, true) === 0);
  const count = tail.getUint16(end + 10, true);
  const size = tail.getUint32(end + 12, true);
  const start = tail.getUint32(end + 16, true);
  valid(count > 0 && count <= 2200 && tail.getUint16(end + 8, true) === count && size <= MiB && start + size === tailOffset + end);
  const directory = new DataView(await file.slice(start, start + size).arrayBuffer());
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const items = [], paths = new Set();
  let offset = 0, total = 0;
  for (let i = 0; i < count; i++) {
    valid(offset + 46 <= size && directory.getUint32(offset, true) === 0x02014b50);
    const flags = directory.getUint16(offset + 8, true);
    const method = directory.getUint16(offset + 10, true);
    const crc = directory.getUint32(offset + 16, true).toString(16).padStart(8, '0');
    const packed = directory.getUint32(offset + 20, true), length = directory.getUint32(offset + 24, true);
    const nameLength = directory.getUint16(offset + 28, true);
    const next = offset + 46 + nameLength + directory.getUint16(offset + 30, true) + directory.getUint16(offset + 32, true);
    const localOffset = directory.getUint32(offset + 42, true);
    valid(next <= size && nameLength > 0 && nameLength <= 1024 && (flags & ~0x80e) === 0 && (method === 0 || method === 8)
      && directory.getUint16(offset + 34, true) === 0 && localOffset + 30 + packed <= start);
    const rawPath = decoder.decode(new Uint8Array(directory.buffer, offset + 46, nameLength));
    // Windows PowerShell Compress-Archive can emit Windows directory separators.
    const path = rawPath.replaceAll('\\', '/');
    const folder = path.endsWith('/');
    valid(!/[\\:%?#\x00-\x1f]/.test(path) && (folder ? path.slice(0, -1) : path).split('/').every(part => part && part !== '.' && part !== '..')
      && !paths.has(path) && (!folder || length === 0) && (method !== 0 || packed === length));
    paths.add(path);
    offset = next;
    total += length;
    valid(total <= byteLimit && length <= 40 * MiB);
    if (folder || !/\.(json|wav|png)$/i.test(path)) continue;
    const arrayBuffer = async () => {
      const local = new DataView(await file.slice(localOffset, localOffset + 30).arrayBuffer());
      const dataAt = localOffset + 30 + local.getUint16(26, true) + local.getUint16(28, true);
      valid(local.getUint32(0, true) === 0x04034b50 && local.getUint16(6, true) === flags && local.getUint16(8, true) === method
        && local.getUint16(26, true) === nameLength && dataAt + packed <= start);
      const localName = decoder.decode(await file.slice(localOffset + 30, localOffset + 30 + nameLength).arrayBuffer());
      valid(localName === rawPath);
      const payload = file.slice(dataAt, dataAt + packed);
      const result = method === 0 ? await payload.arrayBuffer() : await inflate(payload, length);
      valid(result.byteLength === length && fingerprint(result) === crc);
      return result;
    };
    items.push({ name: path.split('/').at(-1), webkitRelativePath: path, size: length, packed, arrayBuffer });
  }
  valid(offset === size);
  return items;
}

export function storedZip(files) {
  const content = [], directory = [];
  let offset = 0, directoryBytes = 0;
  for (const [path, bytes] of files) {
    const name = new TextEncoder().encode(path);
    const local = new DataView(new ArrayBuffer(30)), central = new DataView(new ArrayBuffer(46));
    local.setUint32(0, 0x04034b50, true);
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint32(42, offset, true);
    const crc = Number.parseInt(fingerprint(bytes), 16);
    for (const [header, index] of [[local, 4], [central, 6]]) {
      header.setUint16(index, 20, true);
      header.setUint16(index + 2, 0x800, true);
      header.setUint32(index + 10, crc, true);
      header.setUint32(index + 14, bytes.byteLength, true);
      header.setUint32(index + 18, bytes.byteLength, true);
      header.setUint16(index + 22, name.length, true);
    }
    content.push(local.buffer, name, bytes);
    directory.push(central.buffer, name);
    offset += 30 + name.length + bytes.byteLength;
    directoryBytes += 46 + name.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.size, true);
  end.setUint16(10, files.size, true);
  end.setUint32(12, directoryBytes, true);
  end.setUint32(16, offset, true);
  return new Blob([...content, ...directory, end.buffer], { type: 'application/zip' });
}

async function inflate(payload, length) {
  let decoder;
  try { decoder = new DecompressionStream('deflate-raw'); }
  catch { throw new Error('このブラウザでは圧縮ZIPを展開できません。展開した曲フォルダを選んでください。'); }
  const reader = payload.stream().pipeThrough(decoder).getReader();
  const result = new Uint8Array(length);
  let offset = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) { valid(offset === length); return result.buffer; }
      valid(value.length <= length - offset);
      result.set(value, offset);
      offset += value.length;
    }
  } finally { await reader.cancel(); }
}
