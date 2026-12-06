import test from 'node:test';
import assert from 'node:assert/strict';
import {runtime} from './helpers/runtime.mjs';
import {routeFor} from './helpers/campaign-routes.mjs';
import {SAVE_KEY} from '../js/data.js';

function start(course,cls='GUARDIAN',setup=()=>{}){
 const r=runtime(null,{debug:true,recordDraw:false,randomSeed:10417});
 r.click('test-lab');r.change('wireClass',cls);
 setup(r);
 r.change(course.startsWith('M')?'bossAnchorCourse':'integrationCourse',course);
 r.click(course.startsWith('M')?'boss-anchor-start':'integration-start');
 r.run('var w=activeWire(),p=game.player,b=w.movingLab.boss,e=b.actor');
 return r;
}
const cast=`input.up=true;for(let i=0;i<40&&!w.stats.attached;i++)update(1/60);input.up=false;
 function alone(n=1){for(let i=0;i<n;i++)update(1/60)}`;

for(const cls of ['RANGER','GUARDIAN'])test(`${cls}: 20 platform side crushes use the existing damage path`,t=>{
 for(let i=0;i<20;i++){
  const r=runtime(null,{debug:true,recordDraw:false,randomSeed:10417});
  r.click('test-lab');r.change('wireClass',cls);r.change('movingCourse','19');r.click('moving-start');
  const row=r.json(`(()=>{
   const w=activeWire(),p=game.player,m=w.movingLab.movers[0];
   game.lab.invincible=false;m.x=m.target.x=64;
   game.platforms.push({x:128,y:115,w:30,h:10,solid:true,wire:false});
   Object.assign(p,{x:144,y:83,onGround:true});
   let maxX=p.x;
   for(let n=0;n<100;n++){update(1/60);maxX=Math.max(maxX,p.x)}
   return {damage:p.maxHp-p.hp,crushes:w.movingLab.counters.crushes,maxX,dead:p.dead,fault:!!frameFault,numeric:w.stats.numericFaults};
  })()`);
  assert.ok(row.maxX<=151&&row.crushes>0&&row.damage>0&&!row.dead&&!row.fault&&row.numeric===0,JSON.stringify(row));
 }
 t.diagnostic(JSON.stringify({classId:cls,condition:'side crush against fixed wall',damageWithoutCrossing:20}));
});

for(const cls of ['RANGER','GUARDIAN'])test(`${cls}: 20 shutter interruptions, normal mobility and reattachment`,t=>{
 for(let i=0;i<20;i++){
  const r=start('33',cls),writes=r.writes.length;
  r.run(`const gate=game.platforms.find(v=>v.integrationGate);
   Object.assign(gate,{x:55,y:92,w:18,h:5});
   ${cast}
   while(game.time<2.68)update(1/60);
   var ended=w.movingLab.lastRelease.reason==='ROPE_OBSTRUCTED'&&!w.anchor&&p.y>=97;
   var x0=p.x;input.right=true;alone(10);input.right=false;var moved=p.x>x0+4;
   input.left=true;while(p.x>64.5&&game.time<3.8)alone();input.left=false;
   while(game.time<4.03)alone();
   input.up=true;alone(14)`);
  assert.ok(r.run('ended&&moved&&w.stats.attached===2&&w.target?.bossPart&&!w.stats.numericFaults&&!frameFault'),JSON.stringify(r.json('[ended,moved,p.x,w.state,w.stats.attached,w.movingLab.lastRelease]')));
  assert.equal(r.writes.length,writes);
 }
 t.diagnostic(JSON.stringify({classId:cls,condition:'ROPE_OBSTRUCTED',recoveredAndReattached:20}));
});

