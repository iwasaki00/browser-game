import {mkdirSync,writeFileSync} from 'node:fs';
import {runtime} from '../tests/helpers/runtime.mjs';
import {DEFAULT_SAVE,SAVE_KEY,VERSION} from '../js/data.js';
import {CAMPAIGN_BOSS_QA} from '../js/boss-anchor.js';
import {deploy} from './campaign-integration.mjs';
import {routeFor} from '../tests/helpers/campaign-routes.mjs';

const out=new URL(process.argv.includes('--rc2')?'../reports/final-acceptance-rc2/boss-combat/':process.argv.includes('--rc1-a')?'../reports/wire-action-rc1-a/boss-combat/':'../reports/wire-campaign-f3d/',import.meta.url);
mkdirSync(out,{recursive:true});
const continuousOnly=process.argv.includes('--continuous-only');
const seed=10417,classes=['RANGER','SCOUT','GUARDIAN'];
const save=(file,cases)=>writeFileSync(new URL(file,out),JSON.stringify({version:VERSION,seed,cases},null,2)+'\n');

function open(mission,form,partName,classId){
 const r=runtime(null,{search:'?debug=1&selftest=1',bossCampaignQaFrame:true,randomSeed:seed,recordDraw:false});
 r.run(`save=sanitizeSave(${JSON.stringify({...DEFAULT_SAVE,unlockedMissions:[mission]})})`);
 deploy(r,mission,classId);
 r.run(`announceArea(4);startBoss();var g=game,p=g.player,boss=g.enemies.find(isBoss),dt=1/60;
  if(g.finalDefense&&${form}>1)resetFinalBoss(g,boss,${form},3);
  configureCampaignBossWire(g);
  var w=activeWire(),b=w.movingLab.boss,part=b.parts.find(t=>t.partId==='${partName}');
  Object.assign(p,{x:part.x,y:116,onGround:true});
  var terrain=g.wireGeometry??g.platforms;
  function overlap(){return terrain.some(t=>t.active!==false&&t.solid!==false&&p.x+7>t.x+.05&&p.x-7<t.x+t.w-.05&&p.y+32>t.y+.05&&p.y<t.y+t.h-.05)}
  function step(){update(dt)}
  function cast(){
   step();input.up=true;
   for(let n=0;n<35&&w.state!=='ATTACHED'&&!p.dead;n++)step();
   input.up=false;
   return w.anchor?.type==='BOSS_PART';
  }
  function fire(){const dx=boss.x-(p.x+(p.face>0?18:-3)),dy=boss.y+boss.h/2-p.y-13,len=Math.hypot(dx,dy)||1;
   Object.assign(input,{fire:true,aimMode:'touch',touchDx:dx/len,touchDy:dy/len})}
  var hazards=()=>[g.sky,g.coast,g.mobile,g.mothership,g.finalDefense].flatMap(m=>m?.hazards??[]);
 `);
 return r;
}

