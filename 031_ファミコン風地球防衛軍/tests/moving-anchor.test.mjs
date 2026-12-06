import test from 'node:test';
import assert from 'node:assert/strict';
import {runtime} from './helpers/runtime.mjs';
import {SAVE_KEY} from '../js/data.js';
import {MOVING_COURSES,MOVING_DEFAULTS,movingPose,platformContact,movePlatformBody} from '../js/moving-anchor.js';

const classes=['RANGER','SCOUT','GUARDIAN'],modes=['HYBRID','CLASSIC','PHYSICS'];
const step='update(1/60)';
function lab(course,mode='HYBRID',id='RANGER',settings=''){
 const r=runtime(null,{debug:true,recordDraw:false});
 r.click('test-lab');r.change('wireClass',id);r.change('wireMode',mode);r.change('movingCourse',course);
 if(settings)r.run(settings);
 r.click('moving-start');
 assert.equal(r.run('state'),'play');
 return r;
}
const cast=(r,ticks=35)=>r.run(`input.up=true;for(let n=0;n<${ticks}&&!activeWire().stats.attached;n++)${step};input.up=false`);

for(const course of Object.keys(MOVING_COURSES))for(const mode of modes)for(const id of classes){
 test(`COURSE${course} ${mode} ${id}: real cast and ${course==='21'?'target loss':'anchor tracking'}`,()=>{
  const r=lab(course,mode,id);
  cast(r);
  assert.equal(r.run('activeWire().anchor.type'),course==='18'?'STATIC':'MOVING_PLATFORM');
  const result=r.json(`(()=>{
   const w=activeWire(),a=w.anchor,t=w.target,initial=[t.x,t.y];
   let err=0,max=0,speed=0;
   for(let n=0;n<${course==='21'?195:36};n++){
    input.down=n<4;input.fire=n%2===0;${step};
    if(w.state==='ATTACHED'&&a.type==='MOVING_PLATFORM'){
     err=Math.max(err,Math.hypot(a.x-t.x-a.localX,a.y-t.y-a.localY));max=Math.max(max,w.error);speed=Math.max(speed,Math.hypot(a.vx,a.vy));
    }
   }
   return {err,max,speed,moved:Math.hypot(t.x-initial[0],t.y-initial[1]),faults:w.stats.numericFaults,
    state:w.state,reason:w.movingLab.lastRelease?.reason,up:input.up,saves:${r.writes.length}};
  })()`);
  assert.ok(result.err<1e-8&&result.max<=.05&&result.faults===0,JSON.stringify(result));
  if(course==='21'){assert.equal(result.reason,'TARGET_LOST');assert.notEqual(result.state,'ATTACHED')}
  else if(course!=='18'&&course!=='19'){assert.ok(result.moved>1&&result.speed>0,JSON.stringify(result))}
  assert.equal(r.writes.length,result.saves);
 });
}

for(const id of classes)test(`M04 transport-1 real geometry and combat, ${id}`,()=>{
 const r=lab('M04-TRANSPORT','HYBRID',id);cast(r);
 assert.equal(r.run('activeWire().anchor.targetId'),'transport-1');
 const first=r.json('[activeWire().anchor.x, activeWire().length]');
 r.run(`input.down=input.fire=input.hover=true;for(let n=0;n<8;n++)${step}`);
 assert.ok(r.run('activeWire().anchor.x>'+first[0]+'&&activeWire().length>'+first[1]+'&&activeWire().stats.wireShots>0'));
 r.key('keydown','q');r.key('keyup','q');
 assert.equal(r.run('game.player.weaponSlot'),1);
 r.run('pause()');assert.equal(r.run('state'),'pause');r.click('resume');
 assert.equal(r.run('activeWire().anchor.targetId'),'transport-1');
 r.run('openLabPanel()');r.click('lab-reset');
 assert.equal(r.run('activeWire().state'),'READY');
 assert.equal(r.run('game.platforms.filter(x=>x.moving).length'),2);
});

