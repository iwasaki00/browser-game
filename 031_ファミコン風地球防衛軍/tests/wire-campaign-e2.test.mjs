import test from 'node:test';
import assert from 'node:assert/strict';
import {runtime} from './helpers/runtime.mjs';
import {deploy} from '../tools/campaign-integration.mjs';
import {SAVE_KEY} from '../js/data.js';

const seed={version:2,clearedMissions:['M01','M02','M03'],unlocked:['A-01','S-02','M-18']};
const launch=(mission,id='RANGER',options={})=>{
 const r=runtime(seed,{recordDraw:false,...options});deploy(r,mission,id,options.weapons);return r;
};
const anchors={
 M03:[[650,'coast-loading-beam'],[1593,'M03-1600-120',true],[2761,'coast-defense-beam'],
  [4026,'coast-quay-gantry'],[5534,'coast-arena-beam']],
 M04:[[586,'sky-rooftop-beam'],[1574,'sky-defense-beam'],[2868,'sky-transfer-west'],
  [4272,'sky-approach-beam'],[6254,'sky-arena-beam']]
};
for(const [mission,areas] of Object.entries(anchors))test(`${mission} real anchors across five areas and three classes`,()=>{
 for(const id of ['RANGER','SCOUT','GUARDIAN'])for(const [area,[x,target,diagonal=false]] of areas.entries()){
  const r=launch(mission,id);
  // Local starting-position fixture. The shot, collision and contact are real.
  r.run(`game.area=${area};game.player.x=${x};game.player.invuln=3600;
   if(game.player.x>${mission==='M03'?5480:6200}){startBoss();update(1/60)}
   input.up=true;input.right=${diagonal};
   for(let i=0;i<45&&!game.campaignWire.stats.attached;i++)update(1/60)`);
  assert.equal(r.run('game.campaignWire.target?.wireId'),target,`${id} area ${area+1}`);
  const bounds=r.run('viewBounds(game.camera,view.zoom)');
  assert.ok(r.run('game.player.x')>=bounds.left&&r.run('game.player.x')<=bounds.right);
 }
});

test('moving transports stop a trace without becoming anchors; water is not an anchor',()=>{
 const r=launch('M04','GUARDIAN');
 r.run(`var p={...game.player,x:3040,y:140,onGround:true},w=freshCampaignWire(p.classId);
  var transport=game.platforms.find(t=>t.moving);transport.x=3010;
  for(let i=0;i<30;i++)moveWire(p,{up:true},game.wireGeometry,w,1/60)`);
 assert.equal(r.run('w.stats.attached'),0);
 assert.equal(r.run('w.stats.failed'),1);
 assert.equal(r.run('transport.wire'),false);
 const coast=launch('M03');
 assert.ok(coast.run("game.platforms.filter(t=>t.kind==='quay').every(t=>t.wire===false)"));
 assert.equal(coast.run('game.platforms.length'),9);
});

test('M03 crosses the first inlet by swinging and lands on the real opposite quay',()=>{
 const r=launch('M03','SCOUT');
 r.run(`game.area=3;game.player.x=4026;game.player.invuln=3600;input.up=true;
  for(let i=0;i<32;i++)update(1/60);
  var anchorBefore=game.campaignWire.target?.wireId;
  input.right=true;
  for(let i=0;i<60&&game.player.x<4070;i++)update(1/60);
  input.up=false;input.jump=true;update(1/60);input.jump=false;
  for(let i=0;i<120&&!(game.player.x>4091&&game.player.y===116&&game.player.onGround);i++)update(1/60)`);
 assert.equal(r.run('anchorBefore'),'coast-quay-gantry');
 assert.ok(r.run('game.player.x>4091&&game.player.y===116&&game.player.onGround'));
 assert.equal(r.run('game.coast.rescues'),0);
 assert.ok(r.run('game.campaignWire.stats.releases')>0);
});

test('M03 rescue clears a live shot and preserves the original 12 damage',()=>{
 const r=launch('M03');
 r.run(`game.area=3;game.coast.safeX=4030;game.player.x=4070;game.player.y=148;
  game.player.vy=120;game.player.onGround=false;input.up=true;
  var old=game.campaignWire;for(let i=0;i<20&&!game.coast.rescues;i++)update(1/60)`);
 assert.equal(r.run('game.coast.rescues'),1);
 assert.equal(r.run('game.player.hp'),88);
 assert.equal(r.run('game.player.x'),4030);
 assert.ok(r.run("game.campaignWire!==old&&game.campaignWire.state==='READY'&&!game.campaignWire.pending"));
});

