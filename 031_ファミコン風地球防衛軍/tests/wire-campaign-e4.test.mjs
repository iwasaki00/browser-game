import test from 'node:test';
import assert from 'node:assert/strict';
import {runtime} from './helpers/runtime.mjs';
import {deploy} from '../tools/campaign-integration.mjs';
import {MISSIONS,SAVE_KEY} from '../js/data.js';

const classes=['RANGER','SCOUT','GUARDIAN'];
const positions={M07:[575,1810,3530,5420,7850],M08:[380,1830,3775,5820,8480]};
const anchors={M07:['mothership-support-west',...Array(3).fill('M07-1600-0'),'mothership-core-beam'],
 M08:[...Array(4).fill('M08-0-0'),'final-arena-beam']};
function launch(mission,id='RANGER',weapons=['A-01','S-02']){
 const clearedMissions=MISSIONS.slice(0,MISSIONS.findIndex(m=>m.id===mission)).map(m=>m.id);
 const r=runtime({version:2,clearedMissions,unlocked:['A-01','S-02','M-18','L-03']},{recordDraw:false,randomSeed:11001008});
 deploy(r,mission,id,weapons);
 return r;
}

for(const mission of Object.keys(positions))test(`${mission} real attachment in each area with three classes`,()=>{
 for(const id of classes)for(const [area,x] of positions[mission].entries()){
  const r=launch(mission,id);
  r.run(`const p=game.player;game.area=${area};p.x=${x};p.invuln=3600;
   if(game.area===4){startBoss();update(1/60)}
   input.up=true;for(let i=0;i<35&&game.campaignWire.state!=='ATTACHED';i++)update(1/60)`);
  assert.equal(r.run('game.campaignWire.target?.wireId'),anchors[mission][area],`${id} AREA ${area+1}`);
  assert.ok(r.run('p.x>=viewBounds(game.camera,view.zoom).left&&p.x<=viewBounds(game.camera,view.zoom).right'));
 }
});

test('M07 SCOUT transfers between the two staggered supports in both directions',()=>{
 for(const dir of [1,-1]){
  const r=launch('M07','SCOUT');
  r.run(`const p=game.player,w=game.campaignWire,dir=${dir};
   p.x=dir===1?588:659;p.invuln=3600;input.up=true;
   for(let i=0;i<35&&!w.stats.attached;i++)update(1/60);
   var first=w.target?.wireId;
   for(let i=0;i<10;i++)update(1/60);
   input.left=dir<0;input.right=dir>0;input.up=false;
   for(let i=0;i<32&&(dir>0?p.x<605:p.x>642);i++)update(1/60);
   input.jump=true;update(1/60);input.jump=false;input.fire=true;
   const target=dir>0?'mothership-support-east':'mothership-support-west';
   for(let i=0;i<55&&w.target?.wireId!==target;i++){
    input.up=dir>0?p.x>=608:p.x<=637;update(1/60);
   }
   var second=w.target?.wireId`);
  assert.equal(r.run('first'),anchors.M07[0].replace('west',dir===1?'west':'east'));
  assert.equal(r.run('second'),anchors.M07[0].replace('west',dir===1?'east':'west'));
  assert.ok(r.run('w.stats.reHits>0&&!p.onGround'),JSON.stringify({dir,...r.json('({x:p.x,y:p.y,ground:p.onGround,re:w.stats.reHits})')}));
  if(dir===1){
   r.run('for(let i=0;i<115&&!w.stats.climbs;i++)update(1/60)');
   assert.ok(r.run('w.stats.climbs>0&&p.onGround&&p.y===8'));
  }
 }
});

test('a 460px/s SCOUT and diagonal cable stop at closed M07/M08 progression gates',()=>{
 for(const mission of ['M07','M08']){
  const r=launch(mission,'SCOUT');
  r.run(`var failures=[];const tiles=game.wireGeometry??game.platforms;
   for(const gate of game.platforms.filter(t=>t.gate)){
    for(const y of [gate.y,gate.y+22,116]){
     const p={...game.player,x:gate.x-13,y,vx:460,vy:0,onGround:false};
     const w=freshCampaignWire('SCOUT');w.state='RELEASED';
     moveWire(p,{right:true},tiles,w,1/30);
     if(p.x>gate.x-7||!Number.isFinite(p.x+p.y+p.vx+p.vy))failures.push([gate.gate,y,p.x]);
    }
    const p={...game.player,x:gate.x-23,y:gate.y+48,onGround:false},w=freshCampaignWire('SCOUT');
    for(let i=0;i<12&&!w.stats.failed&&!w.stats.attached;i++)moveWire(p,{up:true,right:true},tiles,w,1/60);
    if(w.stats.failed!==1||w.stats.attached||gate.wire||Math.abs(w.anchor.x-gate.x)>4)failures.push(['hook',gate.gate]);
   }`);
  assert.deepEqual(r.json('failures'),[]);
 }
});

