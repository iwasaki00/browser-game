import {MOVING_DEFAULTS,movingPose,partWorld} from './moving-anchor.js?v=1.3.0-RC1-A';
import {INTEGRATION_COURSES,extendIntegrationCourse} from './dynamic-integration.js';

export const BOSS_COURSES=Object.freeze({
 '23':'BOSS BASIC','24':'BOSS MOVEMENT','25':'BOSS PARTS','26':'BOSS ROTATION','27':'BOSS COMBAT',
 '28':'PART BREAK','29':'PHASE CHANGE','30':'BOSS DEFEAT','31':'BOSS COMBINED'
});
export const REAL_BOSS_ANCHORS=Object.freeze({
 M01:{type:'boss',rings:[[-20,32],[20,32]],core:null},
 M02:{type:'queen',rings:[[-30,43],[32,43]],core:[4,60]},
 M03:{type:'leviathan',rings:[[-42,41],[42,41]],core:[0,58]},
 M04:{type:'fortress',rings:[[-48,24],[48,24]],core:[0,32]},
 M05:{type:'reactor',rings:[[-48,24],[48,24]],core:[0,32]},
 M07:{type:'commandcore',rings:[[-48,24],[48,24]],core:[0,32]},
 M08:{type:'overmind',rings:[[-46,24],[46,24]],core:[0,32]}
});
export const BOSS_DEFAULTS=Object.freeze({enabled:true,speed:40,pattern:'COURSE',angular:90,rotation:'CONSTANT',phase:1,change:'KEEP',event:'MANUAL'});
// Public activation requires a separate acceptance decision. These candidates are only for isolated QA.
export const CAMPAIGN_BOSS_ANCHORS=Object.freeze({});
export const CAMPAIGN_BOSS_QA=Object.freeze(Object.fromEntries(
 Object.entries(REAL_BOSS_ANCHORS).map(([mission,entry])=>[mission,Object.freeze({
  area:4,bossId:'B-'+mission.slice(1),type:entry.type,parts:Object.freeze(['WEST','EAST']),
  forms:Object.freeze(mission==='M08'?[1,2,3]:[1]),
  phases:Object.freeze(['M03','M04','M05','M07','M08'].includes(mission)?[1,2,3]:[1]),
  // B-01's lower LAB pads leave less than one minimum rope length above the real arena floor.
  rings:mission==='M01'?Object.freeze([Object.freeze([-8,14]),Object.freeze([16,14])]):undefined,
  phaseKey:{M03:'coastPhase',M04:'skyPhase',M05:'mobilePhase',M07:'hpPhase',M08:'form'}[mission]
 })])
));

export function campaignBossCandidate(game,isolated){
 if(game.lab||!game.campaignWire||!game.bossStarted||game.clear||game.player.dead)return null;
 const candidate=(isolated?CAMPAIGN_BOSS_QA:CAMPAIGN_BOSS_ANCHORS)[game.missionId];
 return candidate?.area===game.area?candidate:null;
}

export function createCampaignBossTrial(lab,game,actor,candidate){
 const boss=createBossTrial(lab,actor,null,BOSS_DEFAULTS,game.missionId,null,candidate.rings);
 boss.candidate=candidate;
 boss.mission=game.missionId;
 boss.phase=actor[candidate.phaseKey]??1;
 for(const part of boss.parts)part.wire=candidate.parts.includes(part.partId);
 return boss;
}

