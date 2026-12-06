import test from 'node:test';
import assert from 'node:assert/strict';
import {runtime} from './helpers/runtime.mjs';
import {BOSS_COURSES,REAL_BOSS_ANCHORS} from '../js/boss-anchor.js';
import {SAVE_KEY} from '../js/data.js';

const classes=['RANGER','SCOUT','GUARDIAN'],modes=['HYBRID','CLASSIC','PHYSICS'];
function lab(id,classId='RANGER',mode='HYBRID',options=''){
 const r=runtime(null,{debug:true,recordDraw:false});
 r.click('test-lab');r.change('wireClass',classId);r.change('wireMode',mode);r.change('bossAnchorCourse',id);
 if(options)r.run(options);
 r.click('boss-anchor-start');
 assert.equal(r.run('state'),'play');
 r.run('var wire=activeWire(),trial=wire.movingLab.boss,p=game.player');
 return r;
}
function cast(r,side=''){r.run(`{input.up=true;${side?'input.'+side+'=true;':''}
 const original=wire.stats.attached;for(let i=0;i<35&&wire.stats.attached===original;i++)update(1/60);
 input.up=input.left=input.right=false}`)}
function shootAt(r,expr){
 r.run(`{const target=${expr},dx=target.x-(p.x+(p.face>0?18:-3)),dy=target.y+(target.h??0)/2-p.y-13;
  const d=Math.hypot(dx,dy)||1;input.aimMode='touch';input.touchDx=dx/d;input.touchDy=dy/d;
  input.fire=true;p.shotCd=0;update(1/60);input.fire=false;}`);
}
function retryTicks(r,n){r.run(`for(let i=0;i<${n};i++)update(1/60)`)}

for(const id of Object.keys(BOSS_COURSES))for(const classId of classes)for(const mode of modes){
 test(`COURSE${id} ${classId} ${mode}`,()=>{
  const r=lab(id,classId,mode);cast(r);
  assert.ok(r.run("wire.anchor.type==='BOSS_PART'&&wire.target.partId==='WEST'"));
  const local=r.json('[wire.anchor.localX,wire.anchor.localY]');
  if(id==='29'){
   r.run("changeBossTrial(wire.movingLab,'LOST',game.time);update(1/60)");
   assert.ok(r.run("wire.state!=='ATTACHED'&&wire.movingLab.lastRelease.reason==='BOSS_PHASE_INVALIDATED'"));
  }else{
   if(id==='27')r.run("input.fire=true;input.down=true;input.touchDx=1;update(1/60);input.fire=input.down=false");
   else retryTicks(r,3);
   assert.deepEqual(r.json('[wire.anchor.localX,wire.anchor.localY]'),local);
   assert.ok(r.run("wire.error<=.05&&wire.stats.numericFaults===0&&game.platforms.every(t=>!t.bossPart)"));
   if(id==='26')assert.ok(r.run('Math.abs(wire.anchor.angularVelocity)>1'));
   if(id==='27')assert.ok(r.run('wire.stats.wireShots>0'));
  }
 });
}

for(const id of Object.keys(REAL_BOSS_ANCHORS))for(const classId of classes)for(const phase of id==='M08'?[1,2,3]:[1]){
 test(`Real boss ${id} ${classId} phase ${phase}: actual cast at opaque armor pad`,()=>{
  const r=lab(id,classId,'HYBRID',`bossOptions.phase=${phase}`);
  r.run('Object.assign(p,{x:trial.parts[0].x,y:116,onGround:true})');cast(r);
  assert.ok(r.run(`trial.real&&trial.phase===${phase}&&wire.anchor.type==='BOSS_PART'&&wire.target.partId==='WEST'`));
  retryTicks(r,6);
  assert.ok(r.run("wire.state==='ATTACHED'&&wire.error<=.05&&!frameFault"));
 });
}