test('GUARDIAN: 20 armored part losses from real bullets with landing and a fresh fixed cast',t=>{
 for(let i=0;i<20;i++){
  const r=start('34');
  r.run(`${cast}
   const part=w.target.entity;input.up=true;alone(13);input.up=false;
   for(let n=0;n<130&&!part.dead;n++){
    const dx=part.x-(p.x+(p.face>0?18:-3)),dy=part.y+part.h/2-p.y-13,d=Math.hypot(dx,dy)||1;
    Object.assign(input,{aimMode:'touch',touchDx:dx/d,touchDy:dy/d,fire:true});alone();
   }
   input.fire=false;
   var released=part.dead&&!w.target&&w.movingLab.lastRelease.reason==='BOSS_PART_DESTROYED';
   for(let n=0;n<55&&!p.onGround;n++)alone();
   var landed=p.onGround;
   alone();input.up=true;alone(30)`);
  assert.ok(r.run("released&&landed&&w.target?.id==='recovery-overhead'&&w.movingLab.integration.counters.lossReconnectionsOnGround===1&&w.movingLab.integration.counters.lossReconnectionsInAir===0&&!frameFault"),JSON.stringify(r.json('[released,landed,p.x,w.target?.id]')));
 }
 t.diagnostic('20/20 part destruction, landing and independent recast');
});

for(const id of ['M04','M05','M07'])test(`${id}: a live outer-shell tether cannot bypass objectives; actual shots finish the encounter`,t=>{
 const r=start(id,'GUARDIAN'),saved=r.storage.get(SAVE_KEY),writes=r.writes.length;
 r.run(`Object.assign(p,{x:b.parts[0].x,y:116,onGround:true});
  ${cast}
  var attached=w.anchor?.type==='BOSS_PART',anchor=[w.anchor?.x,w.anchor?.y];
  const before=e.hp,devices=[...e.activeParts];
  damageEnemy(e,9999,{type:'rocket'});
  var blocked=before===e.hp&&devices.every(d=>!d.dead),stageOrder=[];
  input.jump=true;alone();input.jump=false;
  for(let n=0;n<24000&&state==='play'&&!e.dead&&!p.dead;n++){
   ${routeFor(id)}
   update(1/60);
   const row=devices.map(d=>[d.partKind,d.dead]),phase=e.skyPhase??e.mobilePhase??e.hpPhase;
   if(JSON.stringify(row)!==JSON.stringify(stageOrder.at(-1)?.parts))stageOrder.push({tick:n,parts:row,phase,hp:e.hp});
  }`);
 r.flush();r.flush();
 const row=r.json('({attached,anchor,blocked,stageOrder,defeated:e.dead,result:game.lab.run.outcome,clear:game.clear,detached:!w.anchor,fault:!!frameFault})');
 assert.ok(row.attached&&row.blocked&&row.defeated&&row.result==='BOSS_DEFEATED'&&row.detached&&!row.fault,JSON.stringify(row));
 assert.equal(r.storage.get(SAVE_KEY),saved);assert.equal(r.writes.length,writes);
 t.diagnostic(JSON.stringify(row));
});

test('B-08: due storm damage and form transition share one update; stale jobs/installations are discarded',t=>{
 const r=start('M08','RANGER',h=>h.change('labFinalNodes','3'));
 r.run(`Object.assign(p,{x:b.parts[0].x,y:116,onGround:true});
  ${cast}
  var before=w.anchor?.type;
  e.hp=1;
  const arsenal=game.arsenal,storm=weapon('T-16'),mine=weapon('M-18');
  fireExpanded(game,mine,{x:p.x,y:p.y+13},{x:e.x,y:140},weaponAPI);
  fireExpanded(game,storm,{x:p.x,y:p.y+13},{x:e.x,y:e.y+e.h/2},weaponAPI);
  var jobs0=arsenal.jobs.length,mines0=arsenal.installations.length;
  var t0=game.time;update(1/60);
  var row={before,jobs0,mines0,seconds:game.time-t0,transition:e.transitionLeft,reason:w.movingLab.lastRelease?.reason,
    jobs:game.arsenal.jobs.length,installations:game.arsenal.installations.length,shots:game.shots.length,fault:!!frameFault};
  alone(130);row.form=e.form;row.staleAnchor=!!w.target;`);
 const row=r.json('row');
 assert.ok(row.before==='BOSS_PART'&&row.mines0===1&&row.jobs0===1&&row.seconds>0&&row.transition>0&&row.reason==='BOSS_PHASE_INVALIDATED'&&row.jobs===0&&row.installations===0&&row.shots===0&&row.form===2&&!row.staleAnchor&&!row.fault,JSON.stringify(row));
 t.diagnostic(JSON.stringify({update:1,...row}));
});

