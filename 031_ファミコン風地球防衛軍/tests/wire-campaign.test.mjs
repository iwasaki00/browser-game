import test from 'node:test';
import assert from 'node:assert/strict';
import {runtime} from './helpers/runtime.mjs';
import {SAVE_KEY} from '../js/data.js';
import {deploy} from '../tools/campaign-integration.mjs';

const missions=Array.from({length:8},(_,i)=>'M0'+(i+1));
const seed={version:2,clearedMissions:missions};
const launch=(mission,classId,options={})=>{
 const r=runtime(seed,{recordDraw:false,...options});
 deploy(r,mission,classId);
 return r;
};

test('normal sorties enable HYBRID class settings in all eight missions for ground classes',()=>{
 for(const mission of missions)for(const id of ['RANGER','SCOUT','GUARDIAN','WING']){
  const r=launch(mission,id);
  const enabled=id!=='WING';
  assert.equal(r.run('!!game.campaignWire'),enabled,`${mission} ${id}`);
  assert.equal(r.get('gameShell').dataset.wire,String(enabled));
  if(enabled)assert.equal(r.run('game.campaignWire.settings.max'),{RANGER:180,SCOUT:240,GUARDIAN:140}[id]);
 }
});

test('debug sortie toggle uses volatile state and CUSTOM cannot leak into campaign',()=>{
 for(const search of ['','?debug=1','?debug=2']){
  const r=runtime(seed,{search,recordDraw:false});
  const normal=r.storage.get(SAVE_KEY);
  r.click('start');r.click('select-mission','M01');
  r.get('campaignWireSwitch').listeners.change[0]({target:{checked:false}});
  r.click('deploy');
  assert.equal(r.run('!!game.campaignWire'),!search);
  if(search==='?debug=2')assert.equal(r.storage.get(SAVE_KEY),normal);
 }
 const r=runtime(seed,{debug:true,recordDraw:false});
 r.click('test-lab');r.change('wireProfile','CUSTOM');r.change('', '390',undefined,{wireSetting:'max'});
 r.click('wire-start');assert.equal(r.run('game.lab.wire.settings.max'),390);
 r.click('lab-exit');deploy(r,'M01','RANGER');
 assert.equal(r.run('game.campaignWire.settings.max'),180);
});

test('M01 secures a real city platform from the road and preserves SCOUT ground dash',()=>{
 const r=launch('M01','SCOUT');
 r.key('keydown','ArrowRight');r.key('keydown','c');
 r.run('for(let i=0;i<8;i++)update(1/60)');
 assert.ok(r.run('game.player.x')>100);
 r.key('keyup','c');
 r.run('for(let i=0;i<240&&game.player.x<512;i++)update(1/60)');
 r.key('keydown','ArrowUp');
 r.run('for(let i=0;i<30&&!game.campaignWire.stats.attached;i++)update(1/60)');
 assert.ok(r.run('game.campaignWire.stats.attached>0'));
 assert.equal(r.run('game.campaignWire.target?.wireId'),'M01-520-120');
});

test('M02 supports reeling and fire together and clears held state at pause',()=>{
 const r=launch('M02','GUARDIAN');
 r.pointer('aimPad','pointerdown',{pointerId:44,clientX:280,clientY:110});
 r.key('keydown','ArrowUp');r.run('for(let i=0;i<42;i++)update(1/60)');
 assert.equal(r.run('game.campaignWire.target.kind'),'ceiling');
 assert.ok(r.run('game.campaignWire.stats.wireShots')>0);
 const before=r.run('game.campaignWire.length');
 r.key('keyup','ArrowUp');r.key('keydown','ArrowDown');r.run('for(let i=0;i<12;i++)update(1/60)');
 assert.ok(r.run('game.campaignWire.length')>before);
 r.key('keyup','ArrowDown');
 r.key('keydown',' ');r.run('update(1/60)');
 assert.equal(r.run('game.campaignWire.state'),'RELEASED');
 r.key('keyup',' ');r.key('keydown','ArrowUp');r.run('update(1/60)');
 assert.ok(r.run('game.campaignWire.pending'));
 r.click('pause-game');assert.equal(r.run('game.campaignWire.pending'),null);
 assert.equal(r.run('input.fire||input.up||input.jump'),false);
 r.click('resume');r.key('keydown','q');assert.equal(r.run('game.player.weaponSlot'),1);
});

