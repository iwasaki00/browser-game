import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { zipFiles } from '../player/zip.js';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { qualityFiles } from '../player/demo.js';
import { storedZip } from '../player/zip.js';
import { parseCatalog } from '../player/library.js';

// Serve only a test catalog and ZIP below a static Pages-style prefix.
// Deliberately omit access.json and server-specific routing.
async function sample(fixture) {
  if (fixture) {
    const catalog = JSON.parse(await readFile(resolve(fixture,'catalog.json'),'utf8'));
    parseCatalog(catalog,'http://localhost/songs/catalog.json');
    return { catalog, bytes:await readFile(resolve(fixture,catalog.songs[0].url)) };
  }
  const files = qualityFiles();
  const doc = JSON.parse(new TextDecoder().decode(files.get('song.json')));
  doc.title = '音色チェック';
  files.set('song.json',new TextEncoder().encode(JSON.stringify(doc)).buffer);
  return {
    catalog:{version:1,songs:[{id:'demo',url:'demo/v1/song.zip',version:1,title:doc.title,bpm:doc.bpm,
      durationSeconds:doc.durationSamples/doc.sampleRate,noteCount:doc.notes.length,difficulty:'ふつう'}]},
    bytes:Buffer.from(await storedZip(files).arrayBuffer())
  };
}