export function bossCourse(id){
 const integration=Object.hasOwn(INTEGRATION_COURSES,id);
 const chain=['31','32','35','36','33','34'].includes(id);
 const floor={x:0,y:148,w:['31','34','36'].includes(id)?530:1100,h:72,wire:false,solid:true};
 const platforms=[floor];
 if(id==='25'||chain){
  platforms.push({id:'boss-lab-beam',x:235,y:52,w:74,h:8,wire:true,solid:true},
   {id:'boss-lab-deck',x:340,y:74,w:72,h:10,wire:true,moving:true,solid:true});
 }
 if(chain)platforms.push({id:'boss-lab-beam-east',x:457,y:51,w:56,h:8,wire:true,solid:true},
  {id:'boss-lab-deck-east',x:380,y:34,w:46,h:9,wire:true,moving:true,solid:true});
 if(id==='32'){
  platforms.find(t=>t.id==='boss-lab-beam-east').x=565;
  Object.assign(platforms.find(t=>t.id==='boss-lab-deck-east'),{x:475,y:68});
 }
 if(id==='31')platforms.push({x:600,y:148,w:500,h:72,wire:false,solid:true});
 const movers=platforms.filter(p=>p.moving).map(target=>({target,x:target.x,y:target.y,pattern:'HORIZONTAL',loss:'NEVER'}));
 if(integration)extendIntegrationCourse(id,platforms,movers);
 return {platforms,start:{x:64,y:116},ground:220,fallY:['34','36'].includes(id)?205:176,goal:Infinity,movers};
}

function partOf(actor,bossId,id,dx,dy,w,h,wire=true,entity=null){
 return {actor,bossId,partId:id,id:`${bossId}:${actor.uid}:${id}`,dx,dy,x:actor.x+dx,y:actor.y+dy,
  angle:0,w,h,wire,bossPart:true,moving:true,active:true,entity};
}

export function createBossTrial(lab,actor,course,options,mission,trialPart,rings){
 const real=REAL_BOSS_ANCHORS[mission],bossId=real?'B-0'+Number(mission.slice(1)):'LAB BOSS';
 const armor=real?(rings??real.rings).map(([x,y],i)=>partOf(actor,bossId,i?'EAST':'WEST',x,y,14,10)):
  [partOf(actor,bossId,'WEST',-56,8,course==='26'?48:44,12,true,trialPart),partOf(actor,bossId,'EAST',48,18,42,12)];
 if(course==='31'||Object.hasOwn(INTEGRATION_COURSES,course))armor.push(partOf(actor,bossId,'AFT',104,5,36,12));
 const core=real?.core??(!real?[14,23]:null);
 const parts=core?[...armor,partOf(actor,bossId,'CORE',...core,real?.type==='overmind'?40:26,20,false)]:armor;
 const boss=lab.boss={id:bossId,actor,real:!!real,course,options,parts,phase:actor.form??1,defeated:false,origin:[actor.x,actor.y],
  phaseChanges:0,destroyed:0,contactDamage:0,bulletHits:0,lastPhaseChange:null,automatic:false};
 for(const part of parts){lab.targets.set(part.id,part);lab.generations.set(part,1)}
 return boss;
}

export function changeBossTrial(lab,event,time){
 const b=lab.boss;
 if(!b||b.real||b.defeated)return;
 b.phase++;b.phaseChanges++;b.lastPhaseChange=event;
 const part=b.parts[0];
 if(event==='LOST'){part.active=false;part.invalidReason='BOSS_PHASE_INVALIDATED'}
 if(event==='REPLACE'){
  replaceTrialArmor(lab,part.entity,part.dx+8);
 }
 if(event==='SHIFT')part.dx+=90;
 if(event==='MORPH')part.turnStart=time;
}

export function replaceTrialArmor(lab,entity,dx=lab.boss.parts[0].dx){
 const old=lab.boss.parts[0],replacement={...old,entity,active:true,invalidReason:null,physics:null,dx};
 lab.boss.parts[0]=replacement;old.active=false;old.invalidReason='BOSS_PART_REPLACED';
 lab.targets.set(old.id,replacement);
 lab.generations.set(replacement,lab.generations.get(old)+1);
 lab.generations.delete(old);
}

