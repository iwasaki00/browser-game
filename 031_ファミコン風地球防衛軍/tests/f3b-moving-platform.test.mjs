import test from 'node:test';
import assert from 'node:assert/strict';
import {runtime} from './helpers/runtime.mjs';
import {DEFAULT_SAVE} from '../js/data.js';
import {deploy} from '../tools/campaign-integration.mjs';

const classes=['RANGER','SCOUT','GUARDIAN'];
function sortie(classId='RANGER',{mission='M04',area=2,debug=false,search}={}){
 const r=runtime({...DEFAULT_SAVE,clearedMissions:['M01','M02','M03','M04']},{debug,search,recordDraw:false,randomSeed:10417});
 if(search?.includes('debug=2'))r.click('debug2-unlock');
 deploy(r,mission,classId);
 r.run(`announceArea(${area});var p=game.player,w=activeWire(),dt=1/60;
  function ticks(n){for(let i=0;i<n;i++)update(dt)}
  if(game.sky){game.time=2;advanceSkyPlatforms({...game,player:{dead:true}},dt)}`);
 return r;
}
function cast(r,id,withRound=false){
 r.run(`var deck=game.platforms.find(t=>t.id==='${id}'),side=deck.id==='transport-2';
  Object.assign(p,side?{x:deck.x-7,y:116,onGround:true}:{x:3008,y:140,onGround:true});
  ticks(1);
  if(${withRound})game.enemyShots.push({x:p.x-44,y:p.y+21,vx:360,vy:0,w:5,h:5,life:1,damage:12,normal:false});
  input.up=true;input.right=side;
  for(let n=0;n<35&&w.state!=='ATTACHED';n++)ticks(1);
  input.up=input.right=false;`);
}

for(const id of ['transport-1','transport-2'])for(const classId of classes)test(`M04 ${id} ${classId} native cast, damage and recovery`,t=>{
 const r=sortie(classId);
 cast(r,id,true);
 assert.equal(r.run('w.anchor?.targetId'),id);
 assert.ok(r.run("!game.lab&&w.anchor.type==='MOVING_PLATFORM'&&w.anchor.generation===1"));
 r.run(`var first=[w.anchor.localX,w.anchor.localY],hp=p.hp,hit=null;
  var overlaps=0;const noOverlap=()=>!game.platforms.some(t=>t.active!==false&&p.x+7>t.x+.01&&p.x-7<t.x+t.w-.01&&p.y+32>t.y+.01&&p.y<t.y+t.h-.01);
  input.down=input.fire=true;
  for(let n=0;n<14;n++){
   const before=p.hp;ticks(1);
   if(!noOverlap())overlaps++;
   if(p.hp<before)hit={before,after:p.hp,velocity:[p.vx,p.vy],anchor:w.anchor?.targetId};
  }
  var positionError=Math.hypot(w.anchor.x-deck.x-first[0],w.anchor.y-deck.y-first[1]);
  input.down=input.fire=false;input.jump=true;ticks(1);input.jump=false;
  var release=w.movingLab.lastRelease;for(let n=0;n<75&&!p.onGround;n++)ticks(1);
  var landed=p.onGround,previous=p.x;input.left=input.fire=true;ticks(20);`);
 assert.equal(r.run('hp'),r.run('p.maxHp'));
 assert.equal(r.run('hit.before-hit.after'),classId==='GUARDIAN'?9:12);
 assert.ok(r.run('hit.velocity[1]<0&&hit.anchor===deck.id&&positionError<1e-8&&landed&&p.x<previous-10&&!frameFault&&!p.dead&&!overlaps'));
 assert.ok(r.run("release.reason==='USER_RELEASE'&&w.stats.wireShots>0"));
 const baseline=sortie(classId);
 const withoutWire=baseline.json(`(()=>{
  Object.assign(p,{x:3008,y:140,onGround:true});
  game.enemyShots.push({x:p.x-44,y:p.y+21,vx:360,vy:0,w:5,h:5,life:1,damage:12,normal:false});
  const hp=p.hp;
  for(let n=0;n<14&&p.hp===hp;n++)ticks(1);
  return {before:hp,after:p.hp,velocity:[p.vx,p.vy]};
 })()`);
 const {anchor,...hit}=r.json('hit');
 assert.deepEqual(hit,withoutWire);
 t.diagnostic(JSON.stringify(r.json('({hit,release,positionError,landed,move:p.x-previous})')));
});

for(const id of ['transport-1','transport-2'])test(`M04 ${id} approaches and climbs the real deck; pose follows a moving ledge`,t=>{
 const r=sortie();
 r.run(`const deck=game.platforms.find(t=>t.id==='${id}');
  Object.assign(p,{x:deck.x+deck.w+8,y:deck.id==='transport-1'?deck.y+4:116,onGround:false});
  ticks(1);input.up=input.left=true;
  for(let n=0;n<140&&!w.stats.climbs;n++){ticks(1);if(w.state==='ATTACHED')input.left=false}
  var local=p.x-deck.x;input.up=false;ticks(8);
  var ledge={climbs:w.stats.climbs,rides:p.onGround&&Math.abs(p.y+32-deck.y)<.01&&Math.abs(p.x-deck.x-local)<1e-6,
   joined:w.stats.attached,fault:!!frameFault};
 `);
 const row=r.json('ledge');t.diagnostic(JSON.stringify(row));
 assert.ok(row.climbs===1&&row.rides&&!row.fault);
});

