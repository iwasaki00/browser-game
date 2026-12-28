import { importSong } from './song.js';
import { zipFiles, byteLimit } from './zip.js';

const MiB = 1024 * 1024;

export function parseCatalog(doc, catalogUrl) {
  if (doc?.version !== 1) throw new Error('公開曲一覧のバージョンに対応していません。');
  if (!Array.isArray(doc.songs)) throw new Error('公開曲一覧の形式が正しくありません。');
  const ids = new Set();
  return doc.songs.map((item, index) => {
    const { id, title, durationSeconds, bpm, difficulty, version, noteCount, url } = item ?? {};
    if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id) || ids.has(id)
        || typeof title !== 'string' || !title.trim() || title.length > 200
        || typeof difficulty !== 'string' || !difficulty.trim() || difficulty.length > 64
        || !Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 300
        || bpm !== null && (!Number.isFinite(bpm) || bpm < 1 || bpm > 999)
        || !Number.isInteger(noteCount) || noteCount < 1 || noteCount > 2000
        || !Number.isInteger(version) || version < 1 || version > 2147483647
        || url !== id + '/v' + version + '/song.zip') {
      throw new Error(`公開曲一覧の${index + 1}曲目を確認してください。曲ID・公開バージョン・URL・曲情報が不正です。`);
    }
    ids.add(id);
    return { id, title, durationSeconds, bpm, difficulty, version, noteCount, url: new URL(url, catalogUrl).href };
  });
}

// Count decoded bytes even if Content-Length was omitted or the host applied compression.
// Pipe into a Blob once. zipFiles uses Blob slices, including for lazy v3 background chunks.
export async function download(url, signal, progress) {
  const limit = progress ? byteLimit : MiB;
  const what = progress ? '曲ZIP' : '公開曲一覧';
  const tooLarge = new Error(`${what}の上限 ${limit / MiB} MiB を超えています。`);
  let received = 0;
  try {
    const response = await fetch(url, { signal, redirect: 'error', mode: 'same-origin', cache: 'no-cache' });
    if (!response.ok) throw new Error(response.status === 404
      ? `${what}が見つかりません（404）。公開先とファイル名を確認してください。`
      : `${what}を取得できません（HTTP ${response.status}）。`);
    const total = response.headers.has('content-encoding') ? 0 : Number(response.headers.get('content-length'));
    if (total > limit) {
      await response.body?.cancel();
      throw tooLarge;
    }
    if (!response.body) throw new Error(`${what}が空です。`);
    const counted = response.body.pipeThrough(new TransformStream({
      transform(chunk, controller) {
        received += chunk.byteLength;
        if (received > limit) throw tooLarge;
        progress?.(received, total);
        controller.enqueue(chunk);
      }
    }));
    return await new Response(counted).blob();
  } catch (error) {
    if (!signal.aborted && error instanceof TypeError)
      throw new Error(`${what}の通信に失敗しました。接続を確認して、もう一度お試しください。`);
    throw error;
  }
}

export async function importZip(file, progress) {
  try { return await importSong(await zipFiles(file), progress); }
  catch (error) {
    if (error.name === 'AbortError') throw error;
    const detail = error instanceof TypeError ? 'ZIPを展開できません。ファイルが壊れている可能性があります。' : error.message;
    throw new Error(detail + ' ZIPと展開後は各165 MiB、1項目40 MiB、最大2,200項目です。');
  }
}

export async function fetchSong(entry, signal, progress, check) {
  const file = await download(entry.url, signal, progress);
  signal.throwIfAborted();
  const song = await importZip(file, (index, count) => {
    signal.throwIfAborted();
    check(index, count);
  });
  signal.throwIfAborted();
  if (song.title !== entry.title || song.notes.length !== entry.noteCount
      || Math.abs(song.duration / song.rate - entry.durationSeconds) > .001
      || entry.bpm !== null && Math.abs(song.bpm - entry.bpm) > .01
      || song.difficulty && song.difficulty !== entry.difficulty) {
    throw new Error('曲ZIPと公開曲一覧の情報が一致しません。一覧を更新して公開バージョンを確認してください。');
  }
  song.release = entry;
  song.difficulty ??= entry.difficulty;
  return song;
}

export function mountLibrary(select) {
  const $ = id => document.getElementById(id);
  const list = $('library-list'), info = $('library-info'), update = $('library-update');
  const meter = $('library-meter'), cancel = $('library-cancel');
  let active, selectedUrl;
  function markRow(row) {
    const selected = row.dataset.url === selectedUrl;
    row.setAttribute('aria-pressed', String(selected));
    row.querySelector('b').textContent = selected ? '選択中' : '選ぶ';
  }
  async function refresh() {
    update.disabled = true;
    list.replaceChildren();
    info.textContent = '公開曲一覧を読み込んでいます…';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const url = new URL('../songs/catalog.json', import.meta.url);
      const data = await download(url, controller.signal);
      const songs = parseCatalog(JSON.parse(await data.text()), url);
      info.textContent = songs.length ? '' : '公開曲はまだありません。編集ツールで公開用データを作り、songs に配置してください。';
      for (const [index, entry] of songs.entries()) {
        const row = document.createElement('button');
        row.className = 'library-row';
        const number = document.createElement('span');
        number.textContent = String(index + 1).padStart(2, '0');
        const name = document.createElement('strong');
        name.textContent = entry.title;
        const detail = document.createElement('span');
        const seconds = Math.round(entry.durationSeconds);
        const time = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
        detail.textContent = [time, 'BPM ' + (entry.bpm ?? '—'), entry.noteCount + ' ノート', entry.difficulty].join(' · ');
        const action = document.createElement('b');
        action.textContent = '選ぶ';
        row.append(number, name, detail, action);
        row.dataset.url = entry.url;
        markRow(row);
        row.onclick = () => select(entry);
        list.append(row);
      }
    } catch (error) {
      info.textContent = controller.signal.aborted ? '公開曲一覧の応答がありません。再読み込みしてください。'
        : error instanceof SyntaxError ? '公開曲一覧のJSONを読み込めません。' : error.message;
    } finally {
      clearTimeout(timeout);
      update.disabled = false;
    }
  }
  update.onclick = refresh;
  refresh();
  return {
    markSelected(entry) {
      selectedUrl = entry?.url;
      for (const row of list.children) markRow(row);
      if (!entry && !active && list.children.length) info.textContent = '';
    },
    begin(entry, controller) {
      active = controller;
      meter.removeAttribute('value');
      meter.hidden = cancel.hidden = false;
      update.disabled = true;
      cancel.onclick = () => controller.abort();
      for (const row of list.children) row.disabled = true;
      info.textContent = entry.title + ' を読み込み中…';
    },
    progress(received, total) {
      if (total > 0) meter.value = received / total;
      info.textContent = '曲ZIPを受信中　' + (total > 0 ? Math.floor(100 * received / total) + '%　' : '')
        + (received / MiB).toFixed(1) + ' MiB';
    },
    check(index, count) {
      meter.value = index / count;
      info.textContent = `WAVを確認中　${index + 1} / ${count}`;
    },
    finish(message) {
      if (!active) return;
      active = cancel.onclick = null;
      meter.hidden = cancel.hidden = true;
      update.disabled = false;
      for (const row of list.children) row.disabled = false;
      info.textContent = message;
    }
  };
}