for(const id of classes)test(`M04 ${id}: climb a moving transport, ride once, then attach to fixed beam`,()=>{
 const r=lab('M04-TRANSPORT','HYBRID',id);
 r.run(`var w=activeWire(),p=game.player,t=game.platforms.find(t=>t.id==='transport-1');
  Object.assign(p,{x:t.x+t.w+8,y:t.y+4,onGround:false});input.up=input.left=true;
  for(let n=0;n<120&&!w.stats.climbs;n++){${step};if(w.state==='ATTACHED')input.left=false}
  var local=p.x-t.x;input.up=false;for(let n=0;n<7;n++)${step}`);
 assert.ok(r.run("w.stats.climbs===1&&p.onGround&&Math.abs(p.x-t.x-local)<1e-6"));
 r.run(`input.up=true;for(let n=0;n<45&&w.stats.attached<2;n++)${step};input.up=false`);
 assert.equal(r.run('w.anchor.targetId'),'sky-transfer-east');
 assert.equal(r.run('w.movingLab.counters.transfers'),1);
});

for(const [id,reach] of [['RANGER',10],['SCOUT',10],['GUARDIAN',19]])test(`M04 ${id}: fixed beam to transport via a real release and recast`,()=>{
 const r=lab('M04-TRANSPORT','HYBRID',id);
 r.run(`var w=activeWire(),p=game.player,t=game.platforms.find(t=>t.id==='transport-1');
  Object.assign(p,{x:2923,y:116,onGround:true});input.up=true;
  for(let n=0;n<25&&!w.stats.attached;n++)${step};
  var source=w.target?.wireId;input.up=false;input.right=true;input.jump=true;${step};input.jump=false;
  var launched=false;
  for(let n=0;n<150&&w.stats.attached<2;n++){
   const edge=t.x-p.x;input.left=edge<7;input.right=edge>=7;
   if(!launched&&edge<=${reach}&&edge>=7&&p.y>=t.y+3){input.up=true;launched=true}
   if(w.state==='FIRING')input.right=input.left=false;
   ${step};
  }`);
 assert.ok(r.run("source==='sky-transfer-west'&&launched&&w.anchor.targetId==='transport-1'&&w.movingLab.counters.transfers===1"));
});

for(const [id,span,wait] of [['RANGER',4,16],['SCOUT',8,16],['GUARDIAN',4,5]])test(`${id}: airborne transfer between two independently moving decks`,()=>{
 const r=lab('18','HYBRID',id,"movingOptions.speed=40;movingOptions.travel=14;movingOptions.pattern='HORIZONTAL'");
 r.run(`var w=activeWire(),p=game.player,first=w.movingLab.movers[0],second=w.movingLab.movers[1];
  game.platforms=game.platforms.filter(t=>!t.wire||t.moving);
  first.x=first.target.x=40;second.x=second.target.x=125;second.y=second.target.y=45;
  input.up=true;for(let n=0;n<25;n++)${step};
  input.up=false;input.right=true;for(let n=0;n<${span};n++)${step};
  var source=w.target.id;input.jump=true;${step};input.jump=false;
  for(let n=0;n<${wait};n++)${step};
  var inAir=!p.onGround;input.up=true;for(let n=0;n<24&&w.stats.attached<2;n++)${step}`);
 assert.equal(r.run('source'),'f1-18-1');
 assert.ok(r.run("inAir&&w.anchor.targetId==='f1-18-2'&&w.stats.airAttached===1"));
});

for(const left of [true,false])test(`vertical ledge climb from the ${left?'left':'right'} keeps deck-relative coordinates`,()=>{
 const r=lab('16','HYBRID','RANGER',"movingOptions.speed=40;movingOptions.travel=16");
 r.run(`var w=activeWire(),p=game.player,t=game.platforms.find(t=>t.moving);
  Object.assign(p,{x:${left?'t.x-8':'t.x+t.w+8'},y:t.y+12,onGround:false});input.up=input.${left?'right':'left'}=true;
  for(let n=0;n<105&&!w.stats.climbs;n++){${step};if(w.state==='ATTACHED')input.right=input.left=false}`);
 assert.ok(r.run('w.stats.climbs===1&&p.onGround&&Math.abs(p.y+32-t.y)<1e-6'));
});