test('COURSE35: one remote blast destroys the linked armor and boss with other shots/installations live',t=>{
 const r=start('35');
 r.run(`${cast}
  const part=w.target.entity,mine=weapon('M-18'),turret=weapon('D-19'),meteor=weapon('M-20'),bolt=weapon('P-12');
  e.hp=1;
  fireExpanded(game,mine,{x:p.x,y:p.y+13},{x:e.x,y:56},weaponAPI);
  fireExpanded(game,turret,{x:p.x,y:p.y+13},{x:e.x,y:56},weaponAPI);
  fireExpanded(game,meteor,{x:p.x,y:p.y+13},{x:e.x,y:56},weaponAPI);
  Object.assign(game.arsenal.installations.find(v=>v.type==='mine'),{x:87,y:57});
  for(let i=0;i<36;i++)fireExpanded(game,bolt,{x:450,y:50+i%2},{x:650,y:50+i%2},weaponAPI);
  var oldShots=game.shots.length,oldInstallations=game.arsenal.installations.length;
  const fireBefore=shoot;
  // Inject the normal remote action at the first firing callback of this
  // update. The live UI generally dispatches it between update calls.
  shoot=()=>{shoot=fireBefore;useRemoteMines();input.fire=false};
  input.fire=true;const before=game.time;alone();
  var snapshot={seconds:game.time-before,partDead:part.dead,bossDead:e.dead,anchor:!!w.anchor,
   oldShots,oldInstallations,shots:game.shots.length,installations:game.arsenal.installations.length,
   jobs:game.arsenal.jobs.length,reason:w.movingLab.lastRelease?.reason,fault:!!frameFault};`);
 const row=r.json('snapshot');
 assert.ok(row.oldShots===36&&row.oldInstallations===2&&row.partDead&&row.bossDead&&!row.anchor&&row.shots===0&&row.installations===0&&row.jobs===0&&!row.fault,JSON.stringify(row));
 t.diagnostic(JSON.stringify({update:1,...row}));
});

test('COURSE35: a timed generation change during flight only allows the current target',t=>{
 const r=start('35');
 r.run(`const lab=w.movingLab,actor=b.actor;
  Object.assign(p,{x:64,y:116,onGround:true});
  // The real flight is in progress before the real timed phase event.
  while(game.time<2.925)update(1/60);
  input.up=true;for(let i=0;i<3;i++)update(1/60);
  var flying=w.state==='FIRING',old=b.parts[0];
  while(game.time<3.45)update(1/60);
  var stateAfter=w.state,attached=w.target?.id??null,row={flying,events:lab.integration.events,changed:old!==b.parts[0],stateAfter,attached,stale:w.target===old};
  input.up=false;input.jump=!!w.target;update(1/60);input.jump=false;
  for(let i=0;i<15;i++)update(1/60);
  input.up=true;for(let i=0;i<40&&!w.anchor?.targetId;i++)update(1/60);
  row.finalTarget=w.anchor?.targetId;row.newGeneration=lab.generations.get(b.parts[0]);row.fault=!!frameFault;`);
 const row=r.json('row');
 assert.ok(row.flying&&row.changed&&!row.stale&&row.newGeneration===2&&row.finalTarget?.includes(':WEST')&&!row.fault,JSON.stringify(row));
 assert.ok(r.run('w.target===b.parts[0]'));
 t.diagnostic(JSON.stringify(row));
});
