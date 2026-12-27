import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('../', import.meta.url));
const projectPath = resolve(root);
const launchIdentity = createHash('sha256').update(process.platform === 'win32' ? projectPath.toLowerCase() : projectPath).digest('hex');
const entry = 'phase0_rhythm_audio_test.html';
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

export function playerAddresses(listeners) {
  const urls = new Set();
  for (const listener of listeners) {
    const socket = listener.address();
    if (listener.listening && socket?.family === 'IPv4' && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(socket.address))
      urls.add('http://' + socket.address + ':' + socket.port + '/player/');
  }
  return [...urls];
}

export function accessInfo(listeners, requested = false) {
  const urls = playerAddresses(listeners);
  return { mode: urls.length ? 'lan' : requested ? 'unavailable' : 'local', urls };
}

export function labServer(listeners = [], requested = false) {
  return createServer(async (request, response) => {
    try {
      if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }
      const url = new URL(request.url, 'http://localhost');
      const pathname = decodeURIComponent(url.pathname).replace(/^\/+/, '');
      if (pathname === '__rhythm_lab_launch' && request.socket.remoteAddress === '127.0.0.1') {
        response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        response.end(request.method === 'HEAD' ? undefined : JSON.stringify({ app: 'rhythm-audio-lab', project: launchIdentity, pid: process.pid, accessVersion: 1, libraryVersion: 1, mode: accessInfo(listeners, requested).mode }));
        return;
      }
      if (pathname === 'player/access.json') {
        response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        response.end(request.method === 'HEAD' ? undefined : JSON.stringify(accessInfo(listeners, requested)));
        return;
      }
      if (pathname === 'player') { response.writeHead(308, { Location: '/player/' }).end(); return; }
      const path = resolve(root, pathname === 'player/' ? 'player/index.html' : pathname || entry);
      const route = relative(root, path);
      // Only catalog entries and versioned song archives are public. Never serve
      // raw sources, projects, temp files or symlinks to other directories.
      const songRoute = route.split(sep).join('/');
      const catalog = songRoute === 'songs/catalog.json';
      if (catalog || /^songs\/[a-z0-9][a-z0-9_-]{0,63}\/v[1-9]\d{0,9}\/song\.zip$/.test(songRoute)) {
        const file = await stat(path);
        if (!file.isFile() || relative(await realpath(root), await realpath(path)) !== route) {
          response.writeHead(404).end();
          return;
        }
        response.writeHead(200, { 'Content-Type': catalog ? 'application/json; charset=utf-8' : 'application/zip',
          'Content-Length': file.size, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        if (request.method === 'HEAD') response.end();
        else createReadStream(path).on('error', () => response.destroy()).pipe(response);
        return;
      }
      const type = mime[extname(path)];
      if ((request.socket.remoteAddress !== '127.0.0.1' && !route.startsWith(`player${sep}`)) || !type || isAbsolute(route) || (route !== entry && !route.startsWith(`src${sep}`) && !route.startsWith(`player${sep}`)) || !(await stat(path)).isFile()) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      if (request.method === 'HEAD') response.end();
      else createReadStream(path).on('error', () => response.destroy()).pipe(response);
    } catch {
      response.writeHead(404).end();
    }
  });
}

async function portConflict(port) {
  const prefix = `ポート ${port} は使用中です。`;
  try {
    const response = await fetch(`http://127.0.0.1:${port}/__rhythm_lab_launch`, {
      signal: AbortSignal.timeout(1200), redirect:'error'
    });
    const data = await response.json();
    if (data.app === 'rhythm-audio-lab' && data.project === launchIdentity) {
      if (data.mode === 'lan') return prefix + ' このプロジェクトは既にLAN起動中です。PCの「iPhoneから遊ぶ」でURLを確認してください。';
      return prefix + (data.accessVersion === 1 ? ' PC専用モードです。' : ' 旧サーバーが起動しています。')
        + '「ゲームサーバーを停止.cmd」または起動した端末のCtrl+Cで停止してから再実行してください。';
    }
  } catch { /* An occupied port need not speak HTTP. */ }
  return prefix + ' 別のサーバーを確認するか、環境変数 LAB_PORT に空いている番号を指定してください。';
}

async function start() {
  const port = Number(process.env.LAB_PORT || 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('LAB_PORT は 1～65535 の整数を指定してください。');
  const route = process.argv.includes('--player') ? 'player/' : entry;
  const launcher = process.argv.includes('--launcher');
  const adapter = !launcher && process.argv.find(arg => arg.startsWith('--lan='))?.slice(6);
  const lan = !launcher && (process.argv.includes('--lan') || Boolean(adapter));
  if (lan) console.log('信頼できるLANでのみ使用してください。停止は Ctrl+C です。');
  const local = lan ? Object.values(networkInterfaces()).flat().filter(item => item.family === 'IPv4' && !item.internal
    && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(item.address)).map(item => item.address) : [];
  if (adapter && !local.includes(adapter)) throw new Error('現在のPCに割り当てられたプライベートIPv4アドレスを指定してください。');
  const listeners = [];
  function bind(host) {
    const server = labServer(listeners, lan);
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        server.off('error', reject);
        server.on('error', error => console.error(host, error.message));
        listeners.push(server);
        resolve();
      });
    });
  }
  // Reserve the PC endpoint first. Never create a split service on an occupied port.
  try { await bind('127.0.0.1'); }
  catch (error) {
    if (error.code === 'EADDRINUSE') throw new Error(await portConflict(port));
    throw error;
  }
  for (const host of new Set(adapter ? [adapter] : local)) {
    try { await bind(host); }
    catch (error) { console.error(`LAN待受失敗 ${host} ポート ${port} · ${error.message}`); }
  }
  const {urls} = accessInfo(listeners, lan);
  if (lan && local.length && !urls.length) {
    for (const server of listeners) server.close();
    throw new Error('LANの待受に失敗しました。上のエラーとポート番号を確認してください。');
  }
  if (lan && !local.length) console.warn('利用可能なWi-Fi／LANアドレスが見つかりません。PC専用で起動します。接続後に再起動してください。');
  console.log(`PC用 http://127.0.0.1:${port}/${route}`);
  for (const url of urls) console.log('iPhone Safari用（待受中・疎通未確認） ' + url);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  start().catch(error => { console.error('起動失敗 · ' + error.message); process.exitCode = 1; });
}
