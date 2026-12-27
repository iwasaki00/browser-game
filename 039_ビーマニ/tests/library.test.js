import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { qualityZip } from '../player/demo.js';
import { parseCatalog, download, fetchSong } from '../player/library.js';
import { byteLimit } from '../player/zip.js';
import { labServer } from '../tools/serve.js';

const url = 'https://example.test/owner/game/songs/catalog.json';
const demo = { id: 'test', title: 'PLAY QUALITY DEMO', durationSeconds: 30, bpm: 120,
  noteCount: 86, difficulty: 'ふつう', version: 1, url: 'test/v1/song.zip' };
const parse = (...songs) => parseCatalog({version: 1, songs}, url);

test('catalog uses sibling data under a Pages subdirectory, including Japanese names', () => {
  const [entry] = parse({...demo,title:'試聴用ノート'});
  assert.equal(entry.title,'試聴用ノート');
  assert.equal(entry.url, 'https://example.test/owner/game/songs/test/v1/song.zip');
  assert.deepEqual(parse(), []);
});

test('catalog rejects unexpected versions, duplicate IDs and external or mismatched ZIP paths', () => {
  assert.throws(() => parseCatalog({version:2, songs:[]}, url), /バージョン/);
  assert.throws(() => parse(demo,demo),/2曲目/);
  for (const path of ['../test/v1/song.zip', '//example.test/a', 'https://other.test/', 'test/v2/song.zip'])
    assert.throws(() => parse({...demo,url:path}),/URL/);
});

test('local player exposes the catalog but blocks unapproved extensions, folders and source files', async t => {
  const server = labServer().listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => server.close());
  const root = 'http://127.0.0.1:' + server.address().port;
  const result = await fetch(root + '/songs/catalog.json');
  assert.equal(result.status,200);
  parseCatalog(await result.json(),result.url);
  assert.equal((await (await fetch(root + '/__rhythm_lab_launch')).json()).libraryVersion,1);
  for (const path of ['/songs/song.zip','/songs/test/v1/source.wav','/songs/song.json','/editor/README.md'])
    assert.equal((await fetch(root+path)).status,404);
});

async function fixture(t, handler) {
  const server=createServer(handler).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  return 'http://127.0.0.1:'+server.address().port;
}

const noop = () => {};
test('download handles 404, broken connection, damaged ZIP, excessive lengths and cancellation', async t => {
  const base = await fixture(t, (req,res) => {
    if (req.url==='/missing') return res.writeHead(404).end();
    if (req.url==='/network') return res.destroy();
    if (req.url==='/large') return res.writeHead(200,{'Content-Length':byteLimit+1}).write('x');
    if (req.url==='/stream') {
      res.write(Buffer.alloc(512*1024)); res.end(Buffer.alloc(512*1024+1)); return;
    }
    res.end('bad file');
  });
  const controller=new AbortController();
  const read=path=>fetchSong({...demo, url:base+path},controller.signal,noop,noop);
  await assert.rejects(read('/missing'),/404/);
  await assert.rejects(read('/network'),/通信/);
  await assert.rejects(read('/bad'),/ZIP/);
  await assert.rejects(read('/large'),/165 MiB/);
  await assert.rejects(download(base+'/stream',controller.signal),/1 MiB/);
  controller.abort();
  await assert.rejects(read('/abort'),{name:'AbortError'});
});

test('verified demo matches catalog, incorrect metadata fails and WAV import is cancellable', async t => {
  const bytes=Buffer.from(await qualityZip().arrayBuffer());
  const url=await fixture(t,(_,res)=>res.end(bytes));
  const controller=new AbortController();
  let checked=0, transferred=0;
  const song=await fetchSong({...demo,url},controller.signal,n=>transferred=n,()=>checked++);
  assert.equal(song.notes.length,86);
  assert.ok(checked>=6);
  assert.equal(transferred,bytes.length);
  await assert.rejects(fetchSong({...demo,url,noteCount:87},controller.signal,noop,noop),/一致/);
  await assert.rejects(fetchSong({...demo,url},controller.signal,noop,()=>controller.abort()),{name:'AbortError'});
});