test('M04 rescue clears pending wire input at the existing safe roof',()=>{
 const r=launch('M04');
 r.run(`game.area=2;game.sky.safeX=2830;
  Object.assign(game.player,{x:2965,y:206,vy:120,onGround:false});input.up=true;
  var old=game.campaignWire;update(1/60)`);
 assert.equal(r.run('game.sky.rescues'),1);
 assert.equal(r.run('game.player.hp'),88);
 assert.equal(r.run('game.player.x'),2830);
 assert.ok(r.run("game.player.y===116&&game.campaignWire!==old&&game.campaignWire.state==='READY'&&!game.campaignWire.pending"));
});

test('all three classes can catch a reachable beam while falling and return to safe ground',()=>{
 for(const id of ['RANGER','SCOUT','GUARDIAN']){
  const r=launch('M03',id);
  r.run(`game.area=3;game.player.invuln=3600;Object.assign(game.player,{x:4070,y:126,vy:110,onGround:false});input.up=true;
   for(let i=0;i<110&&!game.coast.rescues&&!game.campaignWire.stats.recoveries;i++)update(1/60);
   input.right=true;
   for(let i=0;i<65&&game.player.x<4091;i++)update(1/60);
   input.up=false;input.jump=true;update(1/60);input.jump=false;
   for(let i=0;i<90&&!(game.player.x>4091&&game.player.y===116&&game.player.onGround);i++)update(1/60)`);
  assert.equal(r.run('game.coast.rescues'),0,id);
  assert.equal(r.run('game.campaignWire.stats.recoveries'),1,id);
  assert.ok(r.run('game.player.x>4091&&game.player.y===116&&game.player.onGround'),id);
 }
});

test('M04 accelerated beam-to-beam reattachment uses fixed surfaces only',()=>{
 const r=launch('M04','SCOUT');
 r.run(`game.area=2;game.player.x=2868;game.player.invuln=3600;input.up=true;
  for(let i=0;i<40;i++)update(1/60);
  var first=game.campaignWire.target?.wireId;
  input.right=true;input.up=false;
  for(let i=0;i<80&&game.player.x<2895;i++)update(1/60);
  input.down=false;input.jump=true;update(1/60);input.jump=false;
  var matched=false;
  for(let i=0;i<100&&!matched;i++){
   input.up=game.player.x>=2960;update(1/60);
   if(game.campaignWire.target?.wireId==='sky-transfer-east')matched=true;
  }`);
 assert.equal(r.run('first'),'sky-transfer-west');
 assert.ok(r.run('matched&&game.campaignWire.stats.reHits>0'));
});

test('M03 and M04 wire reeling can fire independently at flying enemies',()=>{
 for(const [mission,x,type] of [['M03',650,'skyray'],['M04',586,'interceptor']]){
  const r=launch(mission);
  r.run(`var p=game.player,w=game.campaignWire;p.x=${x};input.up=true;
   for(let i=0;i<40&&!w.stats.attached;i++)update(1/60);
   p.face=-1;var target=spawnEnemy('${type}',p.x-90,p.y-24);
   const dx=target.x-p.x+3,dy=target.y+target.h/2-p.y-13,len=Math.hypot(dx,dy);
   input.aimMode='touch';input.touchDx=dx/len;input.touchDy=dy/len;input.fire=true;
   update(1/60);input.fire=false;
   game.grid.rebuild(game.enemies);
   for(let i=0;i<25&&target.hp===target.maxHp;i++)updateShots(1/60)`);
  assert.ok(r.run("w.state==='ATTACHED'&&w.stats.wireShots===1&&target.hp<target.maxHp"),mission);
 }
});

test('M04 moving from a live cable across the boss entrance resets it and spawns the real boss',()=>{
 const r=launch('M04','SCOUT');
 r.run('game.area=4;game.player.x=6166;game.player.invuln=3600;input.up=input.right=true;var first=game.campaignWire;for(let i=0;i<90&&!game.bossStarted;i++)update(1/60)');
 assert.ok(r.run("game.bossStarted&&game.enemies.some(e=>e.type==='fortress')"));
 assert.ok(r.run("first!==game.campaignWire&&!game.campaignWire.target&&!game.campaignWire.pending"));
});

test('SCOUT release at 460px/s cannot tunnel through the thin beam side',()=>{
 for(const [mission,beamId] of [['M03','coast-loading-beam'],['M04','sky-rooftop-beam']]){
  const r=launch(mission,'SCOUT');
  r.run(`var beam=game.wireStructures.find(t=>t.wireId==='${beamId}'),p=game.player,w=game.campaignWire;
   // Speed and position are boundary inputs, not a claimed route pass.
   Object.assign(p,{x:beam.x-13,y:beam.y+3,vx:460,vy:0,onGround:false});
   w.state='RELEASED';moveWire(p,{right:true},game.wireGeometry,w,1/30)`);
  assert.equal(r.run('p.x'),r.run('beam.x-7'));
  assert.ok(r.run('Math.hypot(p.vx,p.vy)<=460+1e-6'));
  assert.equal(r.run('w.stats.numericFaults'),0);
 }
});

