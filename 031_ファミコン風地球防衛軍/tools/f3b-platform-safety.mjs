import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {runtime} from '../tests/helpers/runtime.mjs';
import {VERSION,SAVE_KEY} from '../js/data.js';

const output=new URL('../reports/moving-platform-f3b/',import.meta.url);
mkdirSync(output,{recursive:true});
const cases=[];
for(const id of ['transport-1','transport-2'])for(const classId of ['RANGER','SCOUT','GUARDIAN']){
 const r=runtime(null,{debug:true,recordDraw:false,randomSeed:10417});
 r.click('test-lab');r.change('wireClass',classId);r.change('movingCourse','M04-TRANSPORT');r.click('moving-start');
 const save=r.storage.get(SAVE_KEY),writes=r.writes.length;
 const row=r.json(`(()=>{
  const g=game,p=g.player,w=activeWire(),dt=1/60,t=g.platforms.find(v=>v.id==='${id}');
  g.lab.invincible=false;
  const side=t.id==='transport-2';
  if(side)Object.assign(p,{x:t.x-7,y:116,onGround:true});
  // An enemy round already in flight at the starting checkpoint, with no
  // movement or injected hits once the clock starts.
  g.enemyShots.push({x:p.x-44,y:p.y+21,vx:360,vy:0,w:5,h:5,life:1,damage:12,normal:false});
  input.up=true;input.right=side;
  let attached=false,hit=null,tick=0,framesAttached=0,overlaps=0,maxError=0,landed=false,shotCount=0;
  const step=()=>{
   const before=p.hp,anchor=w.anchor?.targetId,oldSpeed=[p.vx,p.vy];
   update(dt);tick++;
   if(w.anchor?.targetId===t.id){attached=true;framesAttached++;maxError=Math.max(maxError,w.error??0)}
   if(p.hp<before)hit={tick,hp:[before,p.hp],beforeAnchor:anchor,afterAnchor:w.anchor?.targetId,
    oldSpeed,knockback:[p.vx,p.vy],platformSpeed:w.anchor?.vx};
   if(g.platforms.some(b=>b.active!==false&&p.x+7>b.x+.01&&p.x-7<b.x+b.w-.01&&p.y+32>b.y+.01&&p.y<b.y+b.h-.01))overlaps++;
  };
  while(!attached&&tick<36)step();
  input.up=input.right=false;
  input.down=input.fire=true;
  for(let i=0;i<14;i++)step();
  shotCount=w.stats.wireShots;
  input.down=input.fire=false;
  const yBeforeRelease=p.y;
  input.jump=true;step();input.jump=false;
  const release=w.movingLab.lastRelease;
  for(let i=0;i<60&&!p.onGround;i++)step();
  landed=p.onGround;
  const x0=p.x;
  input.left=input.fire=true;
  for(let i=0;i<20;i++)step();
  return {attached,framesAttached,hit,release,landed,yBeforeRelease,y:p.y,moveAfter:p.x-x0,
   shotCount,rescues:g.sky.rescues,overlaps,maxError,fault:!!frameFault,numeric:w.stats.numericFaults,dead:p.dead,tick};
 })()`);
 cases.push({id,classId,...row,saveUnchanged:r.writes.length===writes&&r.storage.get(SAVE_KEY)===save});
}
writeFileSync(new URL('m04-no-invincibility-results.json',output),JSON.stringify({version:VERSION,
 conditions:'Native M04 geometry in LAB, no invincibility. Initial enemy projectile and side-cast start position are fixtures.',cases},null,2)+'\n');
for(const row of cases)console.log(row.id,row.classId,row.attached,row.hit,row.release?.reason,row.overlaps,row.landed,row.moveAfter);
assert.ok(cases.every(r=>r.attached&&r.hit?.beforeAnchor===r.id&&r.hit.knockback[1]<0&&r.landed&&
 r.overlaps===0&&!r.numeric&&!r.fault&&!r.dead&&r.saveUnchanged),'Native safety fixture failed');
