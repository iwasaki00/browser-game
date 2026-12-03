import test from 'node:test';
import assert from 'node:assert/strict';
import {modeWire,moveWire,wireCourse,clearWireInput} from '../js/wire.js';
import {WORLD,SAVE_KEY} from '../js/data.js';
import {runtime} from './helpers/runtime.mjs';

const body=(x,y,vy=0)=>({classId:'RANGER',x,y,vx:0,vy,onGround:false,world:{...WORLD,width:2400,ground:260}});
const tick=(p,w,t,input={})=>moveWire(p,input,t,w,1/60);
const intersects=(p,t)=>t.some(r=>p.x+7>r.x+.001&&p.x-7<r.x+r.w-.001&&p.y+32>r.y+.001&&p.y<r.y+r.h-.001);

for(const side of [-1,1])test(`real diagonal shot and ledge climb from side ${side}`,()=>{
 const terrain=wireCourse('06').platforms,p=body(side>0?141:239,153),w=modeWire();
 const controls={up:true,right:side>0,left:side<0};
 for(let frame=0;frame<120&&!w.stats.climbs;frame++){
  tick(p,w,terrain,controls);
  assert.equal(intersects(p,terrain),false);
 }
 assert.equal(w.stats.climbs,1);
 assert.equal(p.y,115);
 assert.equal(p.onGround,true);
 assert.equal(w.target,null);
});

test('a solid obstruction stops ledge assistance and jump can cancel a climb',()=>{
 for(const obstructed of [true,false]){
  const terrain=wireCourse('06').platforms,p=body(141,153),w=modeWire();
  if(obstructed)terrain.push({x:153,y:90,w:60,h:31,wire:false});
  for(let frame=0;frame<80&&!w.climb&&!w.stats.climbFailures;frame++)tick(p,w,terrain,{up:true,right:true});
  if(!obstructed){assert.ok(w.climb);tick(p,w,terrain,{jump:true,right:true})}
  assert.equal(w.climb,null);
  assert.ok(w.stats.climbFailures>0);
  assert.equal(w.stats.climbs,0);
  assert.equal(intersects(p,terrain),false);
 }
});

for(const side of [-1,1])test(`wall reeling lifts the player on side ${side}`,()=>{
 const terrain=wireCourse('07').platforms,p=body(side>0?170:112,173),w=modeWire('PHYSICS');
 for(let n=0;n<110;n++)tick(p,w,terrain,{up:true,right:side>0,left:side<0});
 assert.ok(w.stats.wallDistance>25);
 assert.ok(p.y<148);
 assert.equal(intersects(p,terrain),false);
 tick(p,w,terrain,{jump:true,right:side<0,left:side>0});
 assert.equal(w.state,'RELEASED');
});

test('brief new upward press queues a shot; held input, expiry and pause do not',()=>{
 for(const kind of ['new','held','expiry','pause']){
  const terrain=wireCourse('08').platforms,p=body(80,116),w=modeWire('PHYSICS',kind==='expiry'?{buffer:.025}:{});
  for(let i=0;i<42;i++)tick(p,w,terrain,{up:true});
  assert.equal(w.state,'ATTACHED');
  tick(p,w,terrain,{up:kind==='held',jump:true});
  if(kind!=='held'){tick(p,w,terrain,{up:true});assert.ok(w.pending)}
  if(kind==='pause')clearWireInput(w);
  for(let i=0;i<15;i++)tick(p,w,terrain,{up:kind==='held'});
  assert.equal(w.stats.shots,kind==='new'?2:1);
  assert.equal(w.pending,null);
 }
});

test('falling can recover only when the rope hits reachable, unblocked terrain',()=>{
 for(const kind of ['clear','blocked','short']){
  const terrain=[{x:0,y:20,w:170,h:8},...(kind==='blocked'?[{x:54,y:84,w:50,h:6,wire:false}]:[])];
  const p=body(80,124,170),w=modeWire('HYBRID',kind==='short'?{max:40}:{});
  for(let i=0;i<80;i++)tick(p,w,terrain,{up:true});
  assert.equal(w.stats.recoveries,kind==='clear'?1:0);
  if(kind==='clear')assert.ok(p.y<124);
  else assert.equal(w.stats.attached,0);
  assert.equal(w.stats.numericFaults,0);
 }
});

