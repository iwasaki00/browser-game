import {mkdirSync,writeFileSync} from 'node:fs';
import {runtime} from '../tests/helpers/runtime.mjs';
import {VERSION,SAVE_KEY} from '../js/data.js';

const f3b=process.argv.includes('--f3b');
const f3a2=f3b||process.argv.includes('--f3a2');
const f3a=f3a2||process.argv.includes('--f3a');
const chainOnly=process.argv.includes('--chain');
const f3c=process.argv.includes('--f3c');
const f3d=process.argv.includes('--f3d');
const output=new URL(process.argv.includes('--rc1-a')?`../reports/wire-action-rc1-a/${f3a?'course36':'course31'}/`:f3c||f3d?`../reports/${f3d?'wire-campaign-f3d':'boss-campaign-f3c'}/${f3a?'course36':'course31'}/`:f3b?'../reports/moving-platform-f3b/':f3a2?'../reports/dynamic-integration-f3a2/':f3a||chainOnly?'../reports/dynamic-integration-f3a/':'../reports/boss-anchor-f2/',import.meta.url);
const airRoute=process.argv.includes('--air')||f3a;
const swingOverride=process.argv.find(arg=>arg.startsWith('--swing='))?.slice(8);
mkdirSync(output,{recursive:true});
const cases=[];
for(const classId of ['RANGER','SCOUT','GUARDIAN']){
 const swing=swingOverride==null?(classId==='RANGER'?40:32):Number(swingOverride);
 const r=runtime(null,{debug:true,recordDraw:false,randomSeed:10417});
 r.click('test-lab');r.change('wireClass',classId);
 if(f3a||chainOnly){r.change('integrationCourse',chainOnly?'32':'36');r.click('integration-start')}
 else{r.change('bossAnchorCourse','31');r.click('boss-anchor-start')}
 const writes=r.writes.length,save=r.storage.get(SAVE_KEY),start=performance.now();
 r.run(`var metrics=(()=>{
  const dt=1/60,w=activeWire(),p=game.player,lab=w.movingLab,b=lab.boss;
  // One durable boss and shell so the same instance survives repeated fire.
  b.actor.hp=b.actor.maxHp=1e8;
  if(!${f3a}&&b.parts[0].entity)b.parts[0].entity.hp=b.parts[0].entity.maxHp=1e8;
  const [west,east,aft]=b.parts;
  const fixed=game.platforms.filter(t=>t.wire&&!t.moving),decks=game.platforms.filter(t=>t.moving);
  const route=[west,east,aft,fixed[0],fixed[1],decks[0],decks[1],west,fixed[0],decks[0],east,decks[1],fixed[1],aft];
  const unique=new Set(),dynamicTargets=new Set(),transfers={},groundTransfers={},airTransfers={},reasons={};
  const kind=t=>t.bossPart?'BOSS_PART':t.moving?'MOVING_PLATFORM':'STATIC';
  let index=0,hold=0,seen=0,air=0,chain=0,airChainMax=0,previous=null,lastRelease=null;
  let maxSpeed=0,maxError=0,maxRelative=0,overlaps=0,outside=0,peak=0,switches=0,lastSlot=p.weaponSlot;
  let stalled=0,advances=0,lastAdvance=0,airRequest=0,airDirection=0;
  let lastLoss=0,lower='IDLE',lastLower=0,lowerLoops=0,integrationAir=0,airTotal=0;
  let transferRelease=null,landedSinceRelease=false,belowFloor=false;
  const strict={ground:0,continuousAir:0,voluntaryAir:0,forcedAir:0,partLossAir:0,pressure:0,ropeBlocked:0,lowerRecoveries:0};
  const partLossReasons=['BOSS_PART_DESTROYED','BOSS_PART_LOST','BOSS_PART_REPLACED','BOSS_PHASE_INVALIDATED'];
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
    if(${f3a}&&w.target?.entity&&!w.target.entity.dead){
     const part=w.target.entity,dx=part.x-(p.x+(p.face>0?18:-3)),dy=part.y+part.h/2-p.y-13,d=Math.hypot(dx,dy)||1;
     input.fire=true;input.touchDx=dx/d;input.touchDy=dy/d;
     input.up=hold<16;input.down=false;input.jump=hold>90;
    }
   }else{
    if(hold||i-lastAdvance>240){index=(index+1)%route.length;hold=0;advances++;lastAdvance=i;airRequest=0}
    else if(i-lastAdvance>120)stalled++;
    let target=route[index];
    if(${f3a}&&target===west)target=b.parts[0].active?b.parts[0]:fixed.find(t=>t.id==='recovery-overhead');
    const dx=(target.bossPart?target.x:target.x+target.w/2)-p.x;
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
   if(${f3a}){
    const ic=lab.integration.counters;
    if(ic.partLosses>lastLoss){lastLoss=ic.partLosses;airRequest=0}
    if(w.state!=='ATTACHED'&&lab.integration.stage?.air&&p.x>=30&&p.x<=95&&w.wait===0&&!p.onGround){
     input.up=true;input.left=input.right=false;
    }
    // Deliberate lower route on the live gap. Keep the same player and timer.
    if(lower==='IDLE'&&i-lastLower>2400&&p.onGround&&p.x>430&&w.state!=='ATTACHED'){
     lower='DROP';lastLower=i;
    }
    if(lower==='DROP'){
     input.right=p.x<558;input.left=p.x>566;input.up=input.down=input.jump=false;
     if(p.y>150&&p.x>=548&&p.x<577)lower='CATCH';
    }
    if(lower==='CATCH'){
     input.left=input.right=false;input.up=p.y>100;input.down=input.jump=false;
     if(w.target?.id==='recovery-beam'&&p.y<101)lower='EXIT';
    }
    if(lower==='EXIT'){
     input.left=true;input.right=input.up=input.down=false;input.jump=w.state==='ATTACHED'||p.onGround&&p.y>116;
     if(p.onGround&&p.y<=116&&p.x<530){lower='IDLE';lowerLoops++}
    }
    if(lower!=='IDLE'&&i-lastLower>600)lower='IDLE';
    if(lower==='IDLE'&&p.onGround&&p.y>116&&p.x>525){
     input.jump=true;input.left=true;input.right=false;
    }
   }
   const lastAir=w.stats.airAttached;
   update(dt);
   if(lab.lastRelease&&lab.lastRelease!==lastRelease){
    transferRelease=lab.lastRelease.reason;landedSinceRelease=p.onGround;
    if(transferRelease==='CRUSH_RISK')strict.pressure++;
    if(transferRelease==='ROPE_OBSTRUCTED')strict.ropeBlocked++;
   }
   if(p.onGround)landedSinceRelease=true;
   if(p.y>149)belowFloor=true;
   if(belowFloor&&p.onGround&&p.y<=116){strict.lowerRecoveries++;belowFloor=false}
   if(p.weaponSlot!==lastSlot){switches++;lastSlot=p.weaponSlot}
   if(w.stats.attached>seen){
    seen=w.stats.attached;
    const t=w.target;
    if(t){
     const tag=kind(t);unique.add(t.id);
     if(tag!=='STATIC')dynamicTargets.add(t.id);
     if(previous&&previous!==t){
      const pair=kind(previous)+' → '+tag;
      const kindOfTransfer=w.stats.airAttached>lastAir?airTransfers:groundTransfers;
      transfers[pair]=(transfers[pair]??0)+1;
      kindOfTransfer[pair]=(kindOfTransfer[pair]??0)+1;
      if(landedSinceRelease)strict.ground++;
      else{
       strict.continuousAir++;
       if(transferRelease==='USER_RELEASE')strict.voluntaryAir++;
       else if(transferRelease){strict.forcedAir++;if(partLossReasons.includes(transferRelease))strict.partLossAir++}
      }
     }
     if(w.stats.airAttached>lastAir){
      airTotal++;
      if(previous?.bossPart&&t.bossPart&&previous!==t)air++;
      if(${f3a}&&previous&&previous!==t)integrationAir++;
      airChainMax=Math.max(airChainMax,++chain);
     }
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
  return {seconds:game.time,attachmentIds:[...unique],dynamicTargets:[...dynamicTargets],transfers,groundTransfers,airTransfers,air,airTotal,integrationAir,airChainMax,overlaps,outside,
   maxAnchorSpeed:maxSpeed,maxRelative,maxError,peak,switches,stalled,advances,reasons,stats:w.stats,counters:lab.counters,
   partsDestroyed:b.destroyed,integration:lab.integration?.counters,lowerLoops,lowerState:lower,
   recentEvents:lab.integration?.events,strict,wireProfile:w.profile,wireMode:w.mode,settings:w.settings,
   finalPlayer:[p.x,p.y,p.vx,p.vy],fault:!!frameFault};
 })()`);
 const row=r.json('metrics');
 row.normalSaveWrites=r.writes.length-writes;
 row.safetyPass=row.seconds>=599.99&&!row.fault&&!row.overlaps&&!row.outside&&!row.normalSaveWrites&&r.storage.get(SAVE_KEY)===save&&!row.stats.numericFaults;
 row.targetsMet=row.attachmentIds.filter(id=>id.startsWith('LAB BOSS:')).length>=3&&(row.transfers['BOSS_PART → BOSS_PART']??0)>=20&&row.air>=10;
 if(f3a){
  const c=row.integration;
  row.targetsMet=new Set(Object.keys(row.transfers).flatMap(k=>k.split(' → '))).size===3&&row.dynamicTargets.length>=3&&
   Object.values(row.transfers).reduce((n,v)=>n+v,0)>=30&&row.integrationAir>=10&&c.partLosses>=10&&c.obstructions>=10&&
   c.fallRecoveries>=5&&c.chains>=5;
 }
 if(chainOnly)row.targetsMet=Object.keys(row.transfers).length===9;
 cases.push({classId,swing,wallMs:Math.round(performance.now()-start),...row});
 console.log(classId,row.safetyPass,row.targetsMet,row.stats.attached,row.transfers,'air',row.air,'overlaps',row.overlaps);
}
writeFileSync(new URL(chainOnly?'tri-anchor-chain.json':airRoute&&!f3a?'long-duration-air-results.json':'long-duration-results.json',output),JSON.stringify({version:VERSION,environment:process.version,course:chainOnly?'32':f3a?'36':'31',updates:36000,seed:10417,cases},null,2)+'\n');
if(cases.some(r=>!r.safetyPass))process.exitCode=1;