export function refreshBossTrial(lab,g,dt,afterCombat=false){
 const b=lab?.boss;
 if(!b||b.defeated)return;
 const e=b.actor;
 if(e.dead||!g.enemies.includes(e)||b.candidate&&(g.missionId!==b.mission||g.area!==b.candidate.area||!g.bossStarted)){
  b.defeated=true;b.endPending=!b.real;
  for(const part of b.parts){
   lab.targets.delete(part.id);lab.generations.delete(part);lab.frames.delete(part);lab.lastVelocity?.delete(part);
  }
  if(lab.lastTarget?.bossPart)lab.lastTarget=null;
  b.actor=null;b.parts.length=0;
  return 'BOSS_DEFEATED';
 }
 if(b.real){
  const phase=b.candidate?e[b.candidate.phaseKey]??1:e.form;
  if(phase&&phase!==b.phase){b.phase=phase;b.phaseChanges++;for(const p of b.parts)lab.generations.set(p,lab.generations.get(p)+1)}
 }else if(!afterCombat){
  if(!b.automatic&&b.options.event==='TIMED'&&g.time>=3){
   b.automatic=true;
   if(['29','35'].includes(b.course))changeBossTrial(lab,b.options.change,g.time);
  }
  const pattern=b.options.pattern==='COURSE'?(b.course==='24'?'RAMP':['31','32','36'].includes(b.course)?'PERIODIC':null):b.options.pattern;
  if(pattern)Object.assign(e,movingPose({x:b.origin[0],y:b.origin[1],pattern},{...MOVING_DEFAULTS,speed:b.options.speed,travel:35},g.time));
 }
 for(const part of b.parts){
  if(part.entity?.dead&&!part.invalidReason){part.active=false;part.invalidReason='BOSS_PART_DESTROYED';b.destroyed++}
  if(!part.active)continue;
  if(afterCombat&&!b.real)continue;
  const offset=!b.real&&['25','31','32','36'].includes(b.course)&&part.partId==='EAST'?Math.sin(g.time*2)*14:0;
  part.x=e.x+part.dx;part.y=e.y+part.dy+offset;
  if(!b.real){
   let spin=b.course==='26'?g.time:part.turnStart==null?0:g.time-part.turnStart;
   if(b.options.rotation==='ALTERNATE'){
    const t=spin%6;spin=t<3?Math.min(t,2):Math.max(0,5-t);
   }
   const rotation=spin*b.options.angular;
   part.angle=(rotation%360)*Math.PI/180;
   if(part.entity)Object.assign(part.entity,{x:part.x,y:part.y-part.h/2});
  }
  if(b.real&&(e.transitionLeft>0||b.candidate&&!b.candidate.phases.includes(b.phase)))part.invalidReason='BOSS_PHASE_INVALIDATED';
  else if(b.real)part.invalidReason=null;
 }
 return null;
}

export function bossPartReason(lab,target){
 const b=lab.boss;
 if(!b||b.defeated||b.actor!==target.actor||target.actor.dead)return 'BOSS_DEFEATED';
 if(b.candidate&&(target.bossId!==b.candidate.bossId||!b.candidate.parts.includes(target.partId)))return 'TARGET_INVALID';
 if(target.invalidReason)return target.invalidReason;
 if(lab.targets.get(target.id)!==target)return 'BOSS_PART_REPLACED';
 if(!target.active)return 'BOSS_PART_LOST';
 if(!target.wire)return 'TARGET_INVALID';
 return null;
}

export function drawBossAnchorSurfaces(c,lab,debug){
 const b=lab?.boss;
 if(!b||b.defeated||(b.real&&!debug))return;
 c.save();
 for(const part of b.parts){
  if(!part.active||part.invalidReason)continue;
  c.save();c.translate(Math.round(part.x),Math.round(part.y));c.rotate(part.angle);
  if(!b.real){c.fillStyle=part.wire?'#244c5b':'#713b32';c.fillRect(-part.w/2,-part.h/2,part.w,part.h)}
  c.strokeStyle=part.wire?'#76dbca':'#f5a063';
  c.strokeRect(-part.w/2+.5,-part.h/2+.5,part.w-1,part.h-1);c.restore();
 }
 c.restore();
}

export function bossRenderEndpoint(w){
 const p=w.target,a=w.anchor;
 return a?.type==='BOSS_PART'&&p?.active&&!p.invalidReason?partWorld(p,a.localX,a.localY):null;
}
