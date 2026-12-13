import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {runtime} from './helpers/runtime.mjs';
import {SAVE_KEY,VERSION} from '../js/data.js';
import {FINAL_CHECK_MENUS} from '../js/wire-final-scenarios.js';
import {beginFinalMeasurement,interruptFinalMeasurement,recordFinalFrame,finishFinalMeasurement} from '../js/wire-final-telemetry.js';
import {createDiagnosticReport,validateDiagnosticReport} from '../js/browser-diagnostics-report.js';
import {publicGameSource} from '../tools/public-candidate.mjs';

const search='?debug=1&selftest=1', normal={clearedMissions:['M01'],selectedClass:'GUARDIAN'};
function boot(options={}) {
 const r=runtime(normal,{search,finalCheckFrame:true,recordDraw:false,storageEntries:[[SAVE_KEY+'-debug2','sentinel']],...options});
 r.run('assetsReady=true;save.settings.sound=false');
 return r;
}
function start(r,menu,variant,classId='RANGER',assist=false){
 return r.json(`window.__PDF_SELFTEST__.startFinalCheck(${JSON.stringify({menu,variant,classId,assist})})`);
}

for(const [menu,definition] of Object.entries(FINAL_CHECK_MENUS))for(const variant of definition.variants){
 test(`WIRE FINAL CHECK ${menu} ${variant}: starts in isolated memory and leaves both real saves intact`,()=>{
  const r=boot(),before=[...r.storage];
  const classId=menu==='BASIC'?'WING':'SCOUT';
  const initial=start(r,menu,variant,classId);
  assert.ok(initial);assert.equal(initial.classId,classId);assert.equal(initial.assist,false);
  if(menu==='B08')assert.equal(initial.phase,variant==='CONTINUOUS'?1:Number(variant.at(-1)));
  if(variant==='CONTINUOUS')assert.ok(r.run('game.finalDefense.devices.filter(e=>!e.dead).length===2'));
  if(menu==='TRANSPORT')assert.ok(r.run("game.area===2&&activeWire().movingLab.targets.has('transport-1')&&activeWire().movingLab.targets.has('transport-2')"));
  if(variant==='LAB200'||variant==='CROWD')assert.equal(r.run('game.liveEnemies'),variant==='LAB200'?200:100);
  if(menu==='B04'||menu==='B08'){
   r.run('update(1/60);input.up=true;for(let i=0;i<20&&!activeWire().target;i++)update(1/60);input.up=false');
   assert.equal(r.run('activeWire().anchor?.type'),'BOSS_PART');
   assert.equal(r.run('activeWire().target.partId'),variant==='EAST'?'EAST':'WEST');
  }
  assert.ok(r.run('!frameFault&&state==="play"'));
  assert.deepEqual([...r.storage],before);
  assert.equal(r.writes.length,0);
 });
}

test('marked isolated frame required, WING and invalid variants checked, public build locked',()=>{
 const r=boot({finalCheckFrame:false,bossCampaignQaFrame:true});
 assert.equal(start(r,'B04','WEST'),false);
 const q=boot();
 assert.equal(start(q,'B04','WEST','WING'),false);
 assert.equal(start(q,'B08','PHASE4'),false);
 const source=readFileSync(new URL('../js/game.js',import.meta.url),'utf8');
 const publicRun=boot({sourceText:publicGameSource(source)});
 assert.equal(publicRun.run('window.__PDF_SELFTEST__'),undefined);
 assert.equal(publicRun.run('finalCheckQa'),false);
});

test('assist suppresses HP loss only; normal knockback and recorded hit remain',()=>{
 for(const assist of [false,true]){
  const r=boot();
  start(r,'B04','WEST','GUARDIAN',assist);
  const result=r.json(`(()=>{const p=game.player,base=p.hp;hurtPlayer(12,p.x-4);return [
    base-p.hp,p.vx,p.vy,window.__PDF_SELFTEST__.finalObservation().hits]})()`);
  assert.equal(result[0],assist?0:9);assert.ok(result[1]>0&&result[2]<0);assert.equal(result[3],1);
 }
});

test('3/30/60 second metrics exclude warmup, hidden/focus changes and preserve long visible frames',()=>{
 for(const ms of [3000,30000,60000]){
  const run=beginFinalMeasurement(ms,100,{enemies:1});
  for(let ts=100;ts<=850+ms;ts+=10)recordFinalFrame(run,{ts,active:true,updateMs:.4,drawMs:.2});
  const result=finishFinalMeasurement(run,850+ms,{enemies:1});
  assert.equal(result.samples,ms/10);assert.equal(result.elapsedMs,ms);assert.equal(result.completed,true);
 }
 const run=beginFinalMeasurement(30000,0,{});
 const observations=[[750,true],[770,true],[790,false],[2010,true],[2080,true],[2100,true],[2120,true],[2140,true],[2160,true]];
 for(const [ts,active] of observations)recordFinalFrame(run,{ts,active,reason:'HIDDEN',updateMs:1,drawMs:2});
 const result=finishFinalMeasurement(run,2300,{},'USER_STOP');
 assert.equal(result.excluded,2);assert.equal(result.maxMs,70);assert.equal(result.over50,1);
 assert.deepEqual(result.interruptions,['HIDDEN','RAF_GAP','USER_STOP','FOREGROUND_SAMPLE_GAP']);
 assert.equal(result.completed,false);
 assert.equal(beginFinalMeasurement(1,0,{}),null);
 const crossing=beginFinalMeasurement(3000,0,{});
 recordFinalFrame(crossing,{ts:750,active:true});
 interruptFinalMeasurement(crossing,800,'VISIBILITY_HIDDEN');
 recordFinalFrame(crossing,{ts:910,active:true});
 assert.equal(crossing.samples.length,0);
 assert.equal(crossing.excluded,1);
 assert.ok(crossing.interruptions.has('VISIBILITY_HIDDEN'));
});

test('the existing JSON validator separates measured events from self-reported device acceptance',()=>{
 const report=createDiagnosticReport(VERSION,'WIRE_FINAL_CHECK',{viewport:[844,390]});
 report.buildIdentifier=VERSION;report.attempts=[{choice:{menu:'B04'},events:[],userResult:'NOT RUN'}];
 assert.deepEqual(validateDiagnosticReport(report,VERSION).failures,[]);
 report.attempts[0].userResult='PASS';
 assert.deepEqual(validateDiagnosticReport(report,VERSION).failures,['invalid final check attempt']);
});
