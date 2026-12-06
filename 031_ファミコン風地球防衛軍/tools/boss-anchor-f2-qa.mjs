import {mkdirSync,writeFileSync} from 'node:fs';
import {runtime} from '../tests/helpers/runtime.mjs';
import {VERSION,SAVE_KEY} from '../js/data.js';

const output=new URL('../reports/boss-anchor-f2/',import.meta.url);
const airRoute=process.argv.includes('--air');
const swingOverride=process.argv.find(arg=>arg.startsWith('--swing='))?.slice(8);
mkdirSync(output,{recursive:true});
const cases=[];
for(const classId of ['RANGER','SCOUT','GUARDIAN']){
 const swing=swingOverride==null?(classId==='RANGER'?40:32):Number(swingOverride);
 const r=runtime(null,{debug:true,recordDraw:false,randomSeed:10417});
 r.click('test-lab');r.change('wireClass',classId);r.change('bossAnchorCourse','31');r.click('boss-anchor-start');
 const writes=r.writes.length,save=r.storage.get(SAVE_KEY),start=performance.now();
 r.run(`var metrics=(()=>{
  const dt=1/60,w=activeWire(),p=game.player,lab=w.movingLab,b=lab.boss;
  // One durable boss and shell so the same instance survives repeated fire.
  b.actor.hp=b.actor.maxHp=1e8;b.parts[0].entity.hp=b.parts[0].entity.maxHp=1e8;
  const [west,east,aft]=b.parts;
  const fixed=game.platforms.filter(t=>t.wire&&!t.moving),decks=game.platforms.filter(t=>t.moving);
  const route=[west,east,aft,fixed[0],fixed[1],decks[0],decks[1],west,fixed[0],decks[0],east,decks[1],fixed[1],aft];
  const unique=new Set(),transfers={},reasons={};
  const kind=t=>t.bossPart?'BOSS_PART':t.moving?'MOVING_PLATFORM':'STATIC';
  let index=0,hold=0,seen=0,air=0,chain=0,airChainMax=0,previous=null,lastRelease=null;
  let maxSpeed=0,maxError=0,maxRelative=0,overlaps=0,outside=0,peak=0,switches=0,lastSlot=p.weaponSlot;
  let stalled=0,advances=0,lastAdvance=0,airRequest=0,airDirection=0;
  for(let i=0;i<36000;i++){
   input.up=input.down=input.left=input.right=input.jump=false;
   // Fire toward the arena boundary between switches, not into the new anchor.
   input.fire=i%120<50;input.aimMode='touch';input.touchDx=1;input.touchDy=0;
   if(w.state==='ATTACHED'){
    hold++;
    if(hold<=8)input.up=true;
    else if(hold<=16)input.down=true;
    if(hold===18)switchWeapon();
    const next=route[(index+1)%route.length],direct=next.x-p.x;
    const swingTicks=${swing};
    if(${airRoute}&&w.target?.bossPart&&next.bossPart&&hold>12&&hold<=swingTicks){
     input.left=direct<0;input.right=direct>0;
    }
    if(hold>=(${airRoute}&&w.target?.bossPart&&next.bossPart?swingTicks:22))input.jump=true;
   }else{
    if(hold||i-lastAdvance>240){index=(index+1)%route.length;hold=0;advances++;lastAdvance=i;airRequest=0}
    else if(i-lastAdvance>120)stalled++;
    const target=route[index],dx=(target.bossPart?target.x:target.x+target.w/2)-p.x;
    if(p.onGround&&Math.abs(dx)>8){input.left=dx<0;input.right=dx>0}
    else if(p.onGround)input.up=true;
    else if(${airRoute}&&target.bossPart&&w.wait===0&&w.state!=='FIRING'){
     const x=dx-p.vx*.03,ahead=p.y+12+p.vy*.03-target.y;
     if(!airRequest&&i-lastAdvance<26&&ahead>9&&(Math.abs(x)<target.w*.40||Math.abs(Math.abs(x)-ahead)<target.w*.4)){
      airRequest=4;airDirection=Math.abs(x)<target.w*.40?0:Math.sign(x);
     }
     if(airRequest>0){airRequest--;input.up=true;input.left=airDirection<0;input.right=airDirection>0}
     else if(i-lastAdvance<30){input.left=dx<-10;input.right=dx>10}
    }
   }
   const lastAir=w.stats.airAttached;
   update(dt);
   if(p.weaponSlot!==lastSlot){switches++;lastSlot=p.weaponSlot}
   if(w.stats.attached>seen){
    seen=w.stats.attached;
    const t=w.target;
    if(t){
     const tag=kind(t);unique.add(t.id);
     if(previous&&previous!==t){const pair=kind(previous)+' → '+tag;transfers[pair]=(transfers[pair]??0)+1}
     if(w.stats.airAttached>lastAir){if(previous?.bossPart&&t.bossPart&&previous!==t)air++;airChainMax=Math.max(airChainMax,++chain)}
     previous=t;
    }
   }
   if(p.onGround)chain=0;
   if(lab.lastRelease&&lab.lastRelease!==lastRelease){lastRelease=lab.lastRelease;reasons[lastRelease.reason]=(reasons[lastRelease.reason]??0)+1}
   if(w.anchor?.localX!=null){
    maxSpeed=Math.max(maxSpeed,Math.hypot(w.anchor.vx,w.anchor.vy));
    maxRelative=Math.max(maxRelative,Math.hypot(p.vx-w.anchor.vx,p.vy-w.anchor.vy));
   }
   if(w.state==='ATTACHED')maxError=Math.max(maxError,w.error??0);
   if(game.platforms.some(t=>t.active!==false&&p.x+7>t.x+1e-6&&p.x-7<t.x+t.w-1e-6&&p.y+32>t.y+1e-6&&p.y<t.y+t.h-1e-6))overlaps++;
   if(p.y<0||p.x<8||p.x>game.world.width-25)outside++;
   peak=Math.max(peak,game.enemies.length+game.shots.length+game.enemyShots.length+game.effects.length+game.arsenal.installations.length);
  }
  return {seconds:game.time,attachmentIds:[...unique],transfers,air,airChainMax,overlaps,outside,
   maxAnchorSpeed:maxSpeed,maxRelative,maxError,peak,switches,stalled,advances,reasons,stats:w.stats,counters:lab.counters,
   partsDestroyed:b.destroyed,fault:!!frameFault};
 })()`);
 const row=r.json('metrics');
 row.normalSaveWrites=r.writes.length-writes;
 row.safetyPass=row.seconds>=599.99&&!row.fault&&!row.overlaps&&!row.outside&&!row.normalSaveWrites&&r.storage.get(SAVE_KEY)===save&&!row.stats.numericFaults;
 row.targetsMet=row.attachmentIds.filter(id=>id.startsWith('LAB BOSS:')).length>=3&&(row.transfers['BOSS_PART → BOSS_PART']??0)>=20&&row.air>=10;
 cases.push({classId,swing,wallMs:Math.round(performance.now()-start),...row});
 console.log(classId,row.safetyPass,row.targetsMet,row.stats.attached,row.transfers,'air',row.air,'overlaps',row.overlaps);
}
writeFileSync(new URL(airRoute?'long-duration-air-results.json':'long-duration-results.json',output),JSON.stringify({version:VERSION,environment:process.version,cases},null,2)+'\n');
if(cases.some(r=>!r.safetyPass))process.exitCode=1;