test('rotation real casts in both directions and angle wrap',t=>{
 for(const degrees of [-180,-90,-30,0,30,90,180]){
  const r=lab('26','RANGER','PHYSICS',`bossOptions.angular=${degrees}`);
  r.run('game.time=2-1/6');cast(r);
  assert.ok(r.run("wire.anchor.type==='BOSS_PART'"));
  retryTicks(r,5);
  const snap=r.json('movingDiagnostics(wire,p)');
  assert.ok(Math.abs(snap.boss.angularVelocity-degrees*Math.PI/180)<1e-7);
  assert.ok(Math.hypot(...snap.anchorSpeed)<85);
  r.run('input.jump=true;update(1/60)');
  const release=r.json('wire.movingLab.lastRelease');
  assert.deepEqual(release.before,release.after);
  t.diagnostic(JSON.stringify({degrees,endpointSpeed:snap.anchorSpeed,relative:snap.relative,release}));
 }
});

test('forbidden core and a nearer closed wall stop the hook',()=>{
 for(const setup of [
  'p.x=trial.parts.find(t=>t.partId==="CORE").x',
  'game.platforms.push({x:55,y:95,w:20,h:4,wire:false,solid:true})'
 ]){
  const r=lab('23');r.run(setup);cast(r);
  assert.ok(r.run('wire.stats.attached===0&&wire.stats.failed===1'));
 }
});

for(const [direction,x] of [['right',8],['left',131]])test(`COURSE23 diagonal launch ${direction}`,()=>{
 const r=lab('23');r.run('p.x='+x);cast(r,direction);
 assert.ok(r.run("wire.target?.partId==='WEST'&&wire.stats.attached===1"));
});

test('stationary boss plate and static plate have the same neutral PHYSICS trajectory',()=>{
 const boss=lab('23','RANGER','PHYSICS'),fixed=lab('23','RANGER','PHYSICS','bossOptions.enabled=false');
 fixed.run('const t=trial.parts[0];game.platforms.push({x:t.x-t.w/2,y:t.y-t.h/2,w:t.w,h:t.h,wire:true,solid:true})');
 for(const r of [boss,fixed]){
  r.run('wire.settings.reel=0');cast(r);r.run('input.right=true');retryTicks(r,10);
 }
 const sample=r=>r.json('[p.x,p.y,p.vx,p.vy,wire.length]');
 const before=sample(fixed);
 sample(boss).forEach((value,i)=>assert.ok(Math.abs(value-before[i])<1e-7));
});

for(const weaponId of ['R-04','H-08','D-19'])test(`existing ${weaponId} attack continues while attached to a boss plate`,()=>{
 const r=lab('23');cast(r);
 r.run(`game.lab.equipped[0]='${weaponId}';input.fire=input.down=true;input.aimMode='touch';input.touchDx=1;input.touchDy=0;update(1/60)`);
 assert.ok(r.run("wire.stats.wireShots===1&&wire.state==='ATTACHED'"));
 assert.ok(r.run(weaponId==='D-19'?'game.arsenal.installations.length===1':'game.shots.length>0'));
});

test('COURSE30 actual mines defeat the boss while the grapple is live',()=>{
 const r=lab('30');
 r.run("var actor=trial.actor;actor.x=110;actor.y=101;Object.assign(p,{x:61});game.lab.equipped[0]='M-18'");
 cast(r);
 assert.ok(r.run("wire.anchor.type==='BOSS_PART'"));
 r.run(`input.fire=true;for(let i=0;i<2;i++){p.shotCd=0;update(1/60)}input.fire=false;
  game.grid.rebuild(game.enemies);var detonated=useRemoteMines();update(1/60)`);
 assert.ok(r.run("detonated===2&&actor.dead&&trial.defeated&&trial.parts.length===0&&trial.actor===null&&!wire.anchor&&wire.movingLab.lastRelease.reason==='BOSS_DEFEATED'"));
 assert.equal(r.run('game.arsenal.installations.length'),0);
});

test('repeated rope crossings release cleanly when a real blocker enters the path',()=>{
 const r=lab('23');
 let cleared=0;
 for(let i=0;i<40;i++){
  if(i){
   r.run('openLabPanel()');r.click('lab-reset');
   r.run('wire=activeWire();trial=wire.movingLab.boss;p=game.player');
  }
  cast(r);
  r.run("game.platforms.push({x:48,y:93,w:32,h:6,wire:false,solid:true});update(1/60)");
  assert.ok(r.run("wire.movingLab.lastRelease.reason==='ROPE_OBSTRUCTED'&&p.y>=99&&wire.stats.numericFaults===0&&!wire.anchor"));
  cleared++;
 }
 assert.equal(cleared,40);
});

