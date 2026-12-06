import test from 'node:test';
import assert from 'node:assert/strict';
import {runtime} from './helpers/runtime.mjs';
import {INTEGRATION_COURSES} from '../js/dynamic-integration.js';
import {REAL_BOSS_ANCHORS} from '../js/boss-anchor.js';

const classes=['RANGER','SCOUT','GUARDIAN'],modes=['HYBRID','CLASSIC','PHYSICS'];
function start(course,cls='RANGER',mode='HYBRID'){
 const r=runtime(null,{debug:true,recordDraw:false,randomSeed:16041});
 r.click('test-lab');r.change('wireClass',cls);r.change('wireMode',mode);
 if(course.startsWith('M')){r.change('bossAnchorCourse',course);r.click('boss-anchor-start')}
 else{r.change('integrationCourse',course);r.click('integration-start')}
 r.run('var w=activeWire(),p=game.player,t=w.movingLab.boss');
 return r;
}
function cast(r){r.run('{const shots=w.stats.attached;input.up=true; for(let i=0;i<42&&w.stats.attached===shots;i++)update(1/60);input.up=false}')}

for(const id of Object.keys(INTEGRATION_COURSES))for(const cls of classes)for(const mode of modes){
 test(`COURSE${id} ${cls} ${mode}: first real attachment and release`,()=>{
  const r=start(id,cls,mode);cast(r);
  assert.ok(r.run("w.anchor.type==='BOSS_PART'&&w.target.partId==='WEST'"));
  if(id==='35'){
   r.run('while(game.time<3.1)update(1/60)');
   assert.ok(r.run("t.phase===2&&w.movingLab.integration.counters.phases===1&&w.movingLab.integration.counters.partLosses===1&&w.movingLab.lastRelease.reason==='BOSS_PART_REPLACED'"));
  }else{
   r.run('input.down=true;for(let i=0;i<6;i++)update(1/60);input.jump=true;update(1/60)');
   assert.equal(r.run('w.movingLab.lastRelease.reason'),'USER_RELEASE');
  }
  assert.ok(r.run('!frameFault&&!w.stats.numericFaults'));
 });
}
for(const mission of ['M04','M05','M07'])for(const cls of classes){
 test(`${mission} ${cls}: opaque shell cast, core and mandatory devices remain separate`,()=>{
  const r=start(mission,cls);
  r.run('Object.assign(p,{x:t.parts[0].x,y:116,onGround:true})');
  cast(r);
  assert.ok(r.run("w.anchor.type==='BOSS_PART'&&w.target.partId==='WEST'&&t.actor.shielded!==false"));
  assert.ok(r.run("t.parts.every(s=>!s.entity)&&t.parts.find(s=>s.partId==='CORE').wire===false&&game.platforms.every(x=>!x.bossPart)"));
  const before=r.json('[t.actor.hp,...t.actor.activeParts.map(e=>e.hp)]');
  r.run("damageEnemy(t.actor,999,{type:'rocket'});input.down=true;for(let i=0;i<6;i++)update(1/60)");
  assert.deepEqual(r.json('[t.actor.hp,...t.actor.activeParts.map(e=>e.hp)]'),before);
  r.run("input.jump=true;update(1/60)");
  assert.ok(r.run("w.movingLab.lastRelease.reason==='USER_RELEASE'&&!w.target"));
 });
}
test('B-06 has no registered shell anchor',()=>assert.equal(REAL_BOSS_ANCHORS.M06,undefined));

test('COURSE34 armor shot, fall, then a new fixed attachment in the same session',()=>{
 const r=start('34');cast(r);
 r.run(`var old=w.target,part=old.entity;input.up=true;
  for(let n=0;n<12;n++)update(1/60);input.up=false;
  for(let n=0;n<100&&!part.dead;n++){
   const dx=part.x-(p.x+(p.face>0?18:-3)),dy=part.y+part.h/2-p.y-13,d=Math.hypot(dx,dy);
   input.aimMode='touch';input.touchDx=dx/d;input.touchDy=dy/d;input.fire=true;update(1/60);
  }
  input.fire=false;
  var didFall=false;for(let n=0;n<40&&!p.onGround;n++){update(1/60);if(p.vy>0)didFall=true}
  input.up=false;update(1/60);input.up=true;for(let n=0;n<42&&w.stats.attached<2;n++)update(1/60)`);
 assert.ok(r.run("didFall&&part.dead&&w.movingLab.integration.counters.partLosses===1&&w.anchor.type==='STATIC'&&w.target.id==='recovery-overhead'"));
});

for(const source of ['bullet','contact','loss-and-hit'])test(`20 independent deaths and retries: ${source}`,t=>{
 let completed=0;
 for(let i=0;i<20;i++){
  const r=start('35'),writes=r.writes.length;cast(r);
  r.run(`game.lab.invincible=false;p.hp=1;p.invuln=0;
   if('${source}'==='contact'){p.x=t.actor.x;p.y=t.actor.y+15}
   else game.enemyShots.push({x:p.x,y:p.y+16,vx:0,vy:0,w:8,h:8,life:1,damage:15,normal:false});
   if('${source}'==='loss-and-hit'){
    var part=w.target.entity;part.hp=1;
    const gun=weapon(activeEquipment()[0]);
    // A round already in flight crosses the shell as the incoming round hits.
    game.shots.push({x:part.x,y:part.y+part.h/2,vx:0,vy:0,w:5,h:5,life:1,damage:gun.damage,type:gun.type,weapon:gun,rehit:{}});
   }
   update(1/60)`);
  assert.ok(r.run('p.dead&&!w.anchor&&!w.target&&!frameFault'));
  if(source==='loss-and-hit')assert.ok(r.run("part.dead&&w.movingLab.integration.events.some(e=>e.detail==='BOSS_PART_DESTROYED')"));
  r.flush();r.click('retry');
  assert.ok(r.run("state==='play'&&activeWire()!==w&&!activeWire().anchor&&activeWire().course==='35'"));
  r.run('w=activeWire()');cast(r);
  assert.equal(r.run('w.anchor.type'),'BOSS_PART');
  assert.equal(r.writes.length,writes);
  completed++;
 }
 t.diagnostic(JSON.stringify({source,completed}));
});

test('COURSE33 timed shutters repeatedly interrupt real tethers without crossing the shutter',t=>{
 for(let i=0;i<20;i++){
  const r=start('33');
  r.run("var gate=game.platforms.find(b=>b.integrationGate);Object.assign(gate,{x:55,y:92,w:18,h:5})");
  cast(r);
  r.run('while(game.time<2.68)update(1/60)');
  assert.ok(r.run("w.movingLab.lastRelease.reason==='ROPE_OBSTRUCTED'&&p.y>=97&&!w.anchor&&w.stats.numericFaults===0"));
  assert.ok(r.run('w.movingLab.integration.counters.obstructions===1'));
 }
 t.diagnostic('20/20 independent rope crossings with dynamic shutter timing');
});