test('M01 pending or living midboss prevents a high speed approach from bypassing it',()=>{
 const r=launch('M01','SCOUT');
 // Boundary fixture; move through the update, with the real spawn director.
 r.run('game.player.x=2148;game.player.y=23;game.player.onGround=false;input.right=true;for(let i=0;i<35;i++)update(1/60)');
 assert.equal(r.run('game.director.midbossSpawned&&game.midbossAlive'),true);
 assert.ok(r.run('game.player.x<=2150'));
 assert.equal(r.run('game.bossStarted'),false);
});

test('M02 barriers remain colliders and cannot act as anchors',()=>{
 const r=launch('M02','RANGER');
 r.run("game.player.x=2501;input.right=true;for(let i=0;i<30;i++)update(1/60)");
 assert.equal(r.run('game.player.x'),2501);
 assert.equal(r.run("game.platforms.filter(t=>t.kind==='barrier').every(t=>t.wire===false)"),true);
 r.run('game.player.x=2499;input.up=true;for(let i=0;i<15;i++)update(1/60)');
 assert.equal(r.run("game.campaignWire.target?.kind==='barrier'"),false);
});

test('all ten M01/M02 areas have reachable real collision anchors for each ground class',()=>{
 const positions={
  M01:[[513,116,true,520],[1201,116,true,1220],[2689,116,true,2700],[3476,116,true,3500],[4235,116,false,4205]],
  M02:[[100,116,false,0],[950,116,false,0],[2175,40,false,0],[3450,116,false,0],[4650,116,false,4500]]
 };
 for(const [mission,areas] of Object.entries(positions)){
  for(const id of ['RANGER','SCOUT','GUARDIAN'])for(const [area,[x,y,diagonal,targetX]] of areas.entries()){
   const r=launch(mission,id);
   r.run(`game.area=${area};game.director.stopped=true;Object.assign(game.player,{x:${x},y:${y}});
    if(game.missionId==='M01'&&game.area===4){startBoss();update(1/60)}
    input.up=true;input.right=${diagonal};
    for(let i=0;i<35&&!game.campaignWire.stats.attached;i++)update(1/60)`);
   assert.equal(r.run('game.campaignWire.target?.x'),targetX,`${mission} ${id} AREA ${area+1}`);
   assert.ok(r.run('game.campaignWire.target.wireId'));
  }
 }
});

test('LAB checkpoints can opt into the campaign wire without normal writes',()=>{
 const r=runtime(seed,{debug:true,recordDraw:false}),before=r.storage.get(SAVE_KEY),writes=r.writes.length;
 r.click('test-lab');r.change('labCampaignWire','',true);r.change('labStageMission','M02');
 r.click('lab-stage-start');
 assert.equal(r.run('game.campaignWire.campaign'),true);
 r.run('update(1/60)');
 r.key('keydown','ArrowUp');r.run('for(let i=0;i<40;i++)update(1/60)');
 assert.equal(r.run('game.campaignWire.target.kind'),'ceiling');
 assert.equal(r.storage.get(SAVE_KEY),before);assert.equal(r.writes.length,writes);
});

test('direction and FIRE retain separate pointer ownership; cancel releases the direction pad',()=>{
 const r=launch('M02','SCOUT');
 r.pointer('.touch-left','pointerdown',{pointerId:81,clientX:290,clientY:12});
 r.pointer('aimPad','pointerdown',{pointerId:82,clientX:280,clientY:135});
 assert.deepEqual(r.json('[input.right,input.up,input.fire,input.touchDx>0,input.touchDy>0]'),[true,true,true,true,true]);
 r.pointer('.touch-left','lostpointercapture',{pointerId:81});
 assert.deepEqual(r.json('[input.right,input.up,input.fire,wirePadOwner]'),[false,false,true,null]);
 r.pointer('aimPad','pointercancel',{pointerId:82});
 assert.equal(r.run('input.fire'),false);
});