test('COURSE31 fall retries the same course through the normal LAB frame path',()=>{
 const r=lab('31');const writes=r.writes.length;
 r.run(`Object.assign(p,{x:558,y:116,vx:0,vy:0,onGround:false});
  for(let i=0;i<60&&activeWire()===wire;i++)animationFrame(last+1000/60)`);
 assert.ok(r.run("!frameFault&&activeWire()!==wire&&activeWire().course==='31'&&activeWire().stats.retries===1&&wire.stats.outcome==='FALL'"));
 assert.equal(r.writes.length,writes);
});

test('destructible synthetic armor is destroyed by real A-01 hits while attached',()=>{
 const r=lab('28');cast(r);
 r.run("var part=wire.target.entity;game.lab.equipped[0]='A-01'");
 for(let n=0;n<8&&!r.run('part.dead');n++){shootAt(r,'part');retryTicks(r,4)}
 assert.ok(r.run("part.dead&&trial.destroyed===1&&wire.movingLab.lastRelease.reason==='BOSS_PART_DESTROYED'&&!wire.target"));
 assert.deepEqual(r.json('wire.movingLab.lastRelease.before'),r.json('wire.movingLab.lastRelease.after'));
 r.run('openLabPanel()');r.click('boss-anchor-replace');r.run('closeLabPanel()');
 assert.ok(r.run('trial.parts[0].entity!==part&&wire.movingLab.generations.get(trial.parts[0])===2'));
 r.run('input.up=false;for(let i=0;i<22;i++)update(1/60)');
 cast(r);
 assert.equal(r.run('wire.anchor.generation'),2);
});

for(const tactic of ['neutral','reel','pay','release'])test(`COURSE27 same live volley with no invincibility: ${tactic}`,t=>{
 const r=lab('27');
 r.run("trial.actor.wireTrialCombat=false");
 cast(r);
 r.run(`input.up=true;for(let i=0;i<15;i++)update(1/60);input.up=false;
  game.lab.invincible=false;enemyFire(trial.actor,150);
  var fireAt=game.time,origin=[p.x,p.y];
  input.up=${tactic==='reel'};input.down=${tactic==='pay'};input.jump=input.right=${tactic==='release'};
  input.fire=true;input.touchDx=-1;input.touchDy=0;
  for(let i=0;i<50;i++)update(1/60)`);
 const d=r.json('({hp:p.hp,fireAt,move:Math.hypot(p.x-origin[0],p.y-origin[1]),bullet:trial.bulletHits,contact:trial.contactDamage,attached:wire.state==="ATTACHED",shots:wire.stats.wireShots,activeShots:game.shots.length})');
 if(tactic==='neutral')assert.equal(d.bullet,1);
 else if(tactic==='release')assert.equal(d.hp,75);
 else assert.ok(d.hp===100&&d.attached);
 assert.ok(tactic==='release'?d.activeShots>0:d.shots>0);t.diagnostic(JSON.stringify(d));
});

for(const id of classes)test(`M04 transport 2: real side cast moving at 36px/s, ${id}`,()=>{
 const r=runtime(null,{debug:true,recordDraw:false});r.click('test-lab');r.change('wireClass',id);
 r.change('movingCourse','M04-TRANSPORT');r.click('moving-start');
 r.run(`var w=activeWire(),p=game.player,deck=game.platforms.find(t=>t.id==='transport-2');
  Object.assign(p,{x:deck.x-7,y:116,onGround:true});input.up=input.right=true;
  for(let n=0;n<35&&!w.stats.attached;n++)update(1/60);input.up=input.right=false`);
 assert.ok(r.run("w.anchor.targetId==='transport-2'&&Math.abs(w.anchor.vx-36)<1e-6"));
 const start=r.json('[w.anchor.localX,w.anchor.localY,w.anchor.x]');
 r.run('input.down=true;update(1/60);input.down=false');
 assert.ok(r.run('w.anchor.x>'+start[2]));
 assert.deepEqual(r.json('[w.anchor.localX,w.anchor.localY]'),start.slice(0,2));
 r.run('input.jump=true;update(1/60)');
 assert.equal(r.run('w.movingLab.lastRelease.reason'),'USER_RELEASE');
});

