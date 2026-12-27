import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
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

export function labServer(listeners = []) {
  return createServer(async (request, response) => {
    try {
      if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }
      const url = new URL(request.url, 'http://localhost');
      const pathname = decodeURIComponent(url.pathname).replace(/^\/+/, '');
      if (pathname === '__rhythm_lab_launch' && request.socket.remoteAddress === '127.0.0.1') {
        response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        response.end(request.method === 'HEAD' ? undefined : JSON.stringify({ app: 'rhythm-audio-lab', project: launchIdentity, pid: process.pid }));
        return;
      }
      if (pathname === 'player/access.json') {
        response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        response.end(request.method === 'HEAD' ? undefined : JSON.stringify({ urls: playerAddresses(listeners) }));
        return;
      }
      if (pathname === 'player') { response.writeHead(308, { Location: '/player/' }).end(); return; }
      const path = resolve(root, pathname === 'player/' ? 'player/index.html' : pathname || entry);
      const route = relative(root, path);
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

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.LAB_PORT || 8080);
  const route = process.argv.includes('--player') ? 'player/' : entry;
  const launcher = process.argv.includes('--launcher');
  const lan = !launcher && (process.argv.includes('--lan') || process.env.LAB_HOST === '0.0.0.0');
  const adapter = launcher ? null : process.argv.find(arg => arg.startsWith('--lan='))?.slice(6)
    ?? (process.env.LAB_HOST && !['0.0.0.0', '127.0.0.1', 'localhost'].includes(process.env.LAB_HOST) ? process.env.LAB_HOST : null);
  const local = Object.values(networkInterfaces()).flat().filter(item => item.family === 'IPv4' && !item.internal
    && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(item.address)).map(item => item.address);
  if (adapter && !local.includes(adapter)) throw new Error('現在のPCに割り当てられたプライベートIPv4アドレスを指定してください。');
  const hosts = new Set(['127.0.0.1', ...(adapter ? [adapter] : lan ? local : [])]);
  if (lan && hosts.size === 1) console.log('プライベートIPv4アドレスが見つからないため、localhostで待ち受けます。');
  const listeners = [];
  for (const host of hosts) {
    const server = labServer(listeners);
    listeners.push(server);
    server.on('error', error => { console.error(`${host} · ${error.message}`); process.exitCode = 1; });
    server.listen(port, host, () => console.log(`http://${host}:${server.address().port}/${host === '127.0.0.1' ? route : 'player/'}`));
  }
}
