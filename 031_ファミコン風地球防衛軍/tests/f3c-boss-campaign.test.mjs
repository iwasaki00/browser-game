import assert from 'node:assert/strict';
import test from 'node:test';
import {CAMPAIGN_BOSS_ANCHORS,CAMPAIGN_BOSS_QA} from '../js/boss-anchor.js';
import {DEFAULT_SAVE,MISSIONS,SAVE_KEY} from '../js/data.js';
import {runtime} from './helpers/runtime.mjs';
import {deploy,drive} from '../tools/campaign-integration.mjs';

const classes=['RANGER','SCOUT','GUARDIAN'];
function fixture(mission,classId,{search='?debug=1&selftest=1',bossCampaignQaFrame=true,form=1,side=0,round=false,wire=true,hp=null,nodesCleared=false}={}){
 const seed={...DEFAULT_SAVE,clearedMissions:MISSIONS.slice(0,Number(mission.slice(1))-1).map(m=>m.id)};
 const r=runtime(seed,{search,bossCampaignQaFrame,recordDraw:false});
 if(search.includes('selftest=1'))r.run(`save=sanitizeSave(${JSON.stringify(seed)})`);
 if(search==='?debug=2')r.click('debug2-unlock');
 if(!wire)r.run('campaignWireEnabled=false');
 deploy(r,mission,classId);
 r.run(`announceArea(4);startBoss();
  var p=game.player,w=activeWire(),actor=game.enemies.find(isBoss),dt=1/60;
  if(game.finalDefense&&(${form}>1||${nodesCleared}))resetFinalBoss(game,actor,${form},3);
  if(game.sky&&${form}>1)resetSkyBossPhase(game,actor,${form});
  if(game.mobile&&${form}===3)resetMobileBoss(game,actor,'OPEN');
  if(game.mothership&&${form}===3)resetMothershipBoss(game,actor,3,7);
  if(${hp}!==null)actor.hp=${hp};
  configureCampaignBossWire(game);
  var trial=w?.movingLab?.boss,part=trial?.parts[${side}];
  if(part)Object.assign(p,{x:part.x,y:116,onGround:true});
  if(${round})game.enemyShots.push({x:p.x-82,y:p.y+28,vx:220,vy:0,w:5,h:5,life:1,damage:12,normal:false});
  function ticks(n){for(let i=0;i<n;i++){update(dt);draw()}}
  function cast(){ticks(1);input.up=true;for(let n=0;n<24&&w.state!=='ATTACHED';n++)ticks(1);input.up=false}
  function aimAtBoss(){
   const dx=actor.x-(p.x+(p.face>0?18:-3)),dy=actor.y+actor.h/2-p.y-13,d=Math.hypot(dx,dy)||1;
   Object.assign(input,{aimMode:'touch',touchDx:dx/d,touchDy:dy/d,fire:true});
  }
 `);
 return r;
}

test('public registry empty and URL alone cannot enable campaign boss anchors',()=>{
 assert.deepEqual(Object.keys(CAMPAIGN_BOSS_ANCHORS),[]);
 for(const [mission,classId,search,frame,wire] of [
  ['M01','RANGER','',true,true],['M01','RANGER','?debug=1',true,true],
  ['M01','RANGER','?debug=1&selftest=1',false,true],['M01','RANGER','?debug=2',true,true],
  ['M01','WING','?debug=1&selftest=1',true,true],['M01','SCOUT','?debug=1&selftest=1',true,false],
  ['M06','RANGER','?debug=1&selftest=1',true,true]
 ]){
  const r=fixture(mission,classId,{search,bossCampaignQaFrame:frame,wire});
  assert.equal(r.run('trial'),undefined,`${mission}/${classId}/${search}/${frame}/${wire}`);
 }
});