for(const [event,reason] of [['KEEP',null],['MORPH',null],['LOST','BOSS_PHASE_INVALIDATED'],['REPLACE','BOSS_PART_REPLACED'],['SHIFT','TARGET_TELEPORT']]){
 test(`COURSE29 ${event}: generation and safe velocity`,()=>{
  const r=lab('29');cast(r);r.run(`changeBossTrial(wire.movingLab,'${event}',game.time);update(1/60)`);
  assert.equal(r.run('trial.phase'),2);
  if(reason){
   const release=r.json('wire.movingLab.lastRelease');
   assert.equal(release.reason,reason);assert.deepEqual(release.before,release.after);
  }else assert.ok(r.run("wire.anchor.type==='BOSS_PART'&&wire.anchor.generation===1"));
 });
}

for(const phase of [1,2,3])test(`B-08 form ${phase} receives a real final shot with a live boss anchor`,()=>{
 const r=lab('M08','RANGER','HYBRID',`bossOptions.phase=${phase}`);
 // Clear required nodes through the normal damage pipeline, then place the
 // player within an actual shell shot. Reduce HP to exercise the exact boundary.
 r.run(`for(const node of game.finalDefense.devices)damageEnemy(node,node.hp,{type:'rocket'});
  var actor=trial.actor;actor.hp=1;
  Object.assign(p,{x:trial.parts[0].x,y:116,onGround:true});game.lab.equipped[0]='A-01'`);
 cast(r);
 assert.ok(r.run("wire.anchor.type==='BOSS_PART'"));
 // The explicit fixture aims from the weapon's positive-facing muzzle.
 r.run('p.face=1');
 for(let n=0;n<7&&r.run('!actor.dead&&!actor.transitionLeft&&actor.form===trial.phase');n++){shootAt(r,'actor');retryTicks(r,3)}
 assert.ok(r.run("!wire.anchor&&!wire.target&&wire.movingLab.lastRelease.reason==="+JSON.stringify(phase===3?'BOSS_DEFEATED':'BOSS_PHASE_INVALIDATED')));
 if(phase===3){assert.ok(r.run('actor.finalDefeated&&game.finalDefense.collapseLeft>0'));r.flush()}
 else{
  assert.ok(r.run('actor.transitionLeft>0&&game.arsenal.installations.length===0'));
  retryTicks(r,150);assert.equal(r.run('actor.form'),phase+1);assert.equal(r.run('trial.phase'),phase+1);
  assert.equal(r.run('wire.movingLab.generations.get(trial.parts[0])'),2);
 }
 assert.equal(r.writes.filter(x=>x.key===SAVE_KEY).length,1);
});

test('no boss geometry or effects escape LAB; OFF, WING, A-BASELINE, normal and debug=2',()=>{
 for(const option of ['bossOptions.enabled=false']){
  const r=lab('23','RANGER','HYBRID',option);cast(r);
  assert.equal(r.run('wire.stats.attached'),0);
 }
 for(const [id,mode] of [['WING','HYBRID'],['RANGER','A-BASELINE']]){
  const r=runtime(null,{debug:true,recordDraw:false});r.click('test-lab');r.change('wireClass',id);r.change('wireMode',mode);r.click('boss-anchor-start');
  assert.equal(r.run('state'),'lab');
 }
 for(const search of ['', '?debug=2']){
  const r=runtime(null,{search,recordDraw:false});r.click('test-lab');r.click('boss-anchor-start');
  assert.equal(r.run('state'),'title');
 }
 const r=lab('23');const writes=r.writes.length,save=r.storage.get(SAVE_KEY);cast(r);
 r.run('openLabPanel()');r.click('lab-reset');
 assert.ok(r.run("activeWire()!==wire&&activeWire().course==='23'&&!activeWire().anchor"));
 assert.equal(r.storage.get(SAVE_KEY),save);assert.equal(r.writes.length,writes);
});
