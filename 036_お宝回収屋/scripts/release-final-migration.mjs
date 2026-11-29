import fs from 'node:fs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {migrate} from '../src/save.ts';
import {staticPreview} from './static-debug-server.mjs';
const out='docs/release-final',raw=JSON.parse(fs.readFileSync(out+'/rc-save.json','utf8')),expected=migrate(structuredClone(raw));
assert.deepEqual(migrate(structuredClone(expected)),expected);
const fields=['saveVersion','currentFN','ownedTools','discoveredTreasures','explorationGoal','jCollection','automation','lines'];
const select=s=>Object.fromEntries(fields.map(k=>[k,s[k]]));
const clocks=[];
function stable(value,path=''){if(Array.isArray(value))return value.map((v,i)=>stable(v,path+'.'+i));if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>{if((k==='elapsed'||k==='stopped')&&typeof v==='number'){clocks.push({path:path+'.'+k,value:v});assert.ok(v>=0);return [k,'online elapsed/stopped clock, recorded separately'];}return [k,stable(v,path+'.'+k)];}));return value;}
const check=s=>assert.deepEqual(stable(select(s)),stable(select(expected)));
const server=await staticPreview(0),browser=await chromium.launch({channel:'chrome',headless:true});
try{const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.goto(server.origin+'/__audit');await page.evaluate(s=>localStorage.setItem('finders-v1',JSON.stringify(s)),raw);
 async function start(){await page.goto(server.normal);await page.waitForFunction(()=>typeof document.querySelector('#start')?.onclick==='function');await page.locator('#start').click();await page.waitForTimeout(250);if(await page.locator('#title').isVisible()){assert.match(await page.locator('#load-note').textContent(),/別のタブ|進行は1つ/);await page.waitForTimeout(8500);if(await page.locator('#title').isVisible())await page.locator('#start').click();}await page.locator('#title').waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>typeof window.__finders),'undefined');assert.doesNotMatch(await page.locator('footer').textContent(),/RC/);}
 async function snapshot(){await page.locator('#help').click();await page.locator('#manual-save').click();await page.waitForFunction(()=>document.querySelector('#save-status').textContent==='自動保存');const s=await page.evaluate(()=>JSON.parse(localStorage.getItem('finders-v1')));await page.locator('#close').click();return s;}
 await start();const first=await snapshot();check(first);await start();const reloaded=await snapshot();check(reloaded);
 await page.locator('#help').click();await page.locator('#save-tools').click();await page.locator('#backup-file').setInputFiles({name:'rc-save.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(raw))});await page.waitForFunction(()=>!document.querySelector('#backup-restore').disabled);await page.locator('#backup-restore').click();await page.waitForFunction(()=>document.querySelector('#load-note').textContent.includes('復元完了'));await page.waitForFunction(()=>typeof document.querySelector('#start')?.onclick==='function');await page.locator('#start').click();await page.locator('#title').waitFor({state:'hidden'});const restored=await snapshot();check(restored);assert.deepEqual(errors,[]);
 fs.writeFileSync(out+'/save-migration.json',JSON.stringify({sourceVersion:'1.0.0-rc.1',targetVersion:'1.0.0',synthetic:true,normalUserStorageAccessed:false,fields,onlineClocks:clocks,changedFields:fields.filter(k=>JSON.stringify(first[k])!==JSON.stringify(expected[k])),idempotent:true,reload:true,backupRestore:true,before:select(expected),after:select(restored),errors},null,2)+'\n');await context.close();console.log('PASS RC save → 1.0.0 / reload / backup restore; progression unchanged, online elapsed/stopped clocks recorded');
}finally{await browser.close();await new Promise(r=>server.server.close(r));}