for(const [mission,candidate] of Object.entries(CAMPAIGN_BOSS_QA))
for(const form of candidate.forms)for(const classId of classes)for(const side of [0,1]){
 test(`${mission} form ${form} ${classId} ${candidate.parts[side]} real campaign cast, recovery and fire`,()=>{
  const r=fixture(mission,classId,{form,side});
  const saved=r.storage.get(SAVE_KEY);
  r.run('cast()');
  assert.equal(r.run('w.anchor?.type'),'BOSS_PART',JSON.stringify(r.json('({part:part&&[part.x,part.y],trial:!!trial,p:[p.x,p.y],area:game.area,state:w.state,stats:w.stats,active:w===activeWire()})')));
  assert.equal(r.run('w.target?.partId'),candidate.parts[side]);
  r.run('input.down=input.fire=true;ticks(6);input.down=input.fire=false');
  assert.ok(r.run("!game.lab&&!p.dead&&w.stats.wireShots>0&&w.error<=.05&&w.stats.numericFaults===0"));
  if(['M01','M02','M03'].includes(mission))assert.ok(r.run('trial.contactDamage>0'));
  assert.ok(r.run("w.movingLab.boss.parts.every(part=>!game.platforms.includes(part))"));
  assert.ok(r.run("!w.movingLab.boss.parts.some(part=>part.partId==='CORE'&&!bossPartReason(w.movingLab,part))"));
  r.run('input.jump=true;ticks(1);input.jump=false;input.left=true;ticks(12)');
  assert.equal(r.run('w.movingLab.lastRelease.reason'),'USER_RELEASE');
  assert.ok(r.run('Number.isFinite(p.x+p.y+p.vx+p.vy)&&!frameFault'));
  assert.equal(r.storage.get(SAVE_KEY),saved);
 });
}

for(const form of [1,2])test(`B08 form ${form}: shield or generation lifecycle at low HP`,()=>{
 const r=fixture('M08','RANGER',{form,hp:4});
 // Form 1 still needs real node hits. With both nodes intact, a low-HP core shot cannot advance it.
 r.run(`cast();var generation=w.anchor.generation;
  for(let n=0;n<${form===1?90:240}&&actor.form<=${form}&&!p.dead;n++){aimAtBoss();ticks(1)}`);
 if(form===1){
  assert.ok(r.run('actor.form===1&&actor.hp===4&&game.finalDefense.devices.filter(e=>!e.dead).length===2'));
 }else{
  assert.ok(r.run("actor.form===3&&!p.dead&&!frameFault&&w.movingLab.generations.get(part)>generation"));
  assert.equal(r.run('w.movingLab.lastRelease.reason'),'BOSS_PHASE_INVALIDATED');
 }
});

for(const id of Object.keys(CAMPAIGN_BOSS_QA))test(`${id} real final shot while attached through result and next sortie`,()=>{
 const next=MISSIONS[Number(id.slice(1))]?.id??'M08';
 const r=fixture(id,'RANGER',{form:['M04','M05','M07','M08'].includes(id)?3:1,hp:4});
 const before=r.storage.get(SAVE_KEY);
 if(id!==next)assert.equal(r.run(`canPlayMission('${next}',save)`),false);
 r.run(`cast();
  for(let n=0;n<600&&!game.clear&&!p.dead;n++){if(!actor.dead)aimAtBoss();ticks(1)}`);
 assert.ok(r.run('actor.dead&&trial.defeated&&trial.parts.length===0&&w.movingLab.targets.size===0&&!activeWire()&&!frameFault'));
 assert.equal(r.run('w.movingLab.lastRelease.reason'),'BOSS_DEFEATED');
 r.flush();r.flush();
 if(id==='M08'){
  const scenes=[];
  for(let i=0;i<6;i++){assert.equal(r.run('state'),'ending');scenes.push(r.run('endingPlayer.scene'));r.click('ending-next')}
  assert.deepEqual(scenes,[0,1,2,3,4,5]);
 }
 assert.equal(r.run('state'),'result');
 r.click('mission-select');
 assert.equal(r.run('state'),'mission');
 assert.ok(r.run(`canPlayMission('${next}',save)&&JSON.parse(diagnosticStorage.getItem(SAVE_KEY)).clearedMissions.includes('${id}')`));
 if(id==='M08'){
  r.click('ending-replay');assert.equal(r.run('state'),'ending');r.click('ending-skip');assert.equal(r.run('state'),'mission');
 }
 deploy(r,next);
 r.run('input.right=input.fire=true;ticks(12)');
 assert.ok(r.run('game.player.x>64&&game.shots.length>0&&!frameFault'));
 assert.equal(r.storage.get(SAVE_KEY),before);
});