const comparisons=[];
if(!continuousOnly)for(const [mission,def] of Object.entries(CAMPAIGN_BOSS_QA))for(const form of def.forms)
 for(const classId of classes)for(const operation of ['STATIC','REEL','PAYOUT','SWING','RELEASE']){
  const r=open(mission,form,'WEST',classId);
  const result=r.json(`(()=>{
   const start={x:p.x,y:p.y,vx:p.vx,vy:p.vy,hp:p.hp,invincible:false,seed:${seed}};
   let hitEvents=[],warnings=[],lastPlan=null,ready=null,overlaps=0,compoundFrames=0,bulletKinds=new Set(),
    hazardFrames=0,observed=0,activeAtHit=0;
   const attached=cast(),startX=p.x,startY=p.y;
   for(let n=0;n<720&&!p.dead;n++){
    const a=boss.attackPlan,projectiles=g.enemyShots,h=hazards();
    if(a&&a!==lastPlan){warnings.push({kind:a.kind??a.action??'area',time:g.time,zones:a.zones});lastPlan=a}
    for(const s of projectiles)bulletKinds.add(s.kind??'normal');
    compoundFrames+=Number(projectiles.length>0&&h.length>0||projectiles.length>1);
    hazardFrames+=Number(h.length>0);
    if(!ready&&(a||projectiles.length||boss.phase==='charge'))ready={n,x:p.x,y:p.y,vx:p.vx,vy:p.vy,
     time:g.time,kind:a?.kind??(a?.action??projectiles[0]?.kind??(projectiles.length?'shot':'charge'))};
    const elapsed=ready?n-ready.n:-1,inside=elapsed>=0&&elapsed<95;
    input.up=inside&&'${operation}'==='REEL';
    input.down=inside&&'${operation}'==='PAYOUT';
    input.right=inside&&['SWING','RELEASE'].includes('${operation}');
    input.jump=elapsed===0&&'${operation}'==='RELEASE';
    if(elapsed>=100)fire();
    const hp=p.hp,isAttached=w.state==='ATTACHED',bullets=b.bulletHits,contact=b.contactDamage;
    step();overlaps+=Number(overlap());observed++;
    if(p.hp<hp){
     if(isAttached)activeAtHit++;
     hitEvents.push({time:g.time,damage:hp-p.hp,vx:p.vx,vy:p.vy,attachedBefore:isAttached,
      attachedAfter:w.state==='ATTACHED',source:b.bulletHits>bullets?'projectile':b.contactDamage>contact?'boss-contact':'other native damage'});
    }
   }
   return {start,attached,firstAttack:ready,observed,hitEvents,activeAtHit,
    damage:start.hp-p.hp,contact:b.contactDamage,projectileHits:b.bulletHits,compoundFrames,hazardFrames,
    bulletKinds:[...bulletKinds],warnings,offset:[p.x-startX,p.y-startY],anchor:w.anchor?.type??null,
    death:p.dead,wireShots:w.stats.wireShots,overlaps,numeric:w.stats.numericFaults,fault:!!frameFault};
  })()`);
  let retry=null;
  if(result.death){
   r.flush();r.click('retry');
   retry=r.json(`(()=>{input.right=input.fire=true;for(let i=0;i<12;i++)update(dt);
    return {state,area:game.area+1,x:game.player.x,hp:game.player.hp,shots:game.shots.length,fault:!!frameFault}})()`);
  }
  comparisons.push({mission,form,classId,operation,...result,retry,normalWrites:r.writes.filter(x=>x.key===SAVE_KEY).length});
 }
if(!continuousOnly)save('boss-attack-evasion-results.json',comparisons);

// A supplemental controlled shot checks the native projectile path and knockback
// even where the naturally aimed attack misses these starting coordinates.
const damage=[];
if(!continuousOnly)for(const [mission,def] of Object.entries(CAMPAIGN_BOSS_QA))for(const form of def.forms)
 for(const classId of classes)for(const side of def.parts){
  const r=open(mission,form,side,classId);
  const row=r.json(`(()=>{
   const attached=cast(),hp=p.hp,contact=b.contactDamage,preInvuln=p.invuln;
   const first={x:p.x,y:p.y,anchor:w.target?.partId};
   // A moving 12-damage shot enters at the actor's current height. No HP or
   // invulnerability is changed; B01–03 may still have native contact immunity.
   g.enemyShots.push({x:p.x-9,y:p.y+16,vx:180,vy:0,w:6,h:6,life:1,damage:12,normal:false});
   step();
   const hit={damage:hp-p.hp,bulletHits:b.bulletHits,vx:p.vx,vy:p.vy,attached:w.state==='ATTACHED'};
   input.jump=true;step();input.jump=false;fire();step();input.fire=false;
   let contactedGround=p.onGround,reattached=null;
   const previous=w.stats.attached;
   const other=b.parts.find(t=>t!==part);
   for(let n=0;n<180&&!p.dead;n++){
    const target=n<35?other:part,span=target.x-p.x,vertical=p.y+12-target.y;
    const straight=Math.abs(span)<3,diagonal=vertical>15&&Math.abs(Math.abs(span)-vertical)<10;
    const shoot=straight||diagonal;
    Object.assign(input,{up:shoot,right:!straight&&span>0,left:!straight&&span<0});
    step();contactedGround||=p.onGround;
    if(w.stats.attached>previous&&w.anchor){
     reattached={target:w.target?.partId??w.anchor.targetId,type:w.anchor.type,groundSinceRelease:contactedGround,time:g.time};
     break;
    }
   }
   return {attached,first,hp,contact,preInvuln,hit,reattached,alive:!p.dead,numeric:w.stats.numericFaults,fault:!!frameFault};
  })()`);
  damage.push({mission,form,classId,side,...row,normalWrites:r.writes.length});
 }