test('combat shares the equipped weapons and pause clears the wire buffer',()=>{
 const r=runtime(null,{debug:true,recordDraw:false}),save=r.storage.get(SAVE_KEY),writes=r.writes.length;
 r.click('test-lab');r.change('wireCourse','08');r.click('wire-start');
 r.run("input.up=input.fire=true;for(let n=0;n<45;n++)update(1/60)");
 assert.equal(r.run('game.lab.wire.state'),'ATTACHED');
 assert.ok(r.run('game.lab.wire.stats.wireShots')>0);
 r.run('input.up=false;input.jump=true;update(1/60);input.jump=false;input.up=true;update(1/60)');
 assert.ok(r.run('game.lab.wire.pending'));
 r.click('pause-game');assert.equal(r.run('game.lab.wire.pending'),null);
 r.click('resume');r.key('keydown','q');
 assert.equal(r.run('game.player.weaponSlot'),1);
 assert.equal(r.storage.get(SAVE_KEY),save);
 assert.equal(r.writes.length,writes);
});

test('a short fall retry starts a fresh trial at its course spawn',()=>{
 const r=runtime(null,{debug:true,recordDraw:false});
 r.click('test-lab');r.change('wireCourse','08');r.click('wire-start');
 r.run('input.right=true;for(let i=0;i<240;i++)update(1/60)');
 assert.ok(r.run('game.player.y>game.lab.wire.fallY'));
 r.run('animationFrame(1000)');
 assert.equal(r.run('wireHistory.at(-1).stats.outcome'),'FALL');
 assert.equal(r.run('game.lab.wire.stats.retries'),1);
 assert.equal(r.run('game.player.x'),64);
 assert.equal(r.run('game.lab.wire.pending??null'),null);
});

test('lab up key changes do not cancel a held Space release input',()=>{
 const r=runtime(null,{debug:true,recordDraw:false});
 r.click('test-lab');r.click('wire-start');
 r.key('keydown',' ');r.key('keydown','ArrowUp');r.key('keyup','ArrowUp');
 assert.equal(r.run('input.jump'),true);
 r.key('keyup',' ');assert.equal(r.run('input.jump'),false);
});

test('small assisted aim correction flies to a real edge without bypassing a blocker',()=>{
 for(const kind of ['assisted','physics','blocked']){
  const p=body(80,115),w=modeWire(kind==='physics'?'PHYSICS':'CLASSIC');
  const terrain=[{x:83,y:44,w:55,h:8},...(kind==='blocked'?[{x:76,y:80,w:12,h:6,wire:false}]:[])];
  for(let i=0;i<60;i++)tick(p,w,terrain,{up:true});
  assert.equal(w.stats.attached,kind==='assisted'?1:0);
  if(kind==='assisted')assert.ok(w.aimCorrection>0&&w.aimCorrection<=6);
 }
});

test('the LAB picker equips projectile, spread, homing, explosive and deployable weapons for wire fire',()=>{
 for(const id of ['A-01','S-02','H-08','R-04','D-19','M-18']){
  const r=runtime(null,{debug:true,recordDraw:false});
  r.click('test-lab');r.click('lab-weapons',undefined,undefined,'0');
  r.get('labWeaponList').children.find(e=>e.dataset.weapon===id).listeners.click[0]();
  r.click('wire-start');
  r.run("input.up=true;for(let i=0;i<32;i++)update(1/60);input.fire=true;input.aimMode='touch';input.touchDx=1;input.touchDy=0;update(1/60)");
  assert.equal(r.run('activeEquipment()[0]'),id);
  assert.equal(r.run('game.lab.wire.stats.wireShots'),1,id);
  r.run('input.fire=false');
  if(id==='M-18'){assert.equal(r.run('game.arsenal.installations.length'),1);r.key('keydown','v')}
  r.run('for(let i=0;i<120;i++)update(1/60)');
  if(id==='M-18')assert.equal(r.run('game.arsenal.installations.length'),0);
 }
});