const scenarios=['ready','firing','attached','reel','payout','swing','released','refire','climb','mine','crowded'];
function bossFixture(mission,scenario,id='RANGER'){
 const next=mission==='M03'?'M04':'M05';
 const r=launch(mission,id,{weapons:scenario==='mine'?['M-18','A-01']:['A-01','S-02']});
 r.run(`
  game.area=4;game.player.x=${mission==='M03'?5534:6254};game.player.invuln=3600;
  startBoss();var boss=game.enemies.find(isBoss);
  if(game.sky)resetSkyBossPhase(game,boss,3);
  boss.hp=1;boss.x=game.player.x+44;update(1/60);
  const p=game.player,mode='${scenario}';
  const w=game.campaignWire;
  if(w&&!['ready','mine','firing','climb'].includes(mode)){
   input.up=true;
   for(let i=0;i<34;i++)update(1/60);
  }
  if(w&&mode==='firing'){input.up=true;update(1/60);update(1/60)}
  if(w&&mode==='attached')input.up=false;
  if(w&&['payout','swing'].includes(mode)){input.up=false;input.down=mode==='payout';input.right=mode==='swing';update(1/60)}
  if(w&&['released','refire'].includes(mode)){
   input.up=false;input.jump=true;update(1/60);input.jump=false;
   if(mode==='refire'){input.up=true;for(let i=0;i<12&&w.state!=='FIRING';i++)update(1/60)}
  }
  if(w&&mode==='climb'){
   const beam=game.wireStructures.at(-1);
   Object.assign(p,{x:beam.x-10,y:beam.y+2,vx:0,vy:0,onGround:false});
   input.up=input.right=true;
   for(let i=0;i<32&&!w.climb;i++)update(1/60);
  }
  var phaseBefore=w?.state??'READY',wasClimbing=!!w?.climb;
  input.aimMode='touch';
  if(mode==='crowded')for(let i=0;i<96;i++){input.touchDx=-1;input.touchDy=0;p.shotCd=0;shoot()}
  boss.x=p.x+(mode==='mine'?20:44);
  const target=game.sky?skyCore(boss):{x:boss.x,y:boss.y+boss.h*.65};
  const dx=target.x-p.x-18,dy=target.y-p.y-13,len=Math.hypot(dx,dy)||1;
  input.touchDx=dx/len;input.touchDy=dy/len;p.face=1;p.shotCd=0;shoot();
  if(mode==='mine')useRemoteMines();
  else{game.grid.rebuild(game.enemies);for(let i=0;i<30&&!boss.dead;i++)updateShots(1/60)}
 `);
 const expected={ready:'READY',firing:'FIRING',attached:'ATTACHED',reel:'ATTACHED',payout:'ATTACHED',
  swing:'ATTACHED',released:'RELEASED',refire:'FIRING',climb:'ATTACHED',mine:'READY',crowded:'ATTACHED'};
 assert.equal(r.run('phaseBefore'),expected[scenario]);
 if(scenario==='climb')assert.equal(r.run('wasClimbing'),true);
 assert.equal(r.run('boss.dead'),true);
 assert.equal(r.run('!!game.campaignWire'),false);
 if(mission==='M04'){
  r.run('for(let i=0;i<40;i++)update(1/60)');
  assert.ok(r.run('game.enemies.includes(boss)&&game.bossDefeat.elapsed>.5'));
 }
 r.flush();r.flush();assert.equal(r.run('state'),'result');
 const saved=r.storage.get(SAVE_KEY);assert.ok(JSON.parse(saved).clearedMissions.includes(mission));
 r.run('completeMission()');assert.equal(r.storage.get(SAVE_KEY),saved);
 r.click('mission-select');r.click('select-mission',next);r.click('deploy');
 assert.equal(r.run('game.missionId'),next);
 assert.equal(r.run('!!game.campaignWire'),next==='M04'&&id!=='WING');
 if(scenario==='mine')r.key('keydown','q');
 r.key('keydown','ArrowRight');r.pointer('aimPad','pointerdown',{clientX:280,clientY:90});
 const raf=r.rafCount();
 r.run('for(let i=0;i<55;i++)animationFrame(10000+i*1000/60)');
 assert.ok(r.run('game.player.x>84&&game.shots.length>0&&!frameFault'));
 assert.equal(r.rafCount(),raf+55);
}
for(const mission of ['M03','M04'])for(const mode of scenarios)test(`${mission} ${mode} defeat → result → live sortie`,()=>bossFixture(mission,mode));
test('WING B04 defeat → result → live M05 sortie',()=>bossFixture('M04','ready','WING'));
