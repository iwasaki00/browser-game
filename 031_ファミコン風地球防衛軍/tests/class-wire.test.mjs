import test from 'node:test';
import assert from 'node:assert/strict';
import {runtime} from './helpers/runtime.mjs';
import {SAVE_KEY,WORLD} from '../js/data.js';
import {CLASS_WIRE_KEY,createClassWire,modeWire,moveWire,wireCourse} from '../js/wire.js';

const classes=['RANGER','SCOUT','GUARDIAN'];
const modes=['CLASSIC','PHYSICS','HYBRID'];
function vertical(id){
 const course=wireCourse('11'),w=createClassWire('HYBRID',id);
 const p={...course.start,classId:id,onGround:true,vx:0,vy:0,world:{...WORLD,ground:course.ground}};
 for(let n=0;n<160;n++)moveWire(p,{up:true},course.platforms,w,1/120);
 assert.equal(w.state,'ATTACHED');
 return {p,w,platforms:course.platforms};
}

test('COMMON reproduces the C mode, class corrections compose once, and A ignores overrides',()=>{
 for(const mode of modes)for(const id of classes){
  assert.deepEqual(createClassWire(mode,id,'COMMON',{max:400}).settings,modeWire(mode).settings);
  const s=createClassWire(mode,id).settings;
  assert.equal(s.max,{RANGER:180,SCOUT:240,GUARDIAN:140}[id]);
  assert.equal(s.speed,{RANGER:320,SCOUT:460,GUARDIAN:220}[id]);
  assert.equal(s.forwardBoost===0,mode==='PHYSICS');
  assert.equal(s.ledge,mode==='PHYSICS'?0:1);
 }
 assert.deepEqual(createClassWire('A-BASELINE','SCOUT','CUSTOM',{max:400}).settings,modeWire('A-BASELINE').settings);
});

test('CUSTOM clamps unsafe values and rejects non-numeric or unknown corrections',()=>{
 const s=createClassWire('HYBRID','SCOUT','CUSTOM',{max:10,min:999,shot:Infinity,reel:NaN,speed:9999,air:'2',random:1}).settings;
 assert.equal(s.max,60);assert.equal(s.min,60);assert.equal(s.shot,850);assert.equal(s.reel,160);
 assert.equal(s.speed,520);assert.equal(s.air,1.04);assert.equal(s.random,undefined);
 assert.equal(createClassWire('HYBRID','SCOUT','CUSTOM',{reel:175}).settings.reel,175);
});

test('same spawn and up input show real differences in launch and 50px reel time',()=>{
 const [,scout,guardian]=classes.map(vertical),ranger=vertical('RANGER');
 for(const metric of ['flightTime','reel50']){
  assert.ok(scout.w.stats[metric]<ranger.w.stats[metric]);
  assert.ok(guardian.w.stats[metric]>ranger.w.stats[metric]);
 }
});

test('only the SCOUT hook reaches an unobstructed target beyond 180px',()=>{
 for(const id of classes){
  const w=createClassWire('HYBRID',id),p={classId:id,x:80,y:210,vx:0,vy:0,onGround:true,world:{...WORLD,ground:242}};
  const terrain=[{x:20,y:15,w:120,h:8}];
  for(let i=0;i<80;i++)moveWire(p,{up:true},terrain,w,1/120);
  assert.equal(w.stats.attached,id==='SCOUT'?1:0);
 }
});