export async function checkLibrary({send,evaluate,click,wait,name,url,fixture}) {
  const dir='reports/v0.9.7.2';
  await mkdir(dir,{recursive:true});
  const {catalog,bytes}=await sample(fixture);
  const track=catalog.songs[0], prefix='/example/日本語/';
  const file=prefix+'songs/'+track.url;
  let calls=0, fail, hold;
  const server=createServer(async (req,res)=>{
    const path=decodeURIComponent(req.url);
    if (path===prefix+'songs/catalog.json') {
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-cache'});
      return res.end(JSON.stringify(catalog));
    }
    if (path===file) {
      calls++;
      if (fail==='404') return res.writeHead(404).end();
      if (fail==='broken') return res.end('broken');
      if (fail==='offline') return res.destroy();
      res.writeHead(200,{'Content-Type':'application/zip','Content-Length':bytes.length,'Cache-Control':'no-store'});
      if (hold) {
        const middle=Math.floor(bytes.length*.44);
        res.write(bytes.subarray(0,middle));
        hold=()=>res.end(bytes.subarray(middle));
      } else res.end(bytes);
      return;
    }
    const asset=path.slice(prefix.length);
    if (!path.startsWith(prefix) || !/^player\/(?:[a-z-]+\.(?:js|css))?$/.test(asset)) return res.writeHead(404).end();
    const response=await fetch(new URL(asset,url));
    res.writeHead(response.status,{'Content-Type':response.headers.get('content-type') || 'text/plain'});
    res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  await once(server,'listening');
  const address='http://127.0.0.1:'+server.address().port+prefix+'player/';
  async function size(width,height,mobile){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:mobile?2:1,mobile});
    await send('Emulation.setTouchEmulationEnabled',{enabled:mobile});
    await delay(140);
    assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true);
  }
  async function shot(id) {
    const {data}=await send('Page.captureScreenshot',{format:'png'});
    await writeFile(dir+'/'+name+'-'+id+'.png',Buffer.from(data,'base64'));
  }
  async function touch(selector){
    if(await evaluate('document.hidden')){
      console.log(name,'restore foreground before',selector);
      await send('Page.bringToFront');
      await wait('!document.hidden','foreground touch');
    }
    const point=await evaluate(`(()=>{const e=document.querySelector('${selector}');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return{x:r.left+r.width*.5,y:r.top+r.height*.5}})()`);
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await delay(100);
  }
  const selected='.library-row';
  try {
    await send('Page.navigate',{url:address});
    await wait('document.querySelector(".library-row")!==null','公開曲一覧');
    await size(1366,768,false);
    assert.equal(await evaluate('document.querySelector(".library-row strong").textContent'),track.title);
    assert.equal(calls,0);
    await shot('library');
    await size(320,568,true);
    await size(390,844,true);
    await shot('mobile-library');
    for(const [error,expected] of [['404','404'],['broken','ZIPが不正'],['offline','通信']]) {
      fail=error;
      await click(selected);
      await wait('document.querySelector("#library-info").textContent.includes("'+expected+'")',error);
      assert.ok(await evaluate('document.querySelector("#play").disabled'));
    }
    fail=null;
    hold=true;
    await click(selected);
    await wait('document.querySelector("#library-meter").value>0','download');
    await click('#library-cancel');
    await wait('document.querySelector("#library-info").textContent.includes("キャンセル")','cancel');
    assert.ok(await evaluate('document.querySelector("#play").disabled'));
    await size(390,844,true);

    hold=true;
    await touch(selected);
    await wait('document.querySelector("#library-meter").value>0','touch to download');
    await shot('loading');
    hold();
    hold=false;
    await wait('!document.querySelector("#play").disabled','play enabled');
    assert.ok((await evaluate('document.querySelector("#song").textContent')).includes(track.title));
    const downloaded=calls;
    await touch(selected);
    await wait('!document.querySelector("#play").disabled','cache');
    assert.equal(calls,downloaded);
    await shot('ready');

    await send("Page.bringToFront");
    await wait("!document.hidden","visible player");
    await touch('#play');
    await wait('document.body.dataset.state==="playing"','touch to start');
    await wait('Number(document.querySelector("#position").dataset.frame)>21600','audio clock');
    await touch('.pad');
    await shot('play');
    assert.ok(names.includes(await evaluate('document.querySelector("#stage canvas").dataset.scene')));
    const points=await evaluate('[...document.querySelectorAll(".pad")].map((e,id)=>{const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,id:id+1}})');
    assert.equal(points.length,6);
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points});
    points[5].y-=30;
    await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points});
    await wait('document.querySelectorAll(".pad[data-active=true]").length===6','six simultaneous inputs');
    await shot('pressed');
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await wait('!document.querySelector(".pad[data-active=true]")','released');
    await touch('#pause');
    await wait('document.body.dataset.state==="paused"','pause');
    await touch('#play');
    await wait('document.body.dataset.state==="playing"','resume');
    for (const [w,h] of [[375,812],[320,568],[1920,1080],[1366,768]]) {
      await size(w,h,w<600);
      assert.ok(await evaluate('document.querySelector("#pads").getBoundingClientRect().bottom<=innerHeight && document.querySelector("#highway").clientHeight>200'));
      await shot('deck-'+w);
    }
    await send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyA',key:'a'});
    await wait('document.querySelector(".pad").dataset.active==="true"','keyboard press');
    await shot('pc-play');
    await send('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyA',key:'a'});
    await wait('document.querySelector(".pad").dataset.active==="false"','keyboard release');
    // A fresh headless Edge profile may move this tab into the background.
    // Only recover a verified visibility interruption, using the normal resume button.
    let resumes = 0;
    for(let i=0; i<=track.durationSeconds + 2; i+=.5) {
      if (resumes < 4 && await evaluate('document.hidden && document.body.dataset.state==="interrupted"')) {
        console.log(name, 'hidden / interrupted at frame', await evaluate('document.querySelector("#position").dataset.frame'));
        await send('Page.bringToFront');
        await wait('!document.hidden', 'visible after interruption');
        await click('#play');
        await wait('["playing","ended"].includes(document.body.dataset.state)', 'resume after tab activation');
        resumes++;
      }
      if(await evaluate('document.body.dataset.page==="results"')) break;
      await delay(500);
    }
    const state = await evaluate('({page:document.body.dataset.page, state:document.body.dataset.state, visible:document.visibilityState, frame:document.querySelector("#position").dataset.frame, message:document.querySelector("#feedback").textContent})');
    console.log(name, 'end check', JSON.stringify(state));
    if (state.state === 'interrupted' || state.state === 'paused') {
      await shot('interruption');
      assert.fail('演奏が中断されました ' + JSON.stringify(state));
    }
    await wait('document.body.dataset.page==="results"','results');
    assert.ok(await evaluate('!document.querySelector("#save-log").disabled'));
    await shot('results');
    await send('Page.bringToFront');
    await size(390,844,true);
    await shot('mobile-results');
    await touch('#retry');
    await wait('document.body.dataset.state==="playing"','retry');
    await touch('#pause');
    await touch('#stop');
    await wait('document.body.dataset.page==="home"','back to library');
    assert.ok(await evaluate('document.querySelector(".library-row").getAttribute("aria-pressed")==="true"'));
    assert.ok(await evaluate('["zip","folder"].every(id=>document.getElementById(id).getBoundingClientRect().height>=44)'));
    if(track.id==="demo-ja") await collectionTest({send,evaluate,wait,shot,touch,name,dir});
    if(track.id==="demo-ja") await stageTest({send,evaluate,wait,shot,size,touch,name,dir,bytes});
    console.log(name,JSON.stringify(track),'no prefetch; 404 / bad ZIP / offline / cancel; verified reuse; touch, play, result and log button OK');
  } finally {
    server.close();
    server.closeAllConnections();
  }
}
// Build a test-only ZIP from the local demo without changing the catalog or audio.
async function stageTest({send,evaluate,wait,shot,size,touch,name,dir,bytes}) {
  const tmp=await mkdtemp(join(tmpdir(),'ral-stage-'));
  const files=new Map();
  for(const f of await zipFiles(new Blob([bytes]))) files.set(f.webkitRelativePath,await f.arrayBuffer());
  const art={version:1, scenes:[{time:0,image:'visuals/day.png'},{time:1.5,image:'visuals/night.png'}],
    judgments:{bad:'visuals/bad.png',miss:'visuals/miss.png',durationMs:300}};
  files.set('visuals.json',Buffer.from(JSON.stringify(art)));
  function artwork(index) {
    const c=document.createElement('canvas'); c.width=960; c.height=240;
    const p=c.getContext('2d'), color=['#44fcff','#bc93ff','#ffab31','#ff5670'][index];
    const bg=p.createLinearGradient(0,0,0,240);
    bg.addColorStop(0,'#060c28');bg.addColorStop(1,color);
    p.fillStyle=bg;p.fillRect(0,0,960,240);
    p.fillStyle=color;p.beginPath();p.arc(480,134,102,0,Math.PI*2);p.fill();
    p.fillStyle='#11182f';
    for(let x=0;x<960;x+=24) {
      const y=181-((x*13+index*7)%103)*Math.abs(x-480)/450;
      p.fillRect(x,y,23,240-y);
      p.fillStyle=color;
      for(let j=y+10;j<205;j+=13) p.fillRect(x+6,j,5,4);
      p.fillStyle='#11182f';
    }
    p.font='italic 900 62px sans-serif';p.textAlign='center';
    p.fillText(['RISE','DUSK','BAD','MISS'][index],480,137);
    return c.toDataURL().split(',')[1];
  }
  for(const [i,key] of ['day','night','bad','miss'].entries()){
    files.set('visuals/'+key+'.png',Buffer.from(await evaluate('('+artwork+')('+i+')'),'base64'));
  }
  const path=join(tmp,'visual.zip');
  await writeFile(path,Buffer.from(await storedZip(files).arrayBuffer()));
  const {root}=await send('DOM.getDocument');
  const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#zip'});
  await send('DOM.setFileInputFiles',{nodeId,files:[path]});
  await wait('!document.querySelector("#play").disabled && !document.querySelector(".library-row[aria-pressed=true]")','local ZIP');
  await touch('#play');
  const scene='document.querySelector("#stage canvas").dataset.scene';
  await wait(scene+'==="visuals/day.png"','first scene');
  await shot('day');
  await wait(scene+'==="visuals/miss.png"','miss scene');
  await send('Page.bringToFront');
  await send('Runtime.evaluate',{expression:'document.querySelector("#pause").click()'});
  await shot('miss');
  await delay(400);
  assert.equal(await evaluate(scene),'visuals/miss.png');
  await touch('#play');
  await wait('document.body.dataset.state==="playing"','art resume');
  const seen=new Set();
  for(let step=0;step<60;step++){
    const state=await evaluate('({scene:'+scene+',frame:document.querySelector("#position").dataset.frame,state:document.body.dataset.state,hidden:document.hidden})');
    if (!seen.has(state.scene) || state.state!=='playing') console.log(name,state);
    seen.add(state.scene);
    if(state.scene==='visuals/night.png') break;
    if (state.state==='interrupted' && state.hidden) {
      await send('Page.bringToFront');
      await wait('!document.hidden','foreground');
      await touch('#play');
    }
    await delay(32);
  }
  await wait(scene+'==="visuals/night.png"','second scene');
  await shot('night');
  const scratch=await evaluate('(()=>{const r=document.querySelector(".platter").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,id:1}})()');
  const move=(type,dx)=>send('Input.dispatchTouchEvent',{type,touchPoints:dx==null?[]:[{...scratch,x:scratch.x+dx}]});
  await move('touchStart',0);
  await move('touchMove',-100);
  await wait('document.querySelector(".platter").style.transform.includes("-") && document.querySelectorAll(".pad[data-active=true]").length===1 && document.querySelector(".pad:last-child").dataset.active==="true"','locked scratch');
  await move('touchMove',26);
  await wait('!document.querySelector(".platter").style.transform.includes("-")','reverse rotation');
  await move('touchCancel');
  await wait('!document.querySelector(".pad[data-active=true]")','cancel');
  if(name==='Chrome' && process.env.LAB_RECORD_STAGE==='1'){
    await touch('#pause');
    await touch('#retry');
    // The first demo note is at 500ms. Trigger a real BAD via the keyboard handler.
    await evaluate(`new Promise((resolve,reject)=>{
      const limit=performance.now()+3000;
      function attempt(){
        if(performance.now()>limit) return reject(Error('BAD timing'));
        if(Number(document.querySelector('#position').dataset.frame)<.382*48000) return requestAnimationFrame(attempt);
        for(const type of ['keydown','keyup']) document.dispatchEvent(new KeyboardEvent(type,{key:'a',code:'KeyA'}));
        resolve(true);
      }
      attempt();
    })`);
    await wait(scene+'==="visuals/bad.png"','early KEY1');
    await shot('bad');
    await touch('#pause');
    await touch('#retry');
    await wait(scene+'==="visuals/day.png"','retry clears cue');
    const begin=Date.now();
    let n=0;
    while(Date.now()-begin<5700 && await evaluate('document.body.dataset.state==="playing"')){
      if(n%14===0) await move('touchStart',0);
      if(n%14>0 && n%14<9) await move('touchMove',Math.sin(n%14*.66)*37);
      if(n%14===9) await move('touchEnd');
      const {data}=await send('Page.captureScreenshot',{format:'jpeg',quality:86});
      await writeFile(join(tmp,n+'.jpg'),Buffer.from(data,'base64'));
      n++;
    }
    if(n) {
      const rate=n*1000/(Date.now()-begin);
      execFileSync('ffmpeg',['-loglevel','error','-y','-framerate',String(rate),'-i',join(tmp,'%d.jpg'),'-pix_fmt','yuv420p','-c:v','libx264','-movflags','+faststart',join(dir,'controller.mp4')]);
      console.log('video',n,rate);
    }
  }
  console.log(name,'visual ZIP, scene progression, miss, swipe reversal and cancel OK');
}