const scenarios=['idle','firing','attached','reel','payout','swing','released','refire','climb'];
const expected={idle:'READY',firing:'FIRING',attached:'ATTACHED',reel:'ATTACHED',payout:'ATTACHED',
 swing:'ATTACHED',released:'RELEASED',refire:'FIRING',climb:'ATTACHED',mine:'READY',crowd:'ATTACHED',WING:'READY'};
function prepareBoss(r,mission,mode,form=1){
 r.run(`game.area=4;const p=game.player;p.x=${positions[mission][4]};p.invuln=3600;
  startBoss();var boss=game.enemies.find(isBoss);
  if(game.finalDefense)resetFinalBoss(game,boss,${form},3);else resetMothershipBoss(game,boss,2,7);
  boss.hp=1;update(1/60);
  const mode='${mode}',w=game.campaignWire;
  if(w&&['firing','attached','reel','payout','swing','released','refire','crowd'].includes(mode)){
   input.up=true;
   for(let i=0;i<40&&w.state!==(mode==='firing'?'FIRING':'ATTACHED');i++)update(1/60);
  }
  if(w&&mode==='climb'){
   const beam=game.wireStructures.at(-1);
   Object.assign(p,{x:beam.x-10,y:beam.y+2,vx:0,vy:0,onGround:false});input.up=input.right=true;
   for(let i=0;i<32&&!w.climb;i++)update(1/60);
  }
  if(mode==='attached')input.up=false;
  if(mode==='payout'||mode==='swing'){input.up=false;input.down=mode==='payout';input.right=mode==='swing';update(1/60)}
  if(['released','refire'].includes(mode)){
   input.up=false;input.jump=true;update(1/60);input.jump=false;
   if(mode==='refire'){input.up=true;for(let i=0;i<16&&w.state!=='FIRING';i++)update(1/60)}
  }
  var stateAtShot=w?.state??'READY',climbing=!!w?.climb;
  input.aimMode='touch';
  if(mode==='crowd')for(let i=0;i<96;i++){input.touchDx=-1;input.touchDy=0;p.shotCd=0;shoot()}
  // Isolate the change of state at the impact; the full mission runs use
  // unmodified boss positions, health and damage.
  boss.x=p.x+(mode==='mine'?20:65);
  const core=game.finalDefense?finalCore(boss):mothershipCore(boss);
  const dx=core.x-p.x-18,dy=core.y-p.y-13,len=Math.hypot(dx,dy)||1;
  input.touchDx=dx/len;input.touchDy=dy/len;p.face=1;p.shotCd=0;shoot();
  game.grid.rebuild(game.enemies);
  if(mode==='mine')useRemoteMines();
  else for(let i=0;i<30&&!boss.dead&&!boss.transitionLeft;i++)updateShots(1/60);
 `);
 assert.equal(r.run('stateAtShot'),expected[mode]);
 if(mode==='climb')assert.ok(r.run('climbing'));
}

for(const form of [1,2])for(const mode of [...scenarios,'mine','crowd'])test(`B-08 ${form}→${form+1} with wire ${mode}`,()=>{
 const r=launch('M08','RANGER',mode==='mine'?['M-18','A-01']:['A-01','S-02']);
 prepareBoss(r,'M08',mode,form);
 assert.ok(r.run('boss.transitionLeft>0&&!boss.dead&&game.campaignWire===w&&game.shots.length+game.enemyShots.length+game.arsenal.jobs.length+game.arsenal.pending.length+game.arsenal.installations.length===0'));
 const anchor=r.run('w.target?.wireId');
 if(anchor&&!['climb','swing'].includes(mode))assert.equal(anchor,'final-arena-beam');
 r.run(`for(let i=0;i<92;i++)update(1/60)`);
 assert.equal(r.run('boss.form'),form+1);
 assert.ok(r.run('!boss.dead&&boss.hp===FINAL.formHp[boss.form-1]&&!frameFault&&game.campaignWire===w'));
 if(mode==='attached'){
  assert.equal(r.run('w.target?.wireId'),anchor);
  r.run('w.target.active=false;update(1/60)');
  assert.ok(r.run("w.state==='RELEASED'&&!w.target"));
 }
});

test('M07 and M08 safe land recovery resets an outstanding cable request',()=>{
 for(const mission of ['M07','M08']){
  const r=launch(mission);
  r.run(`const p=game.player,w=game.campaignWire;const m=game.mothership??game.finalDefense;
   Object.assign(p,{x:110,y:206,vy:120,onGround:false});input.up=true;update(1/60)`);
  assert.ok(r.run('m.rescues===1&&p.y===116&&game.campaignWire!==w&&!game.campaignWire.pending'));
  assert.equal(r.run('p.hp'),mission==='M07'?88:100);
 }
});

