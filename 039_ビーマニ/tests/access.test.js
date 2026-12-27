import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { labServer, playerAddresses } from '../tools/serve.js';
import { publicPage } from '../player/access.js';

const mock = (address, port, listening = true) => ({ listening, address: () => ({ address, port, family:'IPv4' }) });
test('LAN advertises only listening private adapters with bound ports', () => {
  assert.deepEqual(playerAddresses([mock('192.168.5.4',9082),mock('10.4.5.2',7120),mock('172.20.3.5',80,false),
    mock('127.0.0.1',9082),mock('0.0.0.0',9082)]),['http://192.168.5.4:9082/player/','http://10.4.5.2:7120/player/']);
});
test('loopback service reports actual state, never exposes WAV or project files', async t => {
  const listeners=[];
  const server=labServer(listeners).listen(0,'127.0.0.1');
  listeners.push(server);
  await once(server,'listening');
  t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port;
  const read=async()=> (await fetch(base+'/player/access.json')).json();
  assert.deepEqual(await read(),{urls:[]});
  listeners.push(mock('10.2.3.4',server.address().port));
  assert.deepEqual(await read(),{urls:['http://10.2.3.4:'+server.address().port+'/player/']});
  for (const path of ['/editor/README.md','/_sample_wav/test.wav','/player/file.ralproj.json','/tools/serve.js'])
    assert.equal((await fetch(base+path)).status,404);
});
test('public URL excludes credentials, query and fragment; no localhost suggestion',()=>{
  assert.equal(publicPage('https://example.org/example/player/?token=test#tab'),'https://example.org/example/player/');
  for(const host of ['localhost','127.0.0.1','192.168.100.9','[::1]'])assert.equal(publicPage('http://'+host+'/player/'),null);
});