import { names } from "../player/collection.js";
async function collectionTest({send,evaluate,wait,shot,touch,name,dir}) {
  const scene='document.querySelector("#stage canvas").dataset.scene';
  const settings=async(field,value)=>evaluate(`(()=>{
    const s=document.querySelector('#visual-options select[name="${field}"]');
    s.value="${value}";s.dispatchEvent(new Event("change"));
    return localStorage.getItem('ral.stage.'+s.name);
  })()`);
  await touch('[data-open=prefs]');
  await touch('#visual-options summary');
  await shot('settings');
  assert.equal(await settings('beats','8'),'8');
  await touch('#prefs button.close-dialog');
  const atlas=await evaluate(`(async()=>{
    const {names,paintScene}=await import('./collection.js');
    const grid=document.createElement('canvas');grid.width=1600;grid.height=1390;
    const g=grid.getContext('2d');g.fillStyle='#050d19';g.fillRect(0,0,1600,1390);
    const c=document.createElement('canvas');c.width=800;c.height=240;
    const ctx=c.getContext('2d');
    const times=[];
    for(let i=0;i<10;i++){
      const x=i%2*800,y=Math.floor(i/2)*278;
      const start=performance.now();
      paintScene(ctx,i,.33,'',0);
      times.push(performance.now()-start);
      const before=c.toDataURL();
      paintScene(ctx,i,.7,'',0);
      if(c.toDataURL()===before) throw Error(names[i]+' did not move');
      g.drawImage(c,x+4,y,792,238);
      g.fillStyle='#93faff';g.font='bold 21px monospace';g.fillText(names[i],x+16,y+265);
    }
    return {png:grid.toDataURL().split(',')[1],times};
  })()`);
  await writeFile(dir+'/'+name+'-collection.png',Buffer.from(atlas.png,'base64'));
  const metrics={firstDrawMs:atlas.times};
  for(const state of ['off','on']){
    await settings('display',state);
    await send('Page.bringToFront');
    await touch('#play');
    await wait('document.body.dataset.state==="playing"','benchmark');
    assert.equal(await evaluate('!!document.querySelector("#stage").offsetHeight'),state==='on');
    metrics[state]=await evaluate(`new Promise(resolve=>{
      const times=[],canvas=document.querySelector('#stage canvas');
      let prior,first,scene,change;
      function measure(now){
        if(!first) first=now;
        if(prior) times.push(now-prior);
        if(scene && scene!==canvas.dataset.scene) change=now-prior;
        scene=canvas.dataset.scene;
        prior=now;
        if(now-first<4450) requestAnimationFrame(measure);
        else resolve({fps:times.length*1000/(now-first),meanMs:(now-first)/times.length,p95Ms:times.sort((a,b)=>a-b)[Math.floor(times.length*.95)],change,playing:document.body.dataset.state});
      }
      requestAnimationFrame(measure);
    })`);
    metrics[state].heap=(await send('Runtime.getHeapUsage')).usedSize;
    assert.equal(metrics[state].playing,'playing');
    if(state==='on') assert.ok(metrics[state].change);
    await touch('#pause');
    await touch('#stop');
  }
  console.log(name,JSON.stringify(metrics));
  await writeFile(dir+'/'+name+'-performance.json',JSON.stringify(metrics,null,2));
  if(name==='Chrome' && process.env.LAB_RECORD_AUTO==='1'){
    const tmp=await mkdtemp(join(tmpdir(),'ral-auto-'));
    await touch('#play');
    await wait('document.body.dataset.state==="playing"','record');
    const before=await evaluate(scene);
    await evaluate(`new Promise(resolve=>{
      function attempt(){
        if(Number(document.querySelector('#position').dataset.frame)<.384*48000) return requestAnimationFrame(attempt);
        for(const type of ['keydown','keyup']) document.dispatchEvent(new KeyboardEvent(type,{key:'a',code:'KeyA'}));
        resolve(true);
      } attempt();
    })`);
    await wait('document.querySelector("#stage canvas").dataset.reaction==="bad"','auto BAD');
    await shot('auto-bad');
    await wait('document.querySelector("#stage canvas").dataset.reaction==="miss"','auto MISS');
    await shot('auto-miss');
    await touch('#pause');
    await touch('#retry');
    await wait('document.body.dataset.state==="playing"','record restart');
    assert.equal(await evaluate(scene),before);
    let n=0;
    const start=Date.now();
    while(Date.now()-start<6800 && await evaluate('document.body.dataset.state==="playing"')){
      const {data}=await send('Page.captureScreenshot',{format:'jpeg',quality:86});
      await writeFile(join(tmp,n+'.jpg'),Buffer.from(data,'base64'));n++;
    }
    assert.notEqual(await evaluate(scene),before);
    const fps=n*1000/(Date.now()-start);
    await touch('#pause');await touch('#stop');
    execFileSync('ffmpeg',['-loglevel','error','-y','-framerate',String(fps),'-i',join(tmp,'%d.jpg'),'-pix_fmt','yuv420p','-c:v','libx264','-movflags','+faststart',join(dir,'auto.mp4')]);
  }
  await settings('beats','16');
}