test('B-08 ground wave hits a stationary player and reeling evades it while firing',()=>{
 for(const reel of [false,true]){
  const r=launch('M08','GUARDIAN');
  r.run(`game.area=4;const p=game.player;p.x=8480;startBoss();const boss=game.enemies.find(isBoss);
   resetFinalBoss(game,boss,3);update(1/60);
   const w=game.campaignWire;input.up=true;
   for(let i=0;i<35&&w.state!=='ATTACHED';i++)update(1/60);
   input.up=false;boss.actionIndex=1;boss.actionWait=0;update(1/60);
   const plan=boss.attackPlan,initialHp=p.hp;
   input.up=${reel};input.fire=true;
   for(let i=0;i<104;i++)update(1/60);
   var outcome={kind:plan.kind,hp:p.hp,initialHp,shots:w.stats.wireShots,state:w.state}`);
  const outcome=r.json('outcome');
  assert.equal(outcome.kind,'wave');
  assert.ok(reel?outcome.hp===outcome.initialHp&&outcome.state==='ATTACHED'&&outcome.shots>0:
   outcome.hp<outcome.initialHp,JSON.stringify(outcome));
 }
});

test('B-08 aimed spores hit at fixed height and paying out changes the interception',()=>{
 for(const payout of [false,true]){
  const r=launch('M08','GUARDIAN');
  r.run(`game.area=4;const p=game.player;p.x=8920;startBoss();const boss=game.enemies.find(isBoss);
   resetFinalBoss(game,boss,3);update(1/60);
   const w=game.campaignWire;input.up=true;
   for(let i=0;i<115&&p.y>55;i++)update(1/60);
   input.up=false;for(let i=0;i<30;i++)update(1/60);
   boss.actionIndex=2;boss.actionWait=0;update(1/60);
   const plan=boss.attackPlan,initialHp=p.hp;
   input.down=${payout};input.fire=true;input.aimMode='touch';input.touchDx=-1;input.touchDy=0;
   var spawned=false;
   for(let i=0;i<245;i++){
    update(1/60);spawned||=game.enemyShots.some(s=>s.kind==='finalSpore');
    if(i===98)boss.actionWait=10;
   }
   var outcome={kind:plan.kind,hp:p.hp,initialHp,shots:w.stats.wireShots,state:w.state,spawned}`);
  const outcome=r.json('outcome');
  assert.ok(outcome.kind==='spore'&&outcome.spawned);
  assert.ok(payout?outcome.hp===outcome.initialHp&&outcome.state==='ATTACHED'&&outcome.shots>0:
   outcome.hp<outcome.initialHp,JSON.stringify(outcome));
 }
});

function liveSortie(r,next,id){
 r.click('select-mission',next);r.click('select-class',undefined,id);r.click('deploy');
 assert.equal(r.run('game.missionId'),next);
 assert.ok(r.run('game.time===0&&game.shots.length+game.enemyShots.length+game.arsenal.jobs.length+game.arsenal.installations.length===0'));
 r.key('keydown','ArrowRight');r.pointer('aimPad','pointerdown',{clientX:280,clientY:90});
 const raf=r.rafCount();
 r.run('for(let i=0;i<55;i++)animationFrame(10000+i*1000/60)');
 assert.ok(r.run('game.player.x>84&&game.shots.length>0&&!frameFault'));
 assert.equal(r.rafCount(),raf+55);
 r.run(`input.left=input.right=input.fire=false;input.up=true;
  if(game.missionId==='M01'){input.up=false;input.right=true;for(let i=0;i<510&&game.player.x<513;i++)update(1/60);input.up=true}
  for(let i=0;i<60&&game.campaignWire&&!game.campaignWire.stats.attached;i++)update(1/60)`);
 assert.equal(r.run('!!game.campaignWire?.stats.attached'),id!=='WING');
}

for(const mission of ['M07','M08'])for(const mode of [...scenarios,'mine','crowd','WING'])
 test(`${mission} ${mode} defeat → completion → live sortie`,()=>{
  const id=mode==='WING'?'WING':'RANGER';
  const r=launch(mission,id,mode==='mine'?['M-18','A-01']:['A-01','S-02']);
  prepareBoss(r,mission,mode,3);
  assert.ok(r.run('boss.dead&&!game.campaignWire&&(game.finalDefense??game.mothership).collapseLeft>0'));
  r.run('for(let i=0;i<65;i++)update(1/60)');
  assert.ok(r.run('!frameFault'));
  r.flush();r.flush();
  const saved=r.storage.get(SAVE_KEY),data=JSON.parse(saved);
  assert.ok(data.clearedMissions.includes(mission)&&data.campaignStats.firstRewards[mission]);
  if(mission==='M08'){
   assert.ok(data.campaignComplete&&data.campaignRewardClaimed&&data.firstEndingReached&&data.missionStats.M08);
   assert.equal(r.run('state'),'ending');
   for(let i=0;i<6;i++){assert.equal(r.run('endingPlayer.scene'),i);r.click('ending-next')}
   assert.equal(r.storage.get(SAVE_KEY),saved);
  }
  assert.equal(r.run('state'),'result');
  r.run('completeMission()');assert.equal(r.storage.get(SAVE_KEY),saved);
  r.click('mission-select');assert.equal(r.run('state'),'mission');
  if(mode==='mine')r.run("save.equipped=['A-01','S-02']");
  const next=mission==='M07'||mode==='climb'?'M08':'M01';
  liveSortie(r,next,mission==='M08'&&mode==='climb'?'SCOUT':id);
 });
