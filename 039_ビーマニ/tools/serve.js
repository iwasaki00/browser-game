import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const entry = 'phase0_rhythm_audio_test.html';
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

export function labServer() {
  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      const pathname = decodeURIComponent(url.pathname).replace(/^\/+/, '');
      const path = resolve(root, pathname || entry);
      const route = relative(root, path);
      const type = mime[extname(path)];
      if (!type || isAbsolute(route) || (route !== entry && !route.startsWith(`src${sep}`)) || !(await stat(path)).isFile()) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' });
      if (request.method === 'HEAD') response.end();
      else createReadStream(path).on('error', () => response.destroy()).pipe(response);
    } catch {
      response.writeHead(404).end();
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const host = process.env.LAB_HOST || '127.0.0.1';
  const port = Number(process.env.LAB_PORT || 8080);
  labServer().listen(port, host, () => console.log(`http://${host}:${port}/${entry}`));
}
