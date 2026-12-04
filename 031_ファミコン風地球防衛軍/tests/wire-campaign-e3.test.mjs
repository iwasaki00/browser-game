import test from 'node:test';
import assert from 'node:assert/strict';
import {runtime} from './helpers/runtime.mjs';
import {deploy} from '../tools/campaign-integration.mjs';
import {MISSIONS,SAVE_KEY} from '../js/data.js';

const classes=['RANGER','SCOUT','GUARDIAN'];
function launch(mission,id='RANGER',options={}){
 const previous=MISSIONS.slice(0,MISSIONS.findIndex(m=>m.id===mission)).map(m=>m.id);
 const r=runtime({version:2,clearedMissions:previous,unlocked:['A-01','S-02','M-18']},{recordDraw:false,...options});
 deploy(r,mission,id,options.weapons);
 return r;
}
const sites={
 M05:[[650,'mobile-chase-gantry'],[1520,'mobile-deck-gantry'],[3200,'M05-3000-0'],
  [4720,'M05-3000-0'],[6920,'mobile-reactor-gantry']],
 M06:[[350,'M06-0-0'],[1550,'M06-0-0'],[3250,'M06-0-0'],[5000,'M06-0-0'],[7070,'M06-0-0']]
};
for(const [mission,areas] of Object.entries(sites))test(`${mission} real attachments in every area for all ground classes`,()=>{
 for(const id of classes)for(const [area,[x,anchor]] of areas.entries()){
  const r=launch(mission,id);
  r.run(`game.area=${area};const p=game.player;p.x=${x};p.y=(game.mobile?mobileSurface(game,p.x):livingSurface(game,p.x))-32;
   p.invuln=3600;if(game.area===4){startBoss();update(1/60)}
   input.up=true;for(let i=0;i<35&&game.campaignWire.state!=='ATTACHED';i++)update(1/60)`);
  assert.equal(r.run('game.campaignWire.target?.wireId'),anchor,`${id} area ${area+1}`);
  assert.ok(r.run('p.x>=viewBounds(game.camera,view.zoom).left&&p.x<=viewBounds(game.camera,view.zoom).right'));
 }
});

test('all closed M05 hatches and M06 gates obstruct SCOUT at 460px/s and block hook traces',()=>{
 for(const mission of ['M05','M06']){
  const r=launch(mission,'SCOUT');
  r.run(`var crossings=[];
   for(const gate of game.platforms.filter(b=>b.gate)){
    // Include the open/close gates in their closed position.
    gate.active=true;
    for(const y of [gate.y,gate.y+24,116]){
     const p={...game.player,x:gate.x-13,y,vx:460,vy:0,onGround:false};
     const w=freshCampaignWire('SCOUT');w.state='RELEASED';
     moveWire(p,{right:true},game.wireGeometry??game.platforms,w,1/30);
     const a={...game.player,x:gate.x-23,y:gate.y+48,vx:0,vy:0,onGround:false};
     const cast=freshCampaignWire('SCOUT');
     for(let i=0;i<12&&!cast.stats.failed&&!cast.stats.attached;i++)
      moveWire(a,{up:true,right:true},game.wireGeometry??game.platforms,cast,1/60);
     crossings.push({gate:gate.gate,blocked:p.x<=gate.x-7,
       hookStopped:cast.stats.failed===1&&!cast.stats.attached&&!gate.wire&&Math.abs(cast.anchor.x-gate.x)<4,
       finite:Number.isFinite(p.vx+p.vy),speed:Math.hypot(p.vx,p.vy)});
    }
   }`);
  for(const row of r.json('crossings')){
   assert.ok(row.blocked&&row.hookStopped&&row.finite&&row.speed<=460.001,JSON.stringify(row));
  }
 }
});

