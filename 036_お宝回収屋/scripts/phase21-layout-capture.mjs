import {chromium} from 'playwright';
import fs from 'node:fs';
import {staticPreview} from './static-debug-server.mjs';
import {harvestFixture} from '../src/dev-harvest.ts';

const stage=process.argv[2];
if(!['before','after'].includes(stage))throw Error('usage: phase21-layout-capture.mjs before|after');
const root='docs/exploration-layout-phase21';
const imageDir=root+'/'+stage;
fs.mkdirSync(imageDir,{recursive:true});
const server=await staticPreview(0);
const browser=await chromium.launch({channel:'chrome',headless:true});
const rows=[];
try{
 for(const [width,height] of [[320,568],[390,844]])for(const debug of [false,true])for(const scene of ['B','R-rope','G-gather']){
  const context=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:debug?2:3});
  const page=await context.newPage(),fixture=harvestFixture(scene);
  await page.goto(server.origin+'/__audit');
  if(!debug)await page.evaluate(async state=>{localStorage.setItem('finders-v1',JSON.stringify(state));await new Promise(resolve=>{const q=indexedDB.open('finders-v1',1);q.onupgradeneeded=()=>q.result.createObjectStore('saves');q.onsuccess=()=>{const db=q.result,t=db.transaction('saves','readwrite');t.objectStore('saves').put(state,'current');t.oncomplete=()=>{db.close();resolve();};};});},fixture.state);
  await page.goto(debug?server.debug:server.normal);
  await page.waitForFunction(()=>typeof document.querySelector('#start')?.onclick==='function');
  await page.locator('#start').click();
  await page.locator('#title').waitFor({state:'hidden'});
  if(debug)await page.evaluate(({state,tool})=>{const target=window.__finders.getState();for(const key of Object.keys(target))delete target[key];Object.assign(target,state);window.__finders.refresh();window.__finders.select(tool);},fixture);
  await page.waitForTimeout(250);
  for(const mode of ['normal','focus']){
   if(mode==='focus')await page.locator('#focus-field').click();
   await page.waitForTimeout(250);
   const data=await page.evaluate(()=>{const box=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};const canvas=box('#beach'),viewport=box('.surface-viewport');return {header:box('main>header'),energy:box('main>.energy'),fieldBox:box('main>.field'),fieldTitle:box('.field-title'),viewport,canvas,caption:box('.field-caption'),wash:box('.workbar'),tools:box('.tool-control'),nav:box('main>nav'),footer:box('main>footer'),page:{width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight},screen:{width:innerWidth,height:innerHeight},blank:{top:canvas.y-viewport.y,bottom:viewport.bottom-canvas.bottom,total:viewport.height-canvas.height},canvasHeightPercent:canvas.height/innerHeight*100,canvasAreaPercent:canvas.width*canvas.height/(innerWidth*innerHeight)*100};});
   rows.push({width,height,debug,scene,mode,...data});
   const prefix=(debug?'debug':'normal')+'-'+width+'x'+height+'-'+scene+'-'+mode;
   await page.screenshot({path:imageDir+'/'+prefix+'.png'});
   if(scene==='B'){
    await page.locator('#quick-toggle').click();
    await page.screenshot({path:imageDir+'/'+prefix+'-tools.png'});
    await page.locator('#quick-toggle').click();
   }
  }
  await context.close();
 }
 fs.writeFileSync(root+'/'+stage+'.json',JSON.stringify(rows,null,2)+'\n');
 console.log('PASS '+stage+': '+rows.length+' layouts');
}finally{await browser.close();await new Promise(resolve=>server.server.close(resolve));}