test('target removed during a real ledge climb; release preserves velocity and clears path',()=>{
 const r=lab('16','HYBRID','RANGER',"movingOptions.speed=40;movingOptions.travel=16");
 r.run(`var w=activeWire(),p=game.player,t=game.platforms.find(t=>t.moving);
  Object.assign(p,{x:t.x-8,y:t.y+12,onGround:false});input.up=input.right=true;
  for(let n=0;n<105&&!w.climb;n++){${step};if(w.state==='ATTACHED')input.right=false}
  var active=!!w.climb;t.active=false;${step}`);
 assert.ok(r.run("active&&!w.climb&&!w.target&&w.movingLab.lastRelease.reason==='TARGET_LOST'"));
 assert.deepEqual(r.json('w.movingLab.lastRelease.before'),r.json('w.movingLab.lastRelease.after'));
});

test('relative sweep catches a thin crossing target, no contact beyond the segment endpoint',()=>{
 const frame={x:21,y:45,dx:-60,dy:0}, target={w:2,h:2};
 const a={x:0,y:51},b={x:0,y:38};
 const hit=platformContact(a,b,target,frame,0,1);
 assert.ok(hit&&hit.t>0&&hit.t<1,JSON.stringify(hit));
 assert.equal(platformContact(a,{x:0,y:48},target,frame,0,.23),null);
});

test('COURSE17 accelerates, decelerates, stops and reverses in the game update',()=>{
 const r=lab('17');
 r.run(`var w=activeWire(),target=game.platforms.find(t=>t.moving),observed=[];
  for(let n=0;n<144;n++){${step};observed.push(w.movingLab.frames.get(target).vx)}`);
 const velocities=r.json('observed');
 assert.ok(velocities[0]>0&&velocities[0]<velocities[20]);
 assert.ok(Math.max(...velocities)>70&&Math.min(...velocities)<-70);
 assert.ok(velocities.some(v=>v===0));
 assert.ok(r.run('w.movingLab.counters.stops>0&&w.movingLab.counters.turns>0'));
});

test('all five speed settings and diagonal and periodic recipes are bounded',()=>{
 const times=Array.from({length:121},(_,i)=>i/60);
 for(const speed of [0,40,80,120,180])for(const pattern of ['HORIZONTAL','VERTICAL','RAMP','LINEAR','DIAGONAL','PERIODIC']){
  const options={...MOVING_DEFAULTS,speed};
  const poses=times.map(t=>movingPose({x:40,y:85,pattern},options,t));
  const velocities=poses.slice(1).map((b,i)=>Math.hypot(b.x-poses[i].x,b.y-poses[i].y)*60);
  const max=Math.max(...velocities);
  assert.ok(max<=speed+1e-6&&(!speed||max>0),JSON.stringify({speed,pattern,max}));
 }
});

test('fall in the real M04 inlet uses the original recovery, clearing a LAB shot',()=>{
 const r=lab('M04-TRANSPORT');
 r.run(`var x0=game.sky.safeX,p=game.player,w=activeWire();
  Object.assign(p,{y:210,onGround:false,vx:0,vy:5});input.up=true;
  for(let n=0;n<4;n++)${step}`);
 assert.ok(r.run('game.sky.rescues===1&&p.x===x0&&p.y===116&&!w.anchor&&!w.climb'));
});

test('COURSE22 falling through the visible gap retries the same course via RAF',()=>{
 const r=lab('22');const writes=r.writes.length;
 r.run(`var old=activeWire(),p=game.player;Object.assign(p,{x:433,y:116,vx:0,vy:0,onGround:false});
  for(let n=0;n<70&&activeWire()===old;n++)animationFrame(last+1000/60)`);
 assert.ok(r.run("!frameFault&&activeWire()!==old&&activeWire().course==='22'&&activeWire().stats.retries===1&&old.stats.outcome==='FALL'"));
 assert.equal(r.writes.length,writes);
});

test('first blocked surface terminates the shot, and a later target beyond maximum reach is missed',()=>{
 for(const fixture of [
  "game.platforms.push({x:55,y:92,w:18,h:2,solid:true,wire:false})",
  "activeWire().settings.max=50"
 ]){
  const r=lab('15');r.run(fixture);cast(r);
  assert.equal(r.run('activeWire().stats.attached'),0);
  assert.equal(r.run('activeWire().stats.failed'),1);
 }
});