test('M05 movable lift blocks the hook; a disappeared fixed target releases safely',()=>{
 const r=launch('M05');
 r.run(`const p=game.player,w=game.campaignWire,mover=game.platforms.find(t=>t.id==='base-lift');
  const a={...p,x:2260,y:92},cast=freshCampaignWire('RANGER');
  for(let i=0;i<12&&!cast.stats.failed;i++)moveWire(a,{up:true},game.wireGeometry,cast,1/60);
  p.x=650;input.up=true;for(let i=0;i<40&&w.state!=='ATTACHED';i++)update(1/60);
  var anchor=w.target;anchor.active=false;input.up=false;update(1/60)`);
 assert.ok(r.run("cast.stats.failed===1&&cast.stats.attached===0&&!mover.wire&&anchor.wireId==='mobile-chase-gantry'&&w.state==='RELEASED'&&!w.target"));
});

test('SCOUT transfers between fixed M05 deck beams and lands above the original deck',()=>{
 const r=launch('M05','SCOUT');
 r.run(`game.area=1;const p=game.player,w=game.campaignWire;
  Object.assign(p,{x:1591,y:92,onGround:true,invuln:3600});input.up=true;
  for(let i=0;i<35&&w.state!=='ATTACHED';i++)update(1/60);
  var first=w.target?.wireId;input.up=false;input.right=true;
  for(let i=0;i<75&&p.x<1619;i++)update(1/60);
  input.jump=true;update(1/60);input.jump=false;
  for(let i=0;i<45&&w.target?.wireId!=='mobile-deck-crossbeam';i++){input.up=p.x>=1645;update(1/60)}
  var second=w.target?.wireId,chain=w.stats.reHits;
  input.up=input.right=false;input.jump=true;update(1/60);input.jump=false;
  for(let i=0;i<60&&!p.onGround;i++)update(1/60)`);
 assert.equal(r.run('first'),'mobile-deck-gantry');
 assert.equal(r.run('second'),'mobile-deck-crossbeam');
 assert.ok(r.run('chain>0&&p.onGround&&p.y===92'));
});

test('RANGER reels along the fixed M05 engine ceiling side inside the hatch approach',()=>{
 const r=launch('M05');
 r.run(`game.area=1;const p=game.player,w=game.campaignWire;
  Object.assign(p,{x:2989,y:26,onGround:false,invuln:3600});
  input.up=input.right=true;
  for(let i=0;i<35&&!w.stats.attached;i++)update(1/60);
  var anchor=w.target?.wireId,side=w.wallSide;
  input.right=false;
  for(let i=0;i<12;i++)update(1/60)`);
 assert.equal(r.run('anchor'),'M05-3000-0');
 assert.equal(r.run('side'),-1);
 assert.ok(r.run('w.stats.wallTime>0'));
});

test('M05 opening a hatch while a shot is in flight allows it to reach the fixed ceiling',()=>{
 const r=launch('M05','SCOUT');
 r.run(`game.area=1;const p=game.player,w=game.campaignWire;
  Object.assign(p,{x:2900,y:92,vx:0,vy:0,onGround:true});p.invuln=3600;
  input.up=input.right=true;
  for(let i=0;i<8&&w.state!=='FIRING';i++)update(1/60);
  var firing=w.state,gate=game.platforms.find(b=>b.gate==='turrets'),closed=gate.active;
  const [a,b]=game.mobile.devices.filter(e=>e.partKind==='turret');
  damageEnemy(a,999);var firstStillClosed=gate.active;
  damageEnemy(b,999);var bothOpen=!gate.active;input.right=false;
  for(let i=0;i<30&&w.state==='FIRING';i++)update(1/60)`);
 assert.equal(r.run('firing'),'FIRING');
 assert.ok(r.run("closed&&firstStillClosed&&bothOpen&&w.target?.wireId==='M05-3000-0'"));
});

