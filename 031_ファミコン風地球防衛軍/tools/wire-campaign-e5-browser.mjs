import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdtemp,readFile,writeFile,rm,mkdir} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {resolve,join,relative,sep,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {VERSION} from '../js/data.js';

const root=fileURLToPath(new URL('..',import.meta.url)),output=join(root,'reports','wire-campaign-e5');
const vendors={
 chrome:[process.env.ProgramW6432,process.env['ProgramFiles(x86)']].filter(Boolean).map(path=>join(path,'Google','Chrome','Application','chrome.exe')),
 edge:[process.env['ProgramFiles(x86)'],process.env.ProgramW6432].filter(Boolean).map(path=>join(path,'Microsoft','Edge','Application','msedge.exe'))
};
const browser=process.argv[2]??'chrome',exe=vendors[browser]?.find(existsSync);
if(!exe)throw Error('Installed '+browser+' executable not found');
const temp=resolve(tmpdir()),profile=await mkdtemp(join(temp,'pfd-e5-'));
const errors=[],checks=[];
const report={version:VERSION,browser,headless:true,checks,errors};
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'};
const server=createServer(async(req,res)=>{
 try{
  const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=resolve(root,'.'+(path==='/'?'/index.html':path));
  if(!file.startsWith(root+sep)&&!file.startsWith(root.endsWith(sep)?root:root+sep))throw Error('outside preview directory');
  let body=await readFile(file);
  if(path==='/js/game.js')body=Buffer.concat([body,Buffer.from(`
window.wireQaStatus=()=>({version:VERSION,state, classId:game?.player.classId,mission:game?.missionId,time:game?.time,
 x:game?.player.x,y:game?.player.y, wire:activeWire()?.state,len:activeWire()?.length,
 stats:activeWire()?.stats, input:[input.up,input.down,input.left,input.right,input.fire],
 faults:!!frameFault, lab:!!game?.lab, save:localStorage.getItem(SAVE_KEY),
 canvas:[canvas.width,canvas.height], frame:canvas.getContext('2d').getImageData(160,90,1,1).data[3]});`)]);
  res.writeHead(200,{'Content-Type':types[extname(file)]??'application/octet-stream','Cache-Control':'no-store'});res.end(body);
 }catch{res.writeHead(404).end()}
});
let child,enteredPage=false;
await mkdir(output,{recursive:true});
const timed=AbortSignal.timeout(70_000);
try{
 server.listen(0,'127.0.0.1');await once(server,'listening', {signal:timed});
 const url='http://127.0.0.1:'+server.address().port+'/?debug=1';
 child=spawn(exe,['--headless=new','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check',
  '--remote-debugging-pipe','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe'],windowsHide:true});
 const pending=new Map();let serial=0,buffer='',sessionId;
 const onMessage=msg=>{
  if(msg.id){const call=pending.get(msg.id);if(call){pending.delete(msg.id);msg.error?call.reject(Error(msg.error.message)):call.resolve(msg.result)}}
  if(msg.method==='Runtime.exceptionThrown'||msg.method==='Log.entryAdded'&&msg.params.entry.level==='error'||
   msg.method==='Runtime.consoleAPICalled'&&msg.params.type==='error'||msg.method==='Network.responseReceived'&&msg.params.response.status>=400){
   if(errors.length<50)errors.push({method:msg.method,url:msg.params.response?.url,
    status:msg.params.response?.status,text:msg.params.entry?.text??msg.params.exceptionDetails?.exception?.description??msg.params.args?.map(a=>a.value).join(' ')});
  }
 };
 child.stdio[4].setEncoding('utf8');
 child.stdio[4].on('data',chunk=>{
  const messages=(buffer+chunk).split('\0');
  buffer=messages.pop();
  for(const message of messages)if(message)onMessage(JSON.parse(message));
 });
 child.stdio[3].on('error',error=>{for(const call of pending.values())call.reject(error);pending.clear()});
 const cmd=(method,params={})=>new Promise((resolve,reject)=>{
  if(timed.aborted)return reject(timed.reason);
  const id=++serial;
  const abort=()=>{pending.delete(id);reject(timed.reason)};
  timed.addEventListener('abort',abort,{once:true});
  pending.set(id,{resolve:value=>{timed.removeEventListener('abort',abort);resolve(value)},reject:error=>{timed.removeEventListener('abort',abort);reject(error)}});
  child.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
 });
 report.step='Browser.getVersion';report.product=(await cmd(report.step)).product;
 const {targetInfos}=await cmd('Target.getTargets');
 const page=targetInfos.find(t=>t.type==='page');
 ({sessionId}=await cmd('Target.attachToTarget',{targetId:page.targetId,flatten:true}));
 const evaluate=async expression=>{
  const result=await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description??result.exceptionDetails.text);
  return result.result.value;
 };
 const wait=async(expression,label)=>{
  for(let i=0;i<100;i++){const ok=await evaluate(expression);if(ok)return ok;await delay(90,undefined,{signal:timed});}
  throw Error('Timed out: '+label);
 };
 const click=action=>evaluate(`document.querySelector('[data-action="${action}"]').click()`);
 const setting=(id,value)=>evaluate(`(()=>{const e=document.getElementById(${JSON.stringify(id)});if(e.type==='checkbox')e.checked=${JSON.stringify(value)};else e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 const key=(type,key,virtual)=>cmd('Input.dispatchKeyEvent',{type,key,code:key===' '?'Space':key,windowsVirtualKeyCode:virtual});
 const read=()=>evaluate('wireQaStatus()');
 for(const domain of ['Page','Runtime','Log','Network']){report.step=domain+'.enable';await cmd(report.step);}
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
}catch(error){
 report.status=enteredPage?'FAIL':'NOT RUN';report.error=error.message;process.exitCode=1;
}finally{
 if(child&&child.exitCode===null&&child.pid){child.kill();await Promise.race([once(child,'exit'),delay(2500)]);}
 await new Promise(resolve=>server.close(resolve));
 const safePath=relative(temp,profile);
 if(safePath.startsWith('pfd-e5-')&&!safePath.includes(sep)){
  try{await rm(profile,{recursive:true,force:true,maxRetries:6,retryDelay:250})}
  catch(error){report.cleanupError=error.code;process.exitCode=1;}
 }
 await writeFile(join(output,browser+'-browser.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify(report));
}