test('slack release has no donated platform speed, taut release retains only existing world velocity',t=>{
 for(const slack of [true,false]){
  const r=lab('16','PHYSICS','RANGER','movingOptions.speed=40;movingOptions.travel=42');cast(r);
  if(slack)r.run(`input.down=true;for(let n=0;n<12;n++)${step};input.down=false`);
  else r.run(`input.up=true;for(let n=0;n<20&&!activeWire().tension;n++)${step};input.up=false`);
  assert.equal(r.run('activeWire().tension'),!slack);
  r.run(`input.jump=true;${step};input.jump=false`);
  const log=r.json('activeWire().movingLab.lastRelease');
  assert.equal(log.reason,'USER_RELEASE');
  assert.notEqual(log.anchor[1],0);
  for(const i of [0,1])assert.ok(Math.abs(log.before[i]-log.after[i])<1e-9);
  t.diagnostic(JSON.stringify({slack,...log}));
 }
});

test('zero-speed moving anchor follows the fixed anchor trajectory with neutral length input',()=>{
 const fixed=lab('15','PHYSICS','RANGER','movingOptions.speed=0');
 const motion=lab('15','PHYSICS','RANGER','movingOptions.speed=0');
 fixed.run('game.platforms.find(t=>t.moving).moving=false');
 for(const r of [fixed,motion]){r.run('activeWire().settings.reel=0');cast(r);r.run(`input.right=true;for(let n=0;n<15;n++)${step}`)}
 const sample=r=>r.json('[game.player.x,game.player.y,game.player.vx,game.player.vy]');
 sample(fixed).forEach((value,i)=>assert.ok(Math.abs(value-sample(motion)[i])<1e-7));
});

test('platform ride applies displacement once; blocked side push does not go through wall',()=>{
 const target={x:4,y:100,w:80,h:10,active:true},p={x:40,y:68,vx:0,vy:0,onGround:true};
 assert.equal(movePlatformBody(p,target,[target],4,0,1/240),true);
 assert.deepEqual([p.x,p.y,p.vx,p.onGround],[44,68,0,true]);
 const wall={x:98,y:0,w:30,h:148},stuck={x:91,y:85,vx:0,vy:0,onGround:false};
 target.x+=4;
 assert.equal(movePlatformBody(stuck,target,[target,wall],4,0,1/240),false);
 assert.equal(stuck.x,91);
});

test('COURSE19 real contact with a blocked side calls existing damage, without crossing the wall',()=>{
 const r=lab('19');
 r.run(`var w=activeWire(),p=game.player,m=w.movingLab.movers[0];game.lab.invincible=false;
  m.x=m.target.x=64;
  game.platforms.push({x:128,y:115,w:30,h:10,solid:true,wire:false});
  Object.assign(p,{x:144,y:83,onGround:true});
  var maxX=p.x;for(let n=0;n<100;n++){${step};maxX=Math.max(maxX,p.x)}`);
 assert.ok(r.run('maxX<=151&&w.movingLab.counters.crushes>0&&p.hp<100&&w.stats.numericFaults===0'));
});

test('ceiling, floor and a second mover reject unsafe vertical carry',()=>{
 const ceiling={x:0,y:20,w:180,h:14};
 const floor={x:0,y:108,w:180,h:30};
 const upward={x:25,y:65,w:110,h:10,active:true};
 const rider={x:64,y:34,vx:0,vy:0,onGround:true};
 assert.equal(movePlatformBody(rider,upward,[ceiling,upward],0,-1,1/240),false);
 assert.equal(rider.y,34);
 const down={x:25,y:67,w:110,h:10,active:true}, below={x:64,y:76,vx:0,vy:0,onGround:true};
 assert.equal(movePlatformBody(below,down,[floor,down],0,1,1/240),false);
 assert.equal(below.y,76);
 floor.moving=true;
 assert.equal(movePlatformBody(below,down,[floor,down],0,1,1/240),false);
 assert.equal(below.y,76);
});

