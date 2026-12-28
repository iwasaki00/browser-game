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
  const dir='reports/v0.9.7.0';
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
    await size(1366,768,false);
    await send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyA',key:'a'});
    await wait('document.querySelector(".pad").dataset.active==="true"','keyboard press');
    await shot('pc-play');
    await send('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyA',key:'a'});
    await wait('document.querySelector(".pad").dataset.active==="false"','keyboard release');
    // A fresh headless Edge profile may move this tab into the background.
    // Only recover a verified visibility interruption, using the normal resume button.
    let resumed = false;
    for(let i=0; i<=track.durationSeconds + 2; i+=.5) {
      if (!resumed && await evaluate('document.hidden && document.body.dataset.state==="interrupted"')) {
        console.log(name, 'hidden / interrupted at frame', await evaluate('document.querySelector("#position").dataset.frame'));
        await send('Page.bringToFront');
        await wait('!document.hidden', 'visible after interruption');
        await click('#play');
        await wait('["playing","ended"].includes(document.body.dataset.state)', 'resume after tab activation');
        resumed = true;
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
    await size(390,844,true);
    await shot('mobile-results');
    await touch('#retry');
    await wait('document.body.dataset.state==="playing"','retry');
    await touch('#pause');
    await touch('#stop');
    await wait('document.body.dataset.page==="home"','back to library');
    assert.ok(await evaluate('document.querySelector(".library-row").getAttribute("aria-pressed")==="true"'));
    assert.ok(await evaluate('["zip","folder"].every(id=>document.getElementById(id).getBoundingClientRect().height>=44)'));
    console.log(name,JSON.stringify(track),'no prefetch; 404 / bad ZIP / offline / cancel; verified reuse; touch, play, result and log button OK');
  } finally {
    server.close();
    server.closeAllConnections();
  }
}
