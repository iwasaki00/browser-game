import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {runtime} from './helpers/runtime.mjs';

const boot=(options={})=>runtime(null,{search:'?debug=1&selftest=1',finalCheckFrame:true,recordDraw:false,randomSeed:10417,...options});
const testAudio=`audioBus.context={state:'running',currentTime:0,destination:{},
 createOscillator:()=>({frequency:{},connect(){},disconnect(){},start(){},stop(){}}),
 createGain:()=>({gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}})}`;
function init(r,menu='STATIC',variant='COURSE01',level=1){
 r.run(`assetsReady=true;window.__PDF_SELFTEST__.startFinalCheck({menu:'${menu}',variant:'${variant}',classId:'RANGER',assist:false,level:${level}})`);
}

test('legacy draw consumes gameplay RNG; RC1-A draw never does',()=>{
 const legacy=readFileSync(new URL('../js/game.js',import.meta.url),'utf8').replace(
  'sceneShake(g.impact.clock,g.shake)','(Math.random()-.5)*g.shake');
 for(const sourceText of [legacy,undefined]){
  const next=[];
  for(const enabled of [false,true]){
   const r=boot({sourceText});
   init(r,'BASIC','M05');
   next.push(r.run(`game.shake=4;save.settings.shake=${enabled};draw();Math.random()`));
  }
  if(sourceText)assert.notEqual(...next);
  else assert.equal(...next);
 }
});

const snapshot=`JSON.stringify({time:game.time,state,clear:game.clear,score:game.score,kills:game.kills,
 player:['x','y','vx','vy','hp','invuln','weaponSlot','dead'].map(k=>game.player[k]),
 enemies:game.enemies.filter(e=>!e.dead).map(e=>[e.uid,e.hp,e.x,e.y,e.vx,e.vy,e.timer,e.form,e.actionIndex,e.shielded]),
 bullets:[...game.shots,...game.enemyShots].map(s=>[s.x,s.y,s.vx,s.vy,s.life,s.damage]),
 wire:activeWire()&&[activeWire().state,activeWire().length,activeWire().target?.id??activeWire().target?.wireId,
 activeWire().stats.attached,activeWire().anchor?.x,activeWire().anchor?.y],
 rewards:game.weaponRewards,unlocked:save.unlocked,progress:save.clearedMissions,consumed:rngCount})`;

for(const [menu,variant,setup] of [
 ['BASIC','M05',''],['STATIC','COURSE01',''],['TRANSPORT','transport-1',''],
 ['B04','WEST',`const boss=game.enemies.find(isBoss);resetSkyBossPhase(game,boss,3);boss.hp=4`],
 ['B08','PHASE2',`game.enemies.find(isBoss).hp=4`]
]){
 test(`${menu} ${variant}: simulation, aim and campaign RNG agree across levels and draw rates`,()=>{
  const traces=[];
  for(const [level,draws,sound,shake] of [[1,0,false,false],[1,3,false,false],[1,3,false,true],[1,3,true,true],[2,1,true,true],[3,3,true,true]]){
   const r=boot();init(r,menu,variant,level);
   r.run(`var rngCount=0,seededRandom=Math.random;Math.random=()=>{rngCount++;return seededRandom()};
    ${testAudio};
    activeSettings().shake=${shake};activeSettings().sound=${sound};${setup}
    var trace=[];
    for(let i=0;i<240;i++){
     const p=game.player,boss=game.enemies.find(e=>isBoss(e)&&!e.dead);
     const world=boss?{x:boss.x,y:boss.y+boss.h/2}:{x:p.x+90,y:p.y+13};
     const point=worldToScreen(world,game.camera,view.zoom);
     Object.assign(input,{up:i>=2&&i<35,down:i>=35&&i<52,right:i>=55&&i<72,jump:i===80,fire:i>=22,
      aimMode:'mouse',aimX:point.x,aimY:point.y});
     if(i%24===0)game.shake=4;
     for(let d=0;d<${draws};d++)draw();
     audioBus.context.currentTime+=1/60;
     update(1/60);trace.push(${snapshot});
    }
    var tailRng=Math.random();
   `);
   assert.equal(r.run('audioBus.peak>0'),sound);
   r.flush();
   traces.push(r.json('({trace,tailRng,rewards:game.weaponRewards,unlocked:save.unlocked,progress:save.clearedMissions,state})'));
  }
  for(const actual of traces.slice(1)){
   for(let i=0;i<actual.trace.length;i++)assert.equal(actual.trace[i],traces[0].trace[i],`first divergence at step ${i+1}`);
   assert.deepEqual(actual,traces[0]);
  }
  if(menu==='B04')assert.ok(traces[0].progress.includes('M04')&&traces[0].rewards.length>0);
  if(menu==='B08')assert.ok(traces[0].trace.some(row=>JSON.parse(row).enemies.some(e=>e[7]===3)));
 });
}

test('wire effects are emitted once per transition, use pool caps, respect reduced motion and stop on pause',()=>{
 const r=boot();init(r,'STATIC','COURSE01',3);
 r.run(`${testAudio};
  activeSettings().sound=true;
  var observed=[],observeFx=wireFx;
  wireFx=(...args)=>{observed.push(args);observeFx(...args)};
  function ticks(n){while(n--){audioBus.context.currentTime+=1/60;update(1/60)}}
  ticks(2);input.up=true;ticks(20);input.up=false;ticks(1);input.down=true;ticks(8);input.down=false;ticks(1);
 `);
 const kinds=r.json('observed.map(row=>row[0])');
 assert.equal(kinds.filter(k=>k==='shot').length,1);
 assert.equal(kinds.filter(k=>k==='attach').length,1);
 assert.equal(kinds.filter(k=>k==='extend').length,1);
 assert.ok(kinds.includes('stopMotion'));
 r.run(`{const p=game.player;
  for(let i=0;i<160;i++)wirePresentation(game,'attach',p.x,p.y,'STATIC',tone);
  var caps=[game.effects.length,game.impact.particles.length,audioBus.voices.size];
  pause();var clean=!game.effects.some(f=>f.kind==='wireAccent')&&!game.impact.particles.some(f=>f.wireFx)
   &&![...audioBus.voices].some(v=>v.event.startsWith('wire:'));
 }`);
 assert.ok(r.run('caps[0]<=80&&caps[1]<=96&&caps[2]<=8&&clean'));
 r.run(`wirePresentation(game,'attach',game.player.x,game.player.y,'STATIC',()=>{},true)`);
 assert.equal(r.run("game.effects.at(-1).level"),1);
});

test('speed accents follow actual velocity and wire sparks use the shared crowded budget',()=>{
 const r=boot();init(r,'STATIC','COURSE01',3);
 r.run(`const p=game.player,w=activeWire();
  p.classId='SCOUT';p.vx=144;p.vy=0;updateSpeedPresentation(game,w,false);
  var low=game.effects.some(f=>f.style==='speed');
  p.vx=150;updateSpeedPresentation(game,w,false);updateSpeedPresentation(game,w,false);
  var high=game.effects.filter(f=>f.style==='speed').length;
  var before=game.effects.length;
  wirePresentation(game,'attach',p.x+700,p.y,'STATIC',()=>{},false,{left:0,right:320,top:0,bottom:180});
  var after=game.effects.length;
  game.enemyLimit=200;
  for(let i=0;i<100;i++)wirePresentation(game,'attach',p.x,p.y,'STATIC',()=>{});
  var peak=game.impact.particles.length;
 `);
 assert.deepEqual(r.json('({low,high,peak,before,after})'),{low:false,high:1,peak:48,before:1,after:1});
});
