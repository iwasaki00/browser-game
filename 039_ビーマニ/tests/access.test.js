import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { accessInfo, labServer, playerAddresses } from '../tools/serve.js';
import { parseAccess, publicPage } from '../player/access.js';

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
  assert.deepEqual(await read(),{mode:"local",urls:[]});
  listeners.push(mock('10.2.3.4',server.address().port));
  assert.deepEqual(await read(),{mode:"lan",urls:['http://10.2.3.4:'+server.address().port+'/player/']});
  for (const path of ['/editor/README.md','/_sample_wav/test.wav','/player/file.ralproj.json','/tools/serve.js'])
    assert.equal((await fetch(base+path)).status,404);
});
test('no usable private NIC is distinct from loopback-only launch',()=>{
  const none=[mock('127.0.0.1',8080)];
  assert.equal(parseAccess(accessInfo(none,true)).mode,'unavailable');
  assert.equal(parseAccess(accessInfo(none,false)).mode,'local');
  const data=accessInfo([mock('192.168.1.1',80),mock('10.0.0.2',8100)],true);
  assert.deepEqual(parseAccess(data).urls,['http://192.168.1.1:80/player/','http://10.0.0.2:8100/player/']);
});
test('reject old API, inconsistent state and unbound targets',()=>{
  for (const data of [{urls:[]},{mode:'lan',urls:[]},{mode:'local',urls:['http://10.0.0.1:8080/player/']},
    {mode:'lan',urls:['http://127.0.0.1:8080/player/']},{mode:'lan',urls:['http://10.1.2.3:0/player/']}])
    assert.throws(()=>parseAccess(data));
});
test('public URL excludes credentials, query and fragment; no localhost suggestion',()=>{
  assert.equal(publicPage('https://example.org/example/player/?token=test#tab'),'https://example.org/example/player/');
  for(const host of ['localhost','127.0.0.1','192.168.100.9','[::1]'])assert.equal(publicPage('http://'+host+'/player/'),null);
});

test('Windows launcher refuses stale server even when project id matches', {skip:process.platform!=='win32'},async t=>{
  const project=createHash('sha256').update(resolve('.').toLowerCase()).digest('hex');
  const stale=createServer((req,res)=>{
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify({app:'rhythm-audio-lab',project,pid:process.pid,accessVersion:1}));
  }).listen(0,'127.0.0.1');
  t.after(()=>stale.close());
  await once(stale,'listening');
  const env={...process.env,LAB_PORT:String(stale.address().port)};
  const child=spawn('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-Command',
    "[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); & ./tools/launch.ps1 -Mode Player -NoBrowser;exit $LASTEXITCODE"],
    {env,windowsHide:true});
  let log='';
  child.stdout.setEncoding('utf8').on('data',s=>{log+=s;});
  const [code]=await once(child,'close');
  assert.equal(code,1,log);
  assert.match(log,/旧版のゲームサーバー/);
});