test('crossing a real area threshold while attached discards the old anchor',()=>{
 const r=launch('M02','SCOUT');
 // Start close to the boundary; connection and crossing then use actual input.
 r.run('game.area=0;game.player.x=850;input.up=true;input.right=true;var original=game.campaignWire;for(let i=0;i<100&&game.area===0;i++)update(1/60)');
 assert.ok(r.run('original.stats.attached>0'));
 assert.equal(r.run('game.area'),1);
 assert.notEqual(r.run('game.campaignWire'),r.run('original'));
 assert.equal(r.run('game.campaignWire.anchor??null'),null);
});

const killCases=['ready','firing','attached','reeling','payout','swing','released','refire','mine','crowded'];
for(const scenario of killCases)test(`boss defeat and next live sortie with wire state ${scenario}`,()=>{
 const mission=['payout','swing','refire','mine'].includes(scenario)?'M02':'M01';
 const next=mission==='M01'?'M02':'M03';
 const r=runtime({version:2,clearedMissions:mission==='M02'?['M01']:[],unlocked:['A-01','S-02','M-18']},{recordDraw:false});
 deploy(r,mission,'RANGER',scenario==='mine'?['M-18','A-01']:['A-01','S-02']);
 // Isolated late-boss fixture. Verify actual projectile/explosion completion
 // and public result actions, separately from continuous campaign trials.
 r.run(`game.player.x=${mission==='M01'?4245:4860};game.player.invuln=3600;game.area=4;
  startBoss();var boss=game.enemies.find(isBoss);
  boss.hp=1;boss.x=game.player.x+49;update(1/60);
  const shotAt=()=>{const p=game.player,dx=boss.x-p.x-18,dy=boss.y+boss.h*.65-p.y-13,l=Math.hypot(dx,dy)||1;
   input.aimMode='touch';input.touchDx=dx/l;input.touchDy=dy/l;p.shotCd=0;shoot()};
  var queuedState;
  if(!['ready','mine','firing'].includes('${scenario}')){
   input.up=true;
   for(let i=0;i<27;i++)update(1/60);
  }
  if('${scenario}'==='firing'){input.up=true;update(1/60);update(1/60)}
  if('${scenario}'==='attached')input.up=false;
  if('${scenario}'==='payout'||'${scenario}'==='swing'){
   input.up=false;input.down='${scenario}'==='payout';input.left='${scenario}'==='swing';update(1/60)
  }
  if(['released','refire'].includes('${scenario}')){
   input.up=false;input.jump=true;update(1/60);input.jump=false;
   if('${scenario}'==='refire'){
    input.up=true;for(let i=0;i<15&&game.campaignWire.state!=='FIRING';i++)update(1/60)
   }
  }
  if('${scenario}'==='crowded'){
   for(let i=0;i<95;i++){input.aimMode='touch';input.touchDx=-1;input.touchDy=0;game.player.shotCd=0;shoot()}
  }
  queuedState=game.campaignWire.state;
  if('${scenario}'==='mine'){boss.x=game.player.x+20;shotAt();useRemoteMines()}
  else{shotAt();game.grid.rebuild(game.enemies);for(let i=0;i<25&&!boss.dead;i++)updateShots(1/60)}
 `);
 const expected={ready:'READY',mine:'READY',firing:'FIRING',attached:'ATTACHED',reeling:'ATTACHED',
  payout:'ATTACHED',swing:'ATTACHED',released:'RELEASED',refire:'FIRING',crowded:'ATTACHED'};
 assert.equal(r.run('queuedState'),expected[scenario]);
 assert.equal(r.run('boss.dead'),true);
 assert.equal(r.run('game.campaignWire'),null);
 assert.equal(r.run('game.shots.length'),0);
 r.flush();r.flush();assert.equal(r.run('state'),'result');
 const saved=r.storage.get(SAVE_KEY);
 assert.ok(JSON.parse(saved).clearedMissions.includes(mission));
 r.run('completeMission()');assert.equal(r.storage.get(SAVE_KEY),saved);
 r.click('mission-select');r.click('select-mission',next);r.click('deploy');
 assert.equal(r.run('game.missionId'),next);
 assert.equal(r.run('!!game.campaignWire'),['M02','M03'].includes(next));
 if(scenario==='mine')r.key('keydown','q');
 r.key('keydown','ArrowRight');
 r.pointer('aimPad','pointerdown',{clientX:280,clientY:90});
 r.run('for(let i=0;i<30;i++)update(1/60)');
 assert.ok(r.run('game.player.x>80&&game.time>.4&&game.shots.length>0'));
});
