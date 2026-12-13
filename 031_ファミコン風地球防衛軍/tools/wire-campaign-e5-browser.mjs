import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdtemp,readFile,writeFile,rm,mkdir} from 'node:fs/promises';
import {existsSync,readdirSync} from 'node:fs';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {resolve,join,relative,sep,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {SAVE_KEY,VERSION} from '../js/data.js';

const rc1a=process.argv.includes('--rc1-a')||(VERSION==='1.3.0-RC1-A'&&process.argv.includes('--f3d'));
const rc2=process.argv.includes('--rc2');
const representativeOnly=(rc1a||rc2)&&process.argv.includes('--representative-only');
const benchmarkSeconds=process.argv.includes('--fallback-30sec')?30:60;
const skipPerformance=process.argv.includes('--skip-performance');
const f3d=rc1a||rc2||process.argv.includes('--f3d');
const performanceOnly=f3d&&process.argv.includes('--performance-only');
const f3c=f3d||process.argv.includes('--f3c');
const f3b=f3c||process.argv.includes('--f3b'),captureOnly=f3b&&process.argv.includes('--capture-only'),ios=process.argv.includes('--ios-hotfix'),f3a2=process.argv.includes('--f3a2'),f3a=f3b||ios||f3a2||process.argv.includes('--f3a'),f2=process.argv.includes('--f2'),f1=process.argv.includes('--f1')||f2||f3a,websocket=process.argv.includes('--websocket');
const root=fileURLToPath(new URL('..',import.meta.url)),output=join(root,'reports',rc2?'final-acceptance-rc2':rc1a?'wire-action-rc1-a':performanceOnly?'wire-campaign-f3d/foreground':f3d?'wire-campaign-f3d':f3c?'boss-campaign-f3c':f3b?'moving-platform-f3b':ios?'ios-input-hotfix-i1':f3a2?'dynamic-integration-f3a2':f3a?'dynamic-integration-f3a':f2?'boss-anchor-f2':f1?'moving-anchor-f1':'wire-campaign-e5');
const cache=join(process.env.LOCALAPPDATA??tmpdir(),'ms-playwright');
const cachedShell=existsSync(cache)?readdirSync(cache).filter(name=>/^chromium_headless_shell-\d+$/.test(name)).sort().reverse()
 .map(name=>join(cache,name,'chrome-headless-shell-win64','chrome-headless-shell.exe')):[];
const vendors={
 chrome:[process.env.ProgramW6432,process.env['ProgramFiles(x86)']].filter(Boolean).map(path=>join(path,'Google','Chrome','Application','chrome.exe')),
 edge:[process.env['ProgramFiles(x86)'],process.env.ProgramW6432].filter(Boolean).map(path=>join(path,'Microsoft','Edge','Application','msedge.exe')),
 shell:cachedShell
};
const browser=process.argv[2]??'chrome',exe=vendors[browser]?.find(existsSync);
if(!exe)throw Error('Installed '+browser+' executable not found');
const temp=resolve(tmpdir()),profile=await mkdtemp(join(temp,'pfd-e5-'));
const errors=[],checks=[];
const report={version:VERSION,browser,headless:true,transport:websocket?'WebSocket':'pipe',checks,errors};
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'};
const server=createServer(async(req,res)=>{
 try{
  const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=resolve(root,'.'+(path==='/'?'/index.html':path));
  if(f1&&path==='/browser-minimum.html'){
   res.writeHead(200,{'Content-Type':types['.html']}).end('<!doctype html><title>F1 renderer probe</title><link rel="icon" href="assets/game-icon.svg"><canvas id="probe" width="8" height="8"></canvas><script>const c=document.querySelector("#probe").getContext("2d");c.fillRect(0,0,8,8);window.probeResult=42;</script>');
   return;
  }
  if(!file.startsWith(root+sep)&&!file.startsWith(root.endsWith(sep)?root:root+sep))throw Error('outside preview directory');
  let body=await readFile(file);
  if(!f3a&&path==='/js/game.js')body=Buffer.concat([body,Buffer.from(`
window.wireQaStatus=()=>({version:VERSION,state, classId:game?.player.classId,mission:game?.missionId,time:game?.time,
 x:game?.player.x,y:game?.player.y, wire:activeWire()?.state,len:activeWire()?.length,
 stats:activeWire()?.stats, input:[input.up,input.down,input.left,input.right,input.fire],
 faults:!!frameFault, lab:!!game?.lab, save:localStorage.getItem(SAVE_KEY),
 moving:activeWire()?.movingLab?movingDiagnostics(activeWire(),game.player):null,course:activeWire()?.course,
 canvas:[canvas.width,canvas.height], frame:canvas.getContext('2d').getImageData(160,90,1,1).data[3]});`)]);
  res.writeHead(200,{'Content-Type':types[extname(file)]??'application/octet-stream','Cache-Control':'no-store'});res.end(body);
 }catch{res.writeHead(404).end()}
});
let child,socket,enteredPage=false;
await mkdir(output,{recursive:true});
const timed=AbortSignal.timeout(rc1a?560_000:f3d?360_000:ios||f3b?110_000:70_000);
try{
 server.listen(0,'127.0.0.1');await once(server,'listening', {signal:timed});
 const url='http://127.0.0.1:'+server.address().port+'/?debug=1';
 child=spawn(exe,['--headless=new','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check',
  websocket?'--remote-debugging-port=0':'--remote-debugging-pipe','--user-data-dir='+profile,'about:blank'],
  {stdio:websocket?'ignore':['ignore','ignore','ignore','pipe','pipe'],windowsHide:true});
 const pending=new Map();let serial=0,buffer='',sessionId;
 const onMessage=msg=>{
  if(msg.id){const call=pending.get(msg.id);if(call){pending.delete(msg.id);msg.error?call.reject(Error(msg.error.message)):call.resolve(msg.result)}}
  if(msg.method==='Runtime.exceptionThrown'||msg.method==='Log.entryAdded'&&msg.params.entry.level==='error'||
   msg.method==='Runtime.consoleAPICalled'&&msg.params.type==='error'||msg.method==='Network.responseReceived'&&msg.params.response.status>=400){
   if(errors.length<50)errors.push({method:msg.method,url:msg.params.response?.url??msg.params.entry?.url,
    status:msg.params.response?.status,text:msg.params.entry?.text??msg.params.exceptionDetails?.exception?.description??msg.params.args?.map(a=>a.value).join(' ')});
  }
 };
 const transportFailure=error=>{for(const call of pending.values())call.reject(error);pending.clear()};
 if(websocket){
  report.step='DevToolsActivePort';
  let endpoint;
  for(let i=0;i<80&&!endpoint;i++){
   try{const [port,path]=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).trim().split(/\r?\n/);endpoint='ws://127.0.0.1:'+port+path}
   catch{await delay(100,undefined,{signal:timed})}
  }
  if(!endpoint)throw Error('Temporary browser did not expose a DevTools endpoint');
  socket=new WebSocket(endpoint);
  await once(socket,'open',{signal:AbortSignal.timeout(8000)});
  socket.addEventListener('message',event=>onMessage(JSON.parse(event.data)));
  socket.addEventListener('error',()=>transportFailure(Error('DevTools WebSocket error')));
 }else{
  child.stdio[4].setEncoding('utf8');
  child.stdio[4].on('data',chunk=>{
   const messages=(buffer+chunk).split('\0');
   buffer=messages.pop();
   for(const message of messages)if(message)onMessage(JSON.parse(message));
  });
  child.stdio[3].on('error',transportFailure);
 }
 const cmd=(method,params={})=>new Promise((resolve,reject)=>{
  const signal=f1?AbortSignal.any([timed,AbortSignal.timeout(12_000)]):timed;
  if(signal.aborted)return reject(signal.reason);
  const id=++serial;
  const abort=()=>{pending.delete(id);reject(signal.reason)};
  signal.addEventListener('abort',abort,{once:true});
  pending.set(id,{resolve:value=>{signal.removeEventListener('abort',abort);resolve(value)},reject:error=>{signal.removeEventListener('abort',abort);reject(error)}});
  const payload=JSON.stringify({id,method,params,sessionId});
  if(socket)socket.send(payload);else child.stdio[3].write(payload+'\0');
 });
 const stage=async(id,fn)=>{
  report.step=id;const start=performance.now();
  try{const result=await fn();if(f1)checks.push({id,result:'PASS',ms:Math.round(performance.now()-start)});return result}
  catch(error){if(f1)checks.push({id,result:'FAIL',ms:Math.round(performance.now()-start),error:error.message});throw error}
 };
 report.product=(await stage('Browser.getVersion',()=>cmd('Browser.getVersion'))).product;
 const {targetInfos}=await stage('Target.getTargets',()=>cmd('Target.getTargets'));
 const page=targetInfos.find(t=>t.type==='page');
 ({sessionId}=await stage('Target.attachToTarget',()=>cmd('Target.attachToTarget',{targetId:page.targetId,flatten:true})));
 const evaluate=async expression=>{
  const result=await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description??result.exceptionDetails.text);
  return result.result.value;
 };
 const wait=async(expression,label,attempts=100)=>{
  for(let i=0;i<attempts;i++){const ok=await evaluate(expression);if(ok)return ok;await delay(90,undefined,{signal:timed});}
  throw Error('Timed out: '+label);
 };
 const click=action=>evaluate(`document.querySelector('[data-action="${action}"]').click()`);
 const setting=(id,value)=>evaluate(`(()=>{const e=document.getElementById(${JSON.stringify(id)});if(e.type==='checkbox')e.checked=${JSON.stringify(value)};else e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 const key=(type,key,virtual)=>cmd('Input.dispatchKeyEvent',{type,key,code:key===' '?'Space':key,windowsVirtualKeyCode:virtual});
 const read=()=>evaluate('wireQaStatus()');
 if(f1){
  await stage('Minimal renderer JavaScript evaluation',async()=>assert.equal(await evaluate('6*7'),42));
  await stage('Minimal HTML load',async()=>{
   await cmd('Page.navigate',{url:new URL('/browser-minimum.html',url).href});
   await wait('document.title==="F1 renderer probe"','minimal page DOM');
  });
  await stage('Minimal page JavaScript',async()=>assert.equal(await evaluate('window.probeResult'),42));
  await stage('Minimal Canvas',async()=>assert.equal(await evaluate('document.querySelector("#probe").getContext("2d").getImageData(0,0,1,1).data[3]'),255));
 }
 for(const domain of ['Page','Runtime','Log','Network'])await stage(domain+'.enable',()=>cmd(domain+'.enable'));
 if(f3a){
  await stage('Real-time browser self-diagnostics',async()=>{
   await cmd('Emulation.setDeviceMetricsOverride',{width:1100,height:800,deviceScaleFactor:1,mobile:false});
   await cmd('Page.navigate',{url:new URL('/selftest.html',url).href});
   await wait('document.querySelector("#progress")?.textContent.startsWith("JavaScript起動済み")','selftest boot');
   enteredPage=true;
   for(const mode of performanceOnly?[]:captureOnly?['QUICK']:ios||f3d?['QUICK','FULL']:['QUICK','FULL','PERFORMANCE']){
    await evaluate(`document.querySelector('[data-mode="${mode}"]').click()`);
    await wait('document.querySelector("#progress")?.textContent.startsWith("診断終了")','diagnostic '+mode,470);
    const result=await evaluate('JSON.parse(document.querySelector("#report").value)');
    if(!captureOnly)await writeFile(join(output,browser+'-selftest-'+mode.toLowerCase()+'.json'),JSON.stringify(result,null,2)+'\n');
    if(mode==='QUICK'&&!captureOnly){
     const image=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
     await writeFile(join(output,browser+'-diagnostics.png'),Buffer.from(image.data,'base64'));
    }
    checks.push({id:mode,result:result.overallStatus,rows:result.testResults.map(t=>[t.testId,t.status,t.error])});
   }
   if(f3d){
    await stage('WIRE FINAL CHECK · menu, isolation and play',async()=>{
     await evaluate(`localStorage.setItem(${JSON.stringify(SAVE_KEY)},'final-check-normal-sentinel');
      localStorage.setItem(${JSON.stringify(SAVE_KEY+'-debug2')},'final-check-debug2-sentinel')`);
     const before=await evaluate(`JSON.stringify(Object.entries(localStorage))`);
     const frame='document.querySelector("#gameSlot iframe")';
     const api=frame+'?.contentWindow.__PDF_SELFTEST__';
     const s=api+'?.snapshot()';
     const press=(name,pressed)=>evaluate(`(()=>{const w=${frame}.contentWindow;w.dispatchEvent(new w.KeyboardEvent(${JSON.stringify(pressed?'keydown':'keyup')},{key:${JSON.stringify(name)},cancelable:true}));})()`);
     const button=id=>evaluate(`document.getElementById(${JSON.stringify(id)}).click()`);
     const reportNow=()=>evaluate('JSON.parse(document.querySelector("#report").value)');
     const shot=async filename=>{
      const img=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
      await writeFile(join(output,filename),Buffer.from(img.data,'base64'));
     };
     const start=async(menu,variant,assist=true)=>{
      await setting('finalMenu',menu);await setting('finalVariant',variant);await setting('finalAssist',assist?'ON':'OFF');
      await button('finalStart');
      await wait(`${api}?.finalObservation()?.initial?.variant===${JSON.stringify(variant)} && !document.querySelector("#finalRetry").disabled`,'final scenario '+variant,200);
      await delay(160,undefined,{signal:timed});
     };
     const cast=async type=>{
      await press('ArrowUp',true);
      await wait(`${s}?.wire?.type===${JSON.stringify(type)}`,type+' attachment',25);
      await press('ArrowUp',false);
     };
     const fire=pressed=>evaluate(`(()=>{const f=${frame},w=f.contentWindow,c=f.contentDocument.querySelector('#game'),r=c.getBoundingClientRect();( ${pressed} ? c:w).dispatchEvent(new w.PointerEvent(${JSON.stringify(pressed?'pointerdown':'pointerup')},{pointerType:'mouse',button:0,clientX:r.right-45,clientY:r.top+r.height*.55,bubbles:true}));})()`);
     if(!performanceOnly){
     await button('finalOpen');await shot('wire-final-check-menu.png');
     await start('BASIC','M05',false);
     await press('ArrowRight',true);await fire(true);
     await wait(`${s}?.player.x>75`,'basic movement');
     await fire(false);await press('ArrowRight',false);
     await button('finalRetry');
     await wait(`${api}?.finalObservation()?.initial?.variant==="M05" && !document.querySelector("#finalRetry").disabled`,'retry');
     await button('finalBack');
     await start('STATIC','COURSE01');await cast('STATIC');await button('finalFinish');
     await start('TRANSPORT','transport-1');await cast('MOVING_PLATFORM');
     assert.equal((await evaluate(s)).wire.moving.id,'transport-1');await shot('wire-final-check-transport.png');await button('finalFinish');
     await start('B04','WEST');await cast('BOSS_PART');await fire(true);
     await wait(`${api}?.finalObservation()?.weaponsFired>0`,'attached weapon fire');
     await fire(false);await shot('wire-final-check-b04.png');await button('finalFinish');
     for(const phase of ['PHASE1','PHASE2','PHASE3','CONTINUOUS']){
      await start('B08',phase);await cast('BOSS_PART');
      if(phase==='PHASE3')await shot('wire-final-check-b08.png');
      await button('finalFinish');
     }
     const menuReport=await reportNow();
     assert(menuReport.attempts.length===9&&menuReport.attempts.every(a=>a.userResult==='NOT RUN'&&a.storage.adapter==='MEMORY'));
     assert(menuReport.attempts.some(a=>a.retry&&a.reason==='BACK'));
     assert(menuReport.attempts.some(a=>a.events.some(e=>e.type==='pointerdown')));
     if(rc1a)for(const level of [1,2,3]){
      await setting('finalLevel',String(level));
      await start('B04','WEST');await cast('BOSS_PART');
      await shot('wire-b04-level-'+level+'.png');await button('finalFinish');
     }
     await writeFile(join(output,'final-check-menu-results.json'),JSON.stringify(await reportNow(),null,2)+'\n');
     await cmd('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:output});
     await button('download');
     let downloaded;
     for(let n=0;n<25&&!downloaded;n++){
      downloaded=readdirSync(output).filter(s=>s.startsWith(`PIXEL_DEFENSE_FRONT_FINAL_CHECK_${VERSION}_`)&&s.endsWith('.json')).sort().at(-1);
      if(!downloaded)await delay(200,undefined,{signal:timed});
     }
     assert(downloaded,'diagnostic JSON download');
     assert.equal(JSON.parse(await readFile(join(output,downloaded),'utf8')).diagnosticMode,'WIRE_FINAL_CHECK');
     await rm(join(output,downloaded));
     await button('finalClose');
     for(const [width,height] of [[844,390],[390,844]]){
      await cmd('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:2,mobile:true});
      await cmd('Emulation.setTouchEmulationEnabled',{enabled:true});
      await button('finalOpen');
      await start('TRANSPORT','transport-1');
      const fits=await evaluate(`document.documentElement.scrollWidth<=innerWidth
       && ${frame}.getBoundingClientRect().width<=innerWidth`);
      assert(fits,'final check viewport '+width+'x'+height);
      const pad=await evaluate(`(()=>{const f=${frame};f.scrollIntoView({block:'center'});
       const r=f.getBoundingClientRect(),p=f.contentDocument.querySelector('#directionPad').getBoundingClientRect();
       return {x:r.left+1+p.left+p.width*.5,y:r.top+1+p.top+p.height*.16};})()`);
      await cmd('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...pad,id:1}]});
      try{await wait(`${s}?.wire?.type==="MOVING_PLATFORM"`,'emulated touch cast '+width,30)}
      finally{await cmd('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
      await shot('wire-final-check-'+width+'x'+height+'.png');
      await button('finalFinish');
      const attempt=(await reportNow()).attempts.at(-1);
      assert(attempt.events.some(e=>e.trusted&&e.pointerType==='touch'));
      checks.push({id:'final menu viewport '+width+'x'+height,result:'PASS',input:'CDP emulated touch'});
      await button('finalClose');
     }
     await cmd('Emulation.setTouchEmulationEnabled',{enabled:false});
     await cmd('Emulation.setDeviceMetricsOverride',{width:1100,height:800,deviceScaleFactor:1,mobile:false});
     assert.equal(await evaluate('JSON.stringify(Object.entries(localStorage))'),before);
     }
     if(captureOnly||skipPerformance)return;
     await cmd('Page.bringToFront');
     await button('finalOpen');
     const scenarios=representativeOnly?[['LAB200',benchmarkSeconds,null,3]]:rc1a||rc2?[...[1,2,3].flatMap(level=>[
      ['TRANSPORT',30,'MOVING_PLATFORM',level],['FINAL',30,'BOSS_PART',level],['LAB200',30,null,level]]),['LAB200',60,null,3]]:
      [['GROUND',30,null],['TRANSPORT',30,'MOVING_PLATFORM'],['FINAL',30,'BOSS_PART'],['LAB200',30,null],['LAB200',60,null]];
     for(const [variant,seconds,type,level] of scenarios){
      if(rc1a||rc2)await setting('finalLevel',String(level));
      await setting('finalDuration',String(seconds*1000));
      await start('PERFORMANCE',variant);
      if(type)await cast(type);
      const point=await evaluate(`(()=>{const f=${frame};f.scrollIntoView({block:'center'});
       const r=f.getBoundingClientRect(),c=f.contentDocument.querySelector('#game').getBoundingClientRect();
       return {x:r.left+1+c.left+c.width/2,y:r.top+1+c.top+c.height/2};})()`);
      await cmd('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1});
      await cmd('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1});
      await wait(`${frame}.contentDocument.hasFocus()&&${frame}.contentDocument.visibilityState==="visible"`,'foreground canvas focus',12);
      await button('finalMeasure');
      if(!['TRANSPORT'].includes(variant))await fire(true);
      await wait('document.querySelector("#finalStatus").dataset.measurement==="complete"||document.querySelector("#finalStatus").dataset.measurement==="interrupted"',variant+' '+seconds+' sec',Math.ceil((seconds+16)*1000/90));
      if(!['TRANSPORT'].includes(variant))await fire(false);
      await button('finalFinish');
      const last=(await reportNow()).performanceResults.at(-1);
      checks.push({id:variant+' '+seconds+'sec',result:last.completed?'PASS':'CONDITIONAL',fps:last.fps,samples:last.samples,excluded:last.excluded});
      await writeFile(join(output,'performance-'+seconds+'sec.json'),JSON.stringify((await reportNow()).performanceResults.filter(r=>r.requestedMs===seconds*1000),null,2)+'\n');
     }
     await button('finalClose');
     assert.equal(await evaluate('JSON.stringify(Object.entries(localStorage))'),before);
    });
   }else if(f3c){
    const api='document.querySelector("iframe").contentWindow.__PDF_SELFTEST__',game=api+'.snapshot()';
    for(const id of ['M04','M08']){
     assert(await evaluate(api+'.openCampaignBoss('+JSON.stringify(id)+')'));
     await wait(game+'.time>=.04',id+' screenshot input');
     await evaluate(`(()=>{const frame=document.querySelector("iframe"),w=frame.contentWindow;
      frame.scrollIntoView({block:'center'});
      w.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowUp',cancelable:true}));})()`);
     const attached=`(()=>{const frame=document.querySelector('iframe'),s=${game},label=frame.contentDocument.querySelector('#wireDiagnostics');
      return s.mission===${JSON.stringify(id)}&&!s.lab&&s.wire?.type==='BOSS_PART'&&!label.hidden&&label.textContent.includes(s.wire.moving.id)})()`;
     await wait(attached,id+' boss attachment');
     const image=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
     assert(await evaluate(attached));
     await writeFile(join(output,id.toLowerCase()+'-campaign-boss-anchor.png'),Buffer.from(image.data,'base64'));
     checks.push({id:id+' boss screenshot',result:'PASS',wire:(await evaluate(game)).wire.moving});
    }
   }else if(f3b){
    const api='document.querySelector("iframe").contentWindow.__PDF_SELFTEST__',game=api+'.snapshot()';
    const attached=`(()=>{const s=${game};return s.mission==='M04'&&!s.lab&&s.wire?.moving?.id==='transport-1'&&s.wire.state==='ATTACHED'})()`;
    assert(await evaluate(api+'.openCampaignTransport("transport-1")'));
    await wait(game+'.time>=2.02','M04 screenshot input');
    await evaluate(`(()=>{const frame=document.querySelector("iframe"),w=frame.contentWindow;
     frame.scrollIntoView({block:'center'});
     w.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowUp',cancelable:true}));})()`);
    await wait(attached,'M04 native moving platform');
    const image=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    assert(await evaluate(attached));
    await writeFile(join(output,'m04-campaign-moving-platform.png'),Buffer.from(image.data,'base64'));
    checks.push({id:'M04 screenshot',result:'PASS',wire:(await evaluate(game)).wire.moving});
   }
   if(!captureOnly&&!performanceOnly&&(ios||f3b)){
    const manual=async(touch,dpr,width,height)=>{
     await cmd('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:dpr,mobile:touch});
     await cmd('Emulation.setTouchEmulationEnabled',{enabled:touch,...(touch?{maxTouchPoints:5}:{})});
     await evaluate('document.querySelector(\'[data-mode="MANUAL"]\').click()');
     await wait('document.querySelector("#progress")?.textContent.startsWith("TOUCH INPUT MONITOR")','manual monitor');
     const read='document.querySelector("iframe").contentWindow.__PDF_SELFTEST__';
     const point=selector=>evaluate(`(()=>{const f=document.querySelector("iframe");f.scrollIntoView({block:"center"});
      const a=f.getBoundingClientRect(),b=f.contentDocument.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return {x:a.left+f.clientLeft+b.left+b.width*.8,y:a.top+f.clientTop+b.top+b.height*.5};})()`);
     const pad=await point('#directionPad'),fire=await point('#aimPad');
     if(touch){
      await cmd('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...pad,id:1}]});
      await wait(`${read}.snapshot().direction[1]`,'trusted touch direction');
      await cmd('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...pad,id:1},{...fire,id:2}]});
      await wait(`${read}.snapshot().input.fire&&${read}.snapshot().direction[1]`,'two touch owners');
     }else{
      await cmd('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...pad});
      await wait(`${read}.snapshot().direction[1]`,'trusted mouse direction');
     }
     await wait(`${read}.snapshot().player.x>72`,'player movement');
     const during=await evaluate(`${read}.snapshot()`);
     if(touch)await cmd('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
     else await cmd('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',...pad});
     await wait(`${read}.snapshot().direction.every(v=>!v)&&!${read}.snapshot().input.fire`,'controls released');
     if(touch&&dpr===3){
      const image=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
      await writeFile(join(output,'touch-monitor.png'),Buffer.from(image.data,'base64'));
     }
     await evaluate('document.querySelector("#stop").click()');
     await wait('document.querySelector("#progress")?.textContent.startsWith("停止しました")','manual report');
     const result=await evaluate('JSON.parse(document.querySelector("#report").value)');
     assert(result.touchInput.events.some(e=>e.trusted&&e.stage==='pointerdown'&&e.pointerType===(touch?'touch':'mouse')));
     await writeFile(join(output,`chrome-input-${width}x${height}-dpr${dpr}.json`),JSON.stringify({...result,automationEvidence:during},null,2)+'\n');
     checks.push({id:`trusted-${width}x${height}-dpr${dpr}`,result:'PASS',touch,dpr});
    };
    await manual(false,1,1100,800);
    await manual(true,2,844,390);
    await manual(true,3,390,844);
   }
  });
  report.status=checks.some(c=>c.result==='FAIL')?'FAIL':'CONDITIONAL';
 }else if(f1){
  await stage('Game HTML and DOM',async()=>{
   await cmd('Emulation.setDeviceMetricsOverride',{width:1000,height:630,deviceScaleFactor:1,mobile:false});
   await cmd('Page.navigate',{url});await wait(f2?'!!document.querySelector("#bossAnchorCourse")':'!!document.querySelector("#movingCourse")','wire controls');
  });
  await stage('Game startup',()=>wait('typeof wireQaStatus==="function"&&!document.querySelector(\'[data-action="start"]\').disabled','game initialized'));
  enteredPage=true;
  await stage('TEST LAB and courses',async()=>{
   await click('test-lab');await wait('wireQaStatus().state==="lab"','LAB');
   const kind=f2?'bossAnchorCourse':'movingCourse';
   assert.equal(await evaluate(`document.querySelector("#${kind}").options.length`),f2?13:9);
   const save=(await read()).save;
   for(const id of f2?['M08','31','30','29','28','27','26','25','24','23']:['22','21','20','19','18','17','16','15']){
    await setting(kind,id);await click(f2?'boss-anchor-start':'moving-start');await wait('wireQaStatus().course==='+JSON.stringify(id),'course '+id);
    if(!['15','23'].includes(id))await evaluate('document.querySelector("#labToggle").click()');
   }
   assert.equal((await read()).save,save);
  });
  await stage('Game Canvas',async()=>assert.ok((await read()).frame>0));
  await stage('Hook input and moving contact',async()=>{
   await key('keyDown','ArrowUp',38);await wait(`wireQaStatus().moving?.type==="${f2?'BOSS_PART':'MOVING_PLATFORM'}"`,'anchor hit');
   await key('keyUp','ArrowUp',38);
   const length=(await read()).moving.length;
   await key('keyDown','ArrowDown',40);await wait('wireQaStatus().moving?.length>'+length,'rope payout');
   await key('keyUp','ArrowDown',40);
  });
  await stage('Screenshot and frame intervals',async()=>{
   const image=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
   await writeFile(join(output,browser+(f2?'-boss-anchor.png':'-moving-anchor.png')),Buffer.from(image.data,'base64'));
   report.frameIntervals=await evaluate(`new Promise(resolve=>{const samples=[];let last;function tick(t){if(last!=null)samples.push(t-last);last=t;if(samples.length<45)requestAnimationFrame(tick);else resolve({visible:!document.hidden,samples:samples.filter(n=>n>0&&n<100),excluded:samples.filter(n=>n>=100).length})}requestAnimationFrame(tick)})`);
  });
  report.status='CONDITIONAL';
 }else{
 report.step='navigation';
 await cmd('Emulation.setDeviceMetricsOverride',{width:1000,height:630,deviceScaleFactor:1,mobile:false});
 await cmd('Page.navigate',{url});
 report.step='start menu';
 await wait('typeof wireQaStatus==="function"&&document.querySelector(\'[data-action="start"]\')&&!document.querySelector(\'[data-action="start"]\').disabled','page start');
 enteredPage=true;
 await click('start');await wait('wireQaStatus().state==="mission"','mission menu');
 await evaluate(`document.querySelector('[data-action="select-mission"][data-mission="M01"]').click()`);
 await evaluate(`document.querySelector('[data-action="select-class"][data-player-class="SCOUT"]').click()`);
 await click('deploy');await wait('wireQaStatus().state==="play"','normal sortie');
 const before=await read();
 await key('keyDown','ArrowRight',39);await delay(400);await key('keyUp','ArrowRight',39);
 const after=await read();
 assert.equal(after.version,VERSION);assert.equal(after.classId,'SCOUT');
 assert.ok(after.x>before.x+10&&after.frame>0&&!after.faults);
 checks.push({id:'DESKTOP-NORMAL-M01',viewport:[1000,630],result:'PASS',beforeX:before.x,afterX:after.x,canvas:after.canvas});

 await cmd('Page.navigate',{url});await wait('typeof wireQaStatus==="function"&&document.querySelector(\'[data-action="test-lab"]\')&&!document.querySelector(\'[data-action="start"]\').disabled','LAB entry');
 await click('test-lab');await wait('wireQaStatus().lab','LAB loaded');
 await setting('labPreset','RANGER');await setting('labStageMission','M08');await setting('labStageArea','1');await setting('labCampaignWire',true);
 await click('lab-stage-start');await wait('wireQaStatus().state==="play"&&wireQaStatus().mission==="M08"','M08 checkpoint');
 const save=(await read()).save;
 await key('keyDown','ArrowUp',38);await wait('wireQaStatus().wire==="ATTACHED"','real anchor');
 await delay(250);await key('keyUp','ArrowUp',38);const short=(await read()).len;
 await key('keyDown','ArrowDown',40);await wait('wireQaStatus().len>'+String(short+5),'pay out');await key('keyUp','ArrowDown',40);
 await key('keyDown','ArrowRight',39);await delay(140);await key('keyUp','ArrowRight',39);
 const shotStats=(await read()).stats;
 assert.ok(shotStats.attached>0);
 await cmd('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:3});
 for(const [width,height] of [[844,390],[390,844]]){
  await cmd('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
  await wait(`innerWidth===${width}&&innerHeight===${height}`,'mobile viewport');
  const rects=await evaluate(`['.touch-left','#aimPad'].map(s=>{const e=document.querySelector(s),r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height,getComputedStyle(e).display]})`);
  assert.ok(rects.every(([x,y,w,h,d])=>d!=='none'&&w>0&&h>0&&x>=0&&y>=0&&x+w<=width+1&&y+h<=height+1));
  const points=rects.map(([x,y,w,h],i)=>({x:Math.round(x+w*(i===0?.5:.76)),y:Math.round(y+h*(i===0?.23:.5)),id:i}));
  await cmd('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points});
  await wait('wireQaStatus().input[0]&&wireQaStatus().input[4]','touch wire and fire');
  await cmd('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
  await wait('wireQaStatus().input.every(v=>!v)','touch cancel clears input');
  checks.push({id:'TOUCH-'+width,viewport:[width,height],result:'PASS',canvas:(await read()).canvas});
 }
 const image=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
 await writeFile(join(output,browser+'-wire-lab.png'),Buffer.from(image.data,'base64'));
 await key('keyDown',' ',32);await key('keyUp',' ',32);
 await wait('wireQaStatus().wire!=="ATTACHED"','jump release');
 await click('pause-game');await wait('wireQaStatus().state==="pause"','pause');
 await click('resume');await wait('wireQaStatus().state==="play"','resume');
 assert.equal((await read()).save,save);
 checks.push({id:'M08-REAL-WIRE',result:'PASS',shotStats,storage:'normal save identical'});
 assert.deepEqual(errors,[]);
 report.status='CONDITIONAL';
 }
}catch(error){
 report.status=enteredPage?'FAIL':'NOT RUN';report.error=error.message;process.exitCode=1;
}finally{
 if(socket?.readyState===WebSocket.OPEN&&child?.exitCode===null){
  try{
   socket.send(JSON.stringify({id:2147483000,method:'Browser.close'}));
   await Promise.race([once(child,'exit'),delay(1800)]);
  }catch{}
 }
 socket?.close();
 if(child&&child.exitCode===null&&child.pid){child.kill();await Promise.race([once(child,'exit'),delay(2500)]);}
 await new Promise(resolve=>server.close(resolve));
 const safePath=relative(temp,profile);
 if(safePath.startsWith('pfd-e5-')&&!safePath.includes(sep)){
  try{await rm(profile,{recursive:true,force:true,maxRetries:6,retryDelay:250})}
  catch(error){report.cleanupError=error.code;process.exitCode=1;}
 }
 await writeFile(join(output,browser+(performanceOnly?'-foreground':captureOnly?'-capture':websocket?'-websocket':'')+'-browser.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify(report));
}
