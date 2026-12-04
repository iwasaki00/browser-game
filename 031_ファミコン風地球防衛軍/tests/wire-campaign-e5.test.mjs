import test from 'node:test';
import assert from 'node:assert/strict';
import {runtime} from './helpers/runtime.mjs';
import {deploy} from '../tools/campaign-integration.mjs';
import {MISSIONS,SAVE_KEY} from '../js/data.js';

function start(mission,id='RANGER'){
 const previous=MISSIONS.slice(0,MISSIONS.findIndex(m=>m.id===mission)).map(m=>m.id);
 const r=runtime({version:2,clearedMissions:previous},{recordDraw:false,randomSeed:11001008});
 deploy(r,mission,id);
 return r;
}

for(const id of ['SCOUT','RANGER','GUARDIAN'])test(`M03 second inlet: ${id} ground jump reaches the opposite quay without rescue`,t=>{
 const r=start('M03',id);
 r.run(`game.area=3;const p=game.player;Object.assign(p,{x:4552,y:116,onGround:true,invuln:3600});
  game.director.stopped=true;
  const gap=M03.gaps[1],w=game.campaignWire,anchorFloor=game.wireGeometry
    .filter(tile=>tile.wire&&tile.active!==false).map(tile=>Math.max(0,tile.x-(gap.x+gap.w)));
  const horizontalLimit=w.settings.max/Math.SQRT2;
  var rightTarget=Math.min(...anchorFloor.filter(dx=>dx>0));
  // One real hook launch at the lip, followed by the original jump route.
  input.up=input.right=true;
  for(let i=0;i<24&&w.stats.shots<1;i++)update(1/60);
  input.up=input.right=false;
  for(let i=0;i<45&&w.state!=='READY';i++)update(1/60);
  var noAnchor=w.stats.attached===0;
  const from=p.x;input.right=input.jump=true;update(1/60);input.jump=false;
  for(let i=0;i<90&&!(p.onGround&&p.x>4591);i++)update(1/60);
  var outcome={from,landing:p.x,y:p.y,rescues:game.coast.rescues,ground:p.onGround,rightTarget,horizontalLimit,noAnchor}`);
 const result=r.json('outcome');
 assert.ok(result.noAnchor&&result.rightTarget>result.horizontalLimit);
 assert.ok(result.ground&&result.y===116&&result.landing>4591&&result.rescues===0,JSON.stringify(result));
 t.diagnostic(JSON.stringify(result));
});

test('B-06 can be defeated by an actual shot during ledge climb in an isolated collision fixture',()=>{
 const r=start('M06');
 r.run(`game.area=4;const p=game.player;p.x=7060;p.invuln=3600;
  startBoss();const boss=game.enemies.find(isBoss);
  resetLivingBoss(game,boss,'OPEN');boss.hp=1;update(1/60);
  // Existing M06 arena has a ceiling and a floor. The ledge is test-only.
  const beam={x:7080,y:65,w:104,h:10,solid:true,wire:true,wireId:'qa-ledge'};
  game.platforms.push(beam);
  Object.assign(p,{x:beam.x-10,y:beam.y+2,vx:0,vy:0,onGround:false});
  const w=game.campaignWire;
  input.up=input.right=true;
  for(let i=0;i<32&&!w.climb;i++)update(1/60);
  var climbing=!!w.climb&&w.target===beam;
  boss.x=7030;p.face=-1;const target=livingCore(boss),dx=target.x-p.x+3,dy=target.y-p.y-13;
  const length=Math.hypot(dx,dy);input.aimMode='touch';input.touchDx=dx/length;input.touchDy=dy/length;
  shoot();game.grid.rebuild(game.enemies);
  for(let i=0;i<35&&!boss.dead;i++)updateShots(1/60);
  var defeated=boss.dead&&!game.campaignWire&&game.living.collapseLeft>0;
  for(let i=0;i<115;i++)update(1/60)`);
 assert.ok(r.run('climbing&&defeated&&!frameFault'));
 r.flush();r.flush();
 assert.equal(r.run('state'),'result');
 const raw=r.storage.get(SAVE_KEY);
 assert.ok(JSON.parse(raw).clearedMissions.includes('M06'));
 r.click('mission-select');r.click('select-mission','M07');r.click('deploy');
 r.run(`input.right=input.fire=true;input.aimMode='touch';input.touchDx=1;
  for(let i=0;i<45;i++)update(1/60);
  var moving=game.player.x>84&&game.shots.length>0;
  input.fire=false;for(let i=0;i<360&&game.player.x<574;i++){input.jump=game.player.onGround&&game.player.x>456&&game.player.x<544;update(1/60)}
  input.right=input.jump=false;input.up=true;
  for(let i=0;i<40&&!game.campaignWire.stats.attached;i++)update(1/60)`);
 assert.ok(r.run("moving&&game.campaignWire.target?.wireId==='mothership-support-west'&&!frameFault"));
});