test('invalidated, teleported and same-ID regenerated targets release without a jump boost',()=>{
 for(const [action,reason] of [
  ['w.target.wire=false','TARGET_INVALID'],['w.target.x+=500','TARGET_TELEPORT'],
  ['game.platforms[game.platforms.indexOf(w.target)]={...w.target}','TARGET_LOST']
 ]){
  const r=lab('15');cast(r);
  r.run(`{const w=activeWire();${action};${step}}`);
  const log=r.json('activeWire().movingLab.lastRelease');
  assert.equal(log.reason,reason);assert.deepEqual(log.before,log.after);
  assert.equal(r.run('activeWire().anchor'),null);
 }
 const r=lab('21','HYBRID','RANGER',"movingOptions.loss='REPLACE'");cast(r);
 r.run(`for(let n=0;n<255;n++)${step}`);
 assert.equal(r.run('activeWire().stats.attached'),1);
 assert.equal(r.run("activeWire().movingLab.generations.get(activeWire().movingLab.targets.get('f1-21-1'))"),2);
});

test('moving target removed before hook arrival leaves a normal missed shot',()=>{
 const r=lab('15');
 r.run(`var w=activeWire();input.up=true;while(w.stats.shots===0)${step};
  var launched=w.state==='FIRING';game.platforms.find(t=>t.moving).active=false;
  for(let n=0;n<45;n++)${step}`);
 assert.ok(r.run("launched&&w.stats.shots===1&&w.stats.attached===0&&w.stats.failed===1&&w.state==='READY'"));
});

test('death drops the moving anchor and normal retry creates a fresh course',()=>{
 const r=lab('15');cast(r);
 r.run(`var old=activeWire();game.lab.invincible=false;game.player.hp=1;hurtPlayer(10,game.player.x-1);${step};${step}`);
 assert.ok(r.run("game.player.dead&&old.anchor===null&&old.movingLab.lastRelease.reason==='PLAYER_DEAD'"));
 r.flush();assert.equal(r.run('state'),'gameover');r.click('retry');
 assert.ok(r.run("state==='play'&&activeWire()!==old&&activeWire().course==='15'&&game.player.hp===100"));
});

for(const weaponId of ['R-04','H-08','M-18','D-19'])test(`${weaponId} uses its existing shot or ground placement while attached`,()=>{
 const r=lab('15');cast(r);
 r.run(`game.lab.equipped[0]='${weaponId}';input.fire=true;input.aimMode='touch';input.touchDx=1;input.touchDy=0;${step}`);
 assert.ok(r.run('activeWire().stats.wireShots===1&&activeWire().state==="ATTACHED"'));
 if(['M-18','D-19'].includes(weaponId))assert.ok(r.run('game.arsenal.installations.length===1&&game.arsenal.installations[0].y===148'));
 else assert.ok(r.run('game.shots.length>0'));
});

test('wall between rope and target aborts without crossing the wall',()=>{
 const r=lab('15');cast(r);
 r.run(`game.platforms.push({x:35,y:85,w:120,h:2,wire:false,solid:true});${step}`);
 assert.equal(r.run('activeWire().movingLab.lastRelease.reason'),'ROPE_OBSTRUCTED');
 assert.ok(r.run('game.player.y>=87'));
});

test('TEST LAB isolation, OFF, A-BASELINE and WING restrictions',()=>{
 for(const [mode,settings] of [['HYBRID','movingOptions.enabled=false'],['A-BASELINE','']]){
  const r=lab('15',mode,'RANGER',settings);cast(r);
  assert.equal(r.run('activeWire().stats.attached'),0);
 }
 const w=runtime(null,{debug:true,recordDraw:false});w.click('test-lab');w.change('wireClass','WING');w.click('moving-start');
 assert.equal(w.run('state'),'lab');assert.equal(w.get('movingStart').disabled,true);
 const r=lab('15');const before=r.storage.get(SAVE_KEY),writes=r.writes.length;cast(r);
 r.run('openLabPanel()');r.click('title');
 assert.equal(r.storage.get(SAVE_KEY),before);assert.equal(r.writes.length,writes);
 for(const search of ['', '?debug=2']){
  const seed={version:2,clearedMissions:['M01','M02','M03']};
  const campaign=runtime(seed,{search,recordDraw:false,storageEntries:[[SAVE_KEY+'-debug2',JSON.stringify(seed)]]});
  campaign.run(`startMission('M04');${step}`);
  assert.equal(campaign.run('!!activeWire()?.movingLab'),false);
  assert.ok(campaign.run('game.platforms.filter(t=>t.moving).every(t=>!t.wire)'));
 }
});