test('M06 noncontact is unaffected, contact drifts once, and all classes can reel out while firing',()=>{
 for(const id of classes){
  const r=launch('M06',id);
  r.run(`game.area=2;const p=game.player,w=game.campaignWire;
   p.x=3250;p.invuln=3600;const x=p.x;update(1/60);var idleDrift=p.x-x;
   input.up=true;for(let i=0;i<35&&w.state!=='ATTACHED';i++)update(1/60);
   input.up=false;input.down=true;for(let i=0;i<20;i++)update(1/60);
   const wetX=p.x;update(1/60);var attachedDrift=p.x-wetX;
   var wet=p.y+32>=128;
   input.down=false;input.up=input.fire=true;input.aimMode='touch';input.touchDx=1;input.touchDy=0;
   for(let i=0;i<70&&p.y+32>=128;i++)update(1/60);
   var exit={y:p.y,wire:w.state,shots:w.stats.wireShots,hp:p.hp};
   input.up=false;const dryX=p.x,velocity=p.vx;applyLivingFlow(game,1/60);
   var dryDrift=p.x-dryX;var unchangedVelocity=velocity===p.vx`);
  assert.ok(Math.abs(r.run('idleDrift')-.4)<1e-6,id);
  assert.ok(r.run('wet&&attachedDrift>.01&&attachedDrift<.45&&dryDrift===0&&unchangedVelocity'),id);
  const exit=r.json('exit');
  assert.ok(exit.y+32<128&&exit.wire==='ATTACHED'&&exit.shots>0,id+JSON.stringify(exit));
  assert.equal(exit.hp,r.run('p.maxHp'));
 }
});

test('a closing M06 pulse gate releases a rope crossing it without trapping the player',()=>{
 const r=launch('M06','SCOUT');
 r.run(`game.area=1;const p=game.player,w=game.campaignWire;
  Object.assign(p,{x:1755,y:116,invuln:3600});input.up=input.right=true;
  for(let i=0;i<10&&w.state!=='FIRING';i++)update(1/60);
  input.right=false;
  for(let i=0;i<35&&!w.stats.attached;i++)update(1/60);
  var across=w.anchor.x>1824&&p.x<1793;input.up=false;
  game.living.pulseOverride='CLOSED';update(1/60)`);
 assert.ok(r.run("across&&game.platforms.find(b=>b.gate==='pulse-1').active&&w.stats.collisionAborts===1&&!w.target"));
});

test('M06 a real hazard still damages an attached player and falling rescue clears input in both missions',()=>{
 const r=launch('M06');
 r.run(`game.area=2;const p=game.player,w=game.campaignWire;p.x=3250;input.up=true;
  for(let i=0;i<35&&w.state!=='ATTACHED';i++)update(1/60);
  input.up=false;var attached=w.state;
  game.living.hazards.push({x:p.x,y:88,w:44,h:60,life:.2,damage:18,hit:false});update(1/60)`);
 assert.equal(r.run('attached'),'ATTACHED');
 assert.equal(r.run('p.hp'),82);
 for(const mission of ['M05','M06']){
  const a=launch(mission);
  a.run(`const p=game.player,w=game.campaignWire;
   Object.assign(p,{x:450,y:206,vy:120,onGround:false});input.up=true;update(1/60)`);
  assert.ok(a.run('(game.living??game.mobile).rescues===1&&p.hp===88&&game.campaignWire!==w&&!game.campaignWire.pending'));
 }
});

test('reel and payout evade an actual enemy shot while firing, with stationary hit controls',()=>{
 for(const [mission,x] of [['M05',650],['M06',350]])for(const mode of ['reel','payout']){
  for(const evade of [false,true]){
   const r=launch(mission);
   r.run(`const p=game.player,w=game.campaignWire;p.x=${x};input.up=true;
    for(let i=0;i<40&&w.state!=='ATTACHED';i++)update(1/60);
    if('${mode}'==='payout')for(let i=0;i<30&&p.y>67;i++)update(1/60);
    input.up=false;
    for(let i=0;i<25;i++)update(1/60);
    const hp=p.hp,shots=w.stats.wireShots;
    enemyFire({type:'assaultroller',x:p.x-85,y:p.y+5,h:20},135);
    const trajectory={...game.enemyShots.at(-1)};
    input.up=${evade&&mode==='reel'};input.down=${evade&&mode==='payout'};input.fire=true;
    for(let i=0;i<47;i++)update(1/60);
    var result={hp,pHp:p.hp,wire:w.state,fired:w.stats.wireShots>shots,
      horizontal:Math.abs(trajectory.vy)<.01,speed:trajectory.vx}`);
   const result=r.json('result');
   assert.ok(result.horizontal&&result.speed===135,JSON.stringify(result));
   assert.ok(evade?result.pHp===result.hp&&result.wire==='ATTACHED'&&result.fired:result.pHp<result.hp,
    JSON.stringify({mission,mode,evade,...result}));
  }
 }
});