test('custom settings restore from a separate key and reset only selected class edits',()=>{
 const r=runtime(null,{debug:true}),normal=r.storage.get(SAVE_KEY);
 r.click('test-lab');r.change('wireClass','SCOUT');r.change('wireProfile','CUSTOM');
 r.change('','175',undefined,{wireSetting:'reel'});
 r.change('wireClass','GUARDIAN');r.change('wireMode','PHYSICS');
 r.change('','77',undefined,{wireSetting:'reel'});
 r.change('wireClass','SCOUT');r.change('wireMode','HYBRID');
 r.click('wire-save');
 assert.equal(r.storage.get(SAVE_KEY),normal);
 const fresh=runtime(null,{debug:true,storageEntries:[[CLASS_WIRE_KEY,r.storage.get(CLASS_WIRE_KEY)]]});
 fresh.click('test-lab');fresh.change('wireClass','SCOUT');fresh.click('wire-start');
 assert.equal(fresh.run('game.lab.wire.settings.reel'),175);
 fresh.click('lab-open');
 fresh.click('wire-copy');
 assert.equal(JSON.parse(fresh.get('wireResults').value).effective.SCOUT.reel,175);
 fresh.click('wire-reset-mode');
 assert.equal(fresh.run('game.lab.wire.settings.reel'),160);
 assert.equal(fresh.run('wireProfiles.GUARDIAN.PHYSICS.reel'),77);
 fresh.click('wire-reset-all');assert.equal(fresh.run('Object.keys(wireProfiles).length'),0);
});

test('ground class, WING, and input state transitions use the real LAB entry points',()=>{
 const r=runtime(null,{debug:true}),before=r.storage.get(SAVE_KEY),writes=r.writes.length;
 r.click('test-lab');r.change('wireCourse','11');r.click('wire-start');
 r.run('input.up=true;for(let i=0;i<45;i++)update(1/60)');
 assert.equal(r.run('game.lab.wire.state'),'ATTACHED');
 r.click('lab-open');r.change('wireClass','GUARDIAN');
 assert.equal(r.run('game.lab.wire.settings.max'),140);
 assert.equal(r.run('game.lab.wire.state'),'READY');
 r.change('wireClass','WING');r.click('wire-start');
 assert.equal(r.run('game.lab.wire'),undefined);
 assert.equal(r.run('game.player.classId'),'WING');
 r.click('lab-close');r.run('input.up=true;for(let i=0;i<45;i++)update(1/60)');
 assert.ok(r.run('game.player.energy')<100);
 assert.equal(r.storage.get(SAVE_KEY),before);assert.equal(r.writes.length,writes);
});

test('GUARDIAN wire stabilization does not cancel damage, hit pose, or knockback',()=>{
 const r=runtime(null,{debug:true});
 r.click('test-lab');r.change('wireClass','GUARDIAN');r.change('wireCourse','11');
 r.change('labInvincible','',false);r.click('wire-start');
 r.run('input.up=true;for(let i=0;i<60;i++)update(1/60)');
 assert.equal(r.run('game.lab.wire.state'),'ATTACHED');
 r.run('hurtPlayer(20,game.player.x-20)');
 assert.equal(r.run('game.player.hp'),185);
 assert.ok(r.run('game.player.hitPose>0 && game.player.vx>0 && game.player.vy<0'));
 r.run('update(1/60)');
 assert.equal(r.run('game.lab.wire.stats.hits'),1);
});

test('SCOUT cannot cross a 3px wall or exceed the class speed cap on long frames',()=>{
 const w=createClassWire('HYBRID','SCOUT'),p={classId:'SCOUT',x:80,y:132,vx:0,vy:0,onGround:true,world:{...WORLD,ground:164}};
 const terrain=[{x:0,y:8,w:349,h:8},{x:350,y:0,w:3,h:164,wire:false}];
 for(let n=0;n<720;n++){
  const phase=n%85;
  moveWire(p,{right:p.x<325||w.state==='ATTACHED',up:phase<45,down:phase>=45&&phase<55,jump:phase===60},terrain,w,n%3?1/144:1/30);
  assert.ok(p.x<=343+1e-6);
  assert.ok(Math.hypot(p.vx,p.vy)<=460+1e-6);
 }
 assert.ok(w.stats.attached>1);
 assert.ok(w.stats.releases>1);
 assert.equal(w.stats.numericFaults,0);
});