if(!continuousOnly)save('boss-damage-matrix.json',damage);
const endingRun=open('M08',1,'WEST','RANGER');
const initialSave=endingRun.storage.get(SAVE_KEY);
endingRun.run(`p.invuln=3600;
 var finalPhases=[],phaseReleases=[],initialNodes=game.finalDefense.devices.length;
 for(let form=1;form<=3&&!p.dead&&!boss.dead;form++){
  if(boss.form!==form)break;
  resetInput();step();
  for(let n=0;n<660&&w.anchor?.type!=='BOSS_PART';n++){
   const target=b.parts[0],dx=target.x-p.x,aligned=Math.abs(dx)<3;
   input.up=aligned;input.left=!aligned&&dx<0;input.right=!aligned&&dx>0;
   step();
  }
  finalPhases.push({form:boss.form,anchor:w.anchor?.type,target:w.target?.partId,generation:w.anchor?.generation,time:g.time});
  resetInput();step();
  if(form===1){input.jump=true;step();input.jump=false}
  for(let n=0;n<26000&&boss.form===form&&!boss.dead&&!p.dead;n++){
   if(form===1){
    ${routeFor('M08')}
   }else fire();
   const hadAnchor=!!w.target;
   step();
   if(hadAnchor&&!w.target)phaseReleases.push({form,reason:w.movingLab.lastRelease?.reason,time:g.time});
  }
 }`);
endingRun.flush();endingRun.flush();
const scenes=[];
while(endingRun.run('state')==='ending'&&scenes.length<7){scenes.push(endingRun.run('endingPlayer.scene'));endingRun.click('ending-next')}
const finish=endingRun.json(`({finalPhases,phaseReleases,initialNodes,defeated:boss.dead,cleared:g.clear,state,anchor:!!activeWire(),
 firstEnding:save.firstEndingReached,reward:save.campaignRewardClaimed,
 diagnostics:g.finalDefense.events.map(e=>e.event),fault:!!frameFault})`);
let repeat=null;
if(finish.state==='result'){
 endingRun.click('mission-select');
 endingRun.click('ending-replay');const rewatch=endingRun.run('state')==='ending';endingRun.click('ending-skip');
 const sortie={};
 for(const id of ['M01','M08']){
  deploy(endingRun,id);
  sortie[id]=endingRun.json(`(()=>{input.right=input.fire=true;for(let n=0;n<12;n++)update(dt);
   return {x:game.player.x,shots:game.shots.length,clear:game.clear,fault:!!frameFault}})()`);
 }
 repeat={rewatch,sortie};
}
const continuous={...finish,scenes,repeat,assisted:true,normalSaveUntouched:endingRun.storage.get(SAVE_KEY)===initialSave};
save('b08-continuous-results.json',[continuous]);
const unsafe=[...comparisons,...damage].filter(r=>r.fault||r.numeric||r.normalWrites||r.overlaps||!r.attached||
 r.death&&(r.retry?.state!=='play'||r.retry.x<=64||!r.retry.shots||r.retry.fault));
console.log(JSON.stringify({comparisons:comparisons.length,withAttack:comparisons.filter(r=>r.firstAttack).length,
 naturalDamage:comparisons.filter(r=>r.damage>0).length,compound:comparisons.filter(r=>r.compoundFrames>0).length,
 deaths:comparisons.filter(r=>r.death).length,probe:damage.length,probeHits:damage.filter(r=>r.hit.bulletHits>0).length,
 airReattachment:damage.filter(r=>r.reattached&&!r.reattached.groundSinceRelease).length,unsafe,continuous},null,2));
if(unsafe.length||!continuous.defeated||continuous.fault||scenes.length!==6||continuous.finalPhases.length!==3||
 !continuous.finalPhases.every(r=>r.anchor==='BOSS_PART')||!repeat?.rewatch||
 Object.values(repeat.sortie).some(r=>r.x<=64||!r.shots||r.fault)||!continuous.normalSaveUntouched)process.exitCode=1;