test('LAB checkpoints for E3 are opt-in and do not write ordinary storage',()=>{
 const r=runtime(null,{debug:true,recordDraw:false}),raw=r.storage.get(SAVE_KEY),writes=r.writes.length;
 r.click('test-lab');r.change('labPreset','GUARDIAN');r.change('labStageMission','M06');r.change('labStageArea','2');
 r.change('labCampaignWire','',true);r.click('lab-stage-start');
 assert.ok(r.run("game.missionId==='M06'&&game.area===2&&game.campaignWire?.profile==='CLASS SPECIFIC'"));
 assert.equal(r.storage.get(SAVE_KEY),raw);
 assert.equal(r.writes.length,writes);
});

const defeatInputs=['idle','firing','attached','reel','payout','swing','released','refire','mine','crowd','climb'];
for(const mission of ['M05','M06']){
 const scenarios=defeatInputs.filter(mode=>mode!=='climb'||mission==='M05');
 for(const mode of [...scenarios,'WING'])test(`${mission} ${mode}: real damage, collapse, save and next live sortie`,()=>{
  const id=mode==='WING'?'WING':'RANGER',next=mission==='M05'?'M06':'M07';
  const r=launch(mission,id,{weapons:mode==='mine'?['M-18','A-01']:['A-01','S-02']});
  r.run(`game.area=4;const p=game.player;p.x=${sites[mission][4][0]};p.invuln=3600;
   startBoss();var boss=game.enemies.find(isBoss);
   if(game.mobile)resetMobileBoss(game,boss,'OPEN');else resetLivingBoss(game,boss,'OPEN');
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
   boss.x=p.x+(mode==='mine'?20:55);
   const core=game.mobile?mobileCore(boss):livingCore(boss);
   const dx=core.x-p.x-18,dy=core.y-p.y-13,len=Math.hypot(dx,dy)||1;
   input.touchDx=dx/len;input.touchDy=dy/len;p.face=1;p.shotCd=0;shoot();
   game.grid.rebuild(game.enemies);
   if(mode==='mine')useRemoteMines();
   else for(let i=0;i<30&&!boss.dead;i++)updateShots(1/60);
  `);
  const expected={idle:'READY',firing:'FIRING',attached:'ATTACHED',reel:'ATTACHED',payout:'ATTACHED',swing:'ATTACHED',
   released:'RELEASED',refire:'FIRING',mine:'READY',crowd:'ATTACHED',climb:'ATTACHED',WING:'READY'};
  assert.equal(r.run('stateAtShot'),expected[mode]);
  if(mode==='climb')assert.ok(r.run('climbing'));
  assert.ok(r.run('boss.dead&&!game.campaignWire'));
  assert.ok(r.run('(game.mobile??game.living).collapseLeft>0'));
  r.flush();r.flush();
  assert.equal(r.run('state'),'result');
  const saved=r.storage.get(SAVE_KEY);
  assert.ok(JSON.parse(saved).clearedMissions.includes(mission));
  r.run('completeMission()');assert.equal(r.storage.get(SAVE_KEY),saved);
  r.click('mission-select');r.click('select-mission',next);r.click('deploy');
  assert.equal(r.run('game.missionId'),next);
  assert.equal(r.run('!!game.campaignWire'),id!=='WING');
  if(mode==='mine')r.key('keydown','q');
  r.key('keydown','ArrowRight');r.pointer('aimPad','pointerdown',{clientX:280,clientY:90});
  const raf=r.rafCount();
  r.run('for(let i=0;i<55;i++)animationFrame(10000+i*1000/60)');
  assert.ok(r.run('game.player.x>84&&game.shots.length>0&&!frameFault'));
  assert.equal(r.rafCount(),raf+55);
 });
}