test('M04 projectile avoidance compares four inputs from the same seeded shot',t=>{
 const rows={};
 for(const [name,controls] of [['static',''],['reel','input.up=true'],['payout','input.down=true'],['release','input.jump=input.right=true']]){
  const r=fixture('M04','RANGER',{round:true});
  r.run(`cast();var startHp=p.hp,startX=p.x,startY=p.y;ticks(2);${controls};input.fire=true;ticks(45)`);
  rows[name]=r.json('({damage:startHp-p.hp,dx:p.x-startX,dy:p.y-startY,attached:w.state==="ATTACHED",wireShots:w.stats.wireShots,hits:w.stats.hits,failed:!!frameFault})');
  assert.equal(rows[name].failed,false);
 }
 t.diagnostic(JSON.stringify(rows));
 assert.ok(rows.static.damage>0);
 assert.ok(Object.values(rows).some(row=>row.damage===0));
});

for(const form of [1,2])test(`B08 form ${form} queued lightning invalidates the attached generation in the same update`,()=>{
 const r=fixture('M08','RANGER',{form,hp:1,nodesCleared:true});
 r.run(`cast();var wasAttached=w.anchor?.type==='BOSS_PART',before=w.anchor.generation;
  var muzzle={x:p.x,y:p.y+13},center={x:actor.x,y:actor.y+actor.h/2};
  fireExpanded(game,weapon('M-18'),muzzle,{x:p.x,y:140},weaponAPI);
  fireExpanded(game,weapon('T-16'),muzzle,center,weaponAPI);
  var beforeUpdate=[game.arsenal.installations.length,game.arsenal.jobs.length];
  ticks(1);
  var afterUpdate={transition:actor.transitionLeft,reason:w.movingLab.lastRelease.reason,
   attached:!!w.target,jobs:game.arsenal.jobs.length,mines:game.arsenal.installations.length,shots:game.shots.length};
  ticks(130)`);
 assert.ok(r.run(`wasAttached&&afterUpdate.transition>0&&actor.form===${form+1}&&!frameFault&&w.movingLab.generations.get(part)>before`));
 assert.deepEqual(r.json('beforeUpdate'),[1,1]);
 const {transition,...rest}=r.json('afterUpdate');
 assert.deepEqual(rest,{reason:'BOSS_PHASE_INVALIDATED',attached:false,jobs:0,mines:0,shots:0});
});

for(const id of ['M04','M05','M07','M08'])test(`${id}: real campaign objectives remain mandatory after an outer-shell cast`,()=>{
 const r=fixture(id,'GUARDIAN');
 r.run(`var startHp=actor.hp;cast();
  for(let n=0;n<40;n++){aimAtBoss();ticks(1)}`);
 assert.ok(r.run("w.stats.wireShots>0&&actor.hp===startHp&&actor.activeParts.every(part=>!part.dead)"));
 r.run('input.jump=true;ticks(1);input.jump=false');
 const result=drive(r,id,{assist:true,maxSeconds:300});
 assert.ok(result.bossDefeated,JSON.stringify(result));
 assert.ok(r.run("actor.activeParts.every(part=>part.dead)&&!activeWire()&&!frameFault"));
});