const dodges=[['M01',4235,'spider',4],['M02',100,'spitter',0],['M03',650,'siegebeetle',0],
 ['M04',586,'heavygunner',0],['M07',1810,'sentrywalker',1]];
for(const [mission,x,type,area] of dodges)test(`${mission} representative horizontal volley: stationary hit control and reel/payout avoidance`,()=>{
 for(const tactic of ['stationary-low','reel','stationary-high','payout']){
  const r=start(mission);
  r.run(`game.area=${area};const p=game.player;p.x=${x};game.director.stopped=true;
   if(game.missionId==='M01'){startBoss();update(1/60)}
   const w=game.campaignWire;input.up=true;
   for(let i=0;i<45&&w.state!=='ATTACHED';i++)update(1/60);
   if('${tactic}'==='payout'||'${tactic}'==='stationary-high')for(let i=0;i<38&&p.y>62;i++)update(1/60);
   input.up=false;for(let i=0;i<25;i++)update(1/60);
   const hp=p.hp,from={x:p.x,y:p.y};const fired=w.stats.wireShots;
   enemyFire({type:'${type}',x:p.x-85,y:p.y+5,h:20},135);
   input.up=${tactic==='reel'};input.down=${tactic==='payout'};input.fire=true;
   for(let i=0;i<47;i++)update(1/60);
   var sample={hp,after:p.hp,from,y:p.y,attached:w.state==='ATTACHED',fired:w.stats.wireShots>fired}`);
  const sample=r.json('sample');
  if(tactic.startsWith('stationary'))assert.ok(sample.after<sample.hp,JSON.stringify({tactic,...sample}));
  else assert.ok(sample.after===sample.hp&&sample.attached&&sample.fired,JSON.stringify({tactic,...sample}));
 }
});

test('rotation, focus loss, resume and pagehide clear input but keep a valid fixture cable',()=>{
 const r=start('M02');
 r.run(`game.director.stopped=true;const w=game.campaignWire;input.up=true;
  for(let i=0;i<45&&w.state!=='ATTACHED';i++)update(1/60);
  var target=w.target;`);
 assert.ok(r.run('!!target'));
 const clean=()=>assert.ok(r.run("w.state==='ATTACHED'&&w.target===target&&!w.pending&&wirePadOwner===null&&aimPointer===null&&!input.up&&!input.fire"));
 for(const event of ['orientationchange','blur','pagehide']){
  r.pointer('.touch-left','pointerdown',{pointerId:81,clientX:160,clientY:0});
  r.pointer('aimPad','pointerdown',{pointerId:82,clientX:280,clientY:135});
  assert.ok(r.run('wirePadOwner===81&&aimPointer===82'));
  r.event(event);clean();
  if(event==='blur'){assert.equal(r.run('state'),'pause');r.click('resume');assert.equal(r.run('state'),'play');clean();}
 }
});