test('M04 initial fall below the inlet triggers the existing rescue and 12 damage without immunity',()=>{
 const r=sortie();
 r.run(`game.sky.safeX=2940;game.sky.safeY=116;
  Object.assign(p,{x:3008,y:206,vx:0,vy:60,onGround:false});
  ticks(1);var saved=game.sky.lastRescue,returned=activeWire();
  input.left=input.fire=true;ticks(12)`);
 assert.ok(r.run('game.sky.rescues===1&&saved.x===2940&&p.hp===88&&p.x<saved.x&&game.shots.length&&returned!==w&&!returned.anchor&&!frameFault'));
});

for(const phase of [2.4,2.48])test(`M04 transport-1 at phase ${phase}: pressure releases and clears the inlet`,t=>{
 const r=sortie();
 r.run(`game.time=${phase};advanceSkyPlatforms({...game,player:{dead:true}},dt);
  Object.assign(p,{x:3113,y:130,onGround:false});
  ticks(1);input.up=input.left=true;
  var overlap=0,events=[];
  for(let n=0;n<45;n++){
   const hp=p.hp;ticks(1);
   if(w.state==='ATTACHED')input.left=false;
   if(p.hp<hp)events.push({tick:n,hp:p.hp});
   if(game.platforms.some(b=>b.active!==false&&p.x+7>b.x+.01&&p.x-7<b.x+b.w-.01&&p.y+32>b.y+.01&&p.y<b.y+b.h-.01))overlap++;
  }
  var outcome={overlap,events,joined:w.stats.attached,release:w.movingLab.lastRelease,fault:!!frameFault};`);
 const row=r.json('outcome');t.diagnostic(JSON.stringify(row));
 assert.ok(row.joined&&row.release?.reason==='CRUSH_RISK'&&row.events[0]?.hp===88&&row.overlap===0&&!row.fault);
});

test('M04 does not attach to a moving platform outside the ID registry',()=>{
 const r=sortie();
 r.run(`const fake={id:'unapproved',kind:'transport',x:2670,baseX:2670,y:84,w:100,h:10,travel:20,speed:0,solid:true,moving:true,wire:true,active:true};
  game.platforms.push(fake);game.wireGeometry.push(fake);
  Object.assign(p,{x:2700,y:116,onGround:true});ticks(1);
  input.up=true;ticks(24)`);
 assert.ok(r.run('w.stats.failed===1&&!w.stats.attached&&!w.movingLab.targets.has("unapproved")'));
});

test('M04 passive rider receives one native movement delta; SCOUT retains ground dash',()=>{
 const r=sortie('SCOUT');
 r.run(`const deck=game.platforms.find(t=>t.id==='transport-2');
  Object.assign(p,{x:deck.x+40,y:deck.y-32,onGround:true});
  var a=p.x,b=deck.x;ticks(1);var dx=p.x-a,speed=deck.x-b;
  input.special=input.right=true;ticks(1)`);
 assert.ok(r.run('Math.abs(dx-speed)<1e-8&&speed>0&&p.dashTime>0'));
});

test('M04 active deck removal and area boundary reset clear the old anchor and registry',()=>{
 const r=sortie();cast(r,'transport-1');
 assert.equal(r.run('w.anchor.targetId'),'transport-1');
 r.run('deck.active=false;ticks(1)');
 assert.ok(r.run("!w.anchor&&w.movingLab.lastRelease.reason==='TARGET_LOST'"));
 r.run('announceArea(3);ticks(1)');
 assert.ok(r.run('w!==activeWire()&&!activeWire().movingLab&&!activeWire().target&&!activeWire().pending'));
});

test('only AREA03 has an M04 allowlist; M05, WING, and wire OFF stay fixed/disabled',()=>{
 const outside=sortie('RANGER',{area:3});assert.ok(outside.run('w&&!w.movingLab'));
 const m05=sortie('RANGER',{mission:'M05'});assert.ok(m05.run('w&&!w.movingLab'));
 const wing=sortie('WING');assert.ok(wing.run('!w'));
 const off=runtime({...DEFAULT_SAVE,clearedMissions:['M01','M02','M03']},{debug:true,recordDraw:false});
 off.run('campaignWireEnabled=false');deploy(off,'M04');off.run('announceArea(2)');
 assert.ok(off.run('!activeWire()&&!game.campaignMovingPlatforms'));
});

test('debug=2 uses the same AREA03 geometry without enabling boss parts',()=>{
 const r=sortie('RANGER',{search:'?debug=2&all=1'});
 assert.deepEqual(r.json('[...w.movingLab.targets.keys()]'),['transport-1','transport-2']);
 assert.ok(r.run('!w.movingLab.boss&&URL_INVINCIBLE'));
});
