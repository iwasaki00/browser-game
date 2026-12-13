import {WORLD,PLAYER_CLASSES,clamp} from './data.js';
import {moveClassPlayer,movePlayerBody} from './player.js';
import {segmentEntry} from './weapons.js';
import {anchorPosition,clearPlatformOverlap,createMovingLab,MOVING_DEFAULTS,movePlatformBody,platformContact} from './moving-anchor.js?v=1.3.0-RC1-A';
import {bossPartReason,bossRenderEndpoint} from './boss-anchor.js?v=1.3.0-RC1-A';
export const WIRE=Object.freeze({max:180,min:24,shot:600,reel:100,payout:120,accel:240,speed:320,retain:1,boost:0,rearm:.08,settle:.025});
export const WIRE_MODES=Object.freeze({CLASSIC:{accel:360,drag:4,reverse:1.5,retain:.85,boost:60,air:1.5},PHYSICS:{accel:240,drag:.2,reverse:1,retain:1,boost:0,air:.35},HYBRID:{accel:300,drag:1,reverse:1.6,retain:1,boost:40,air:.8},'A-BASELINE':{accel:240,drag:0,reverse:1,retain:1,boost:0,air:1}});
export const WIRE_TECHNIQUE=Object.freeze({
 buffer:.10, aimAngle:0, ledge:0, edgeRange:23, climbReach:26,
 climbUp:115, climbAcross:95, climbTimeout:1.4, wallAssist:0,
 forwardBoost:0, boostCap:320, reelDelay:.4, reelMultiplier:1
});
const techniqueProfiles={
 CLASSIC:{aimAngle:6,ledge:1,wallAssist:35,forwardBoost:22},
 PHYSICS:{},
 HYBRID:{aimAngle:4,ledge:1,wallAssist:28,forwardBoost:14}
};
export const CLASS_WIRE_KEY='pixel-defense-front-lab-wire-v1';
export const CLASS_WIRE_CLASSES=Object.freeze(['RANGER','SCOUT','GUARDIAN']);
export const CLASS_WIRE_PROFILES=Object.freeze(['COMMON','CLASS SPECIFIC','CUSTOM']);
export const CAMPAIGN_WIRE_MISSIONS=Object.freeze(['M01','M02','M03','M04','M05','M06','M07','M08']);
export const CAMPAIGN_WIRE_CLASSES=Object.freeze({
 RANGER:'万能ワイヤー',SCOUT:'高速・長距離ワイヤー',GUARDIAN:'安定型ワイヤー'
});
const cityArenaAnchors=[
 {wireId:'city-arena-west',x:4205,y:66,w:90,h:8},
 {wireId:'city-arena-east',x:4480,y:54,w:112,h:8}
];
const campaignWireStructures={
 M03:[
  {wireId:'coast-loading-beam',x:620,y:54,w:112,h:10},
  {wireId:'coast-defense-beam',x:2736,y:64,w:96,h:10},
  {wireId:'coast-quay-gantry',x:4012,y:48,w:114,h:10},
  {wireId:'coast-arena-beam',x:5504,y:58,w:112,h:10}
 ],
 M04:[
  {wireId:'sky-rooftop-beam',x:570,y:56,w:94,h:10},
  {wireId:'sky-defense-beam',x:1548,y:48,w:104,h:10},
  {wireId:'sky-transfer-west',x:2848,y:47,w:92,h:10},
  {wireId:'sky-transfer-east',x:3014,y:41,w:126,h:12},
  {wireId:'sky-approach-beam',x:4240,y:62,w:104,h:10},
  {wireId:'sky-arena-beam',x:6230,y:55,w:116,h:10}
 ],
 M05:[
  {wireId:'mobile-chase-gantry',x:620,y:52,w:104,h:10},
  {wireId:'mobile-deck-gantry',x:1490,y:50,w:128,h:12},
  {wireId:'mobile-deck-crossbeam',x:1690,y:47,w:92,h:12},
  {wireId:'mobile-reactor-gantry',x:6890,y:56,w:126,h:12}
 ],
 M07:[
  {wireId:'mothership-support-west',x:560,y:69,w:40,h:34},
  {wireId:'mothership-support-east',x:647,y:40,w:52,h:54},
  {wireId:'mothership-core-beam',x:7820,y:64,w:104,h:10}
 ],
 M08:[{wireId:'final-arena-beam',x:8450,y:56,w:112,h:10}]
};
const campaignAnchorKinds={
 M03:['container','defense','wreck'],
 M04:['defense','shell'],
 M05:['boarding','deck','ceiling','machine'],
 M06:['bioceiling','biorib'],
 M07:['ceiling','container'],
 M08:['ceiling','container']
};

export function campaignWireAvailable(mission,classId){
 return CAMPAIGN_WIRE_MISSIONS.includes(mission)&&Object.hasOwn(CAMPAIGN_WIRE_CLASSES,classId);
}
export const CAMPAIGN_MOVING_PLATFORMS=Object.freeze({
 M04:Object.freeze({3:Object.freeze(['transport-1','transport-2'])})
});

export function configureCampaignMovingWire(game){
 const w=game.campaignWire;
 if(!w)return;
 const ids=CAMPAIGN_MOVING_PLATFORMS[game.missionId]?.[game.area+1];
 if(!ids||!game.campaignMovingPlatforms?.length)return;
 const targets=game.campaignMovingPlatforms.filter(tile=>ids.includes(tile.id));
 if(targets.length){
  w.movingLab=createMovingLab(targets,MOVING_DEFAULTS);
  w.movingLab.campaign=true;
 }
}
export function setupCampaignWire(game){
 if(!campaignWireAvailable(game.missionId,game.player.classId))return;
 if(game.missionId==='M01')game.platforms.push(...cityArenaAnchors.map(tile=>({...tile})));
 for(const tile of game.platforms){
  tile.h??=8;
  tile.wireId??=`${game.missionId}-${tile.x}-${tile.y}`;
  const allowed=campaignAnchorKinds[game.missionId];
  tile.wire=tile.wire!==false&&!tile.moving&&!tile.gate&&tile.kind!=='barrier'&&(!allowed||allowed.includes(tile.kind));
 }
 // Overhead beams are solid for the wire player. Keep them out of enemy
 // routes, attack traces, weapon placement and the original rescue surfaces.
 if(campaignWireStructures[game.missionId]){
  game.wireStructures=campaignWireStructures[game.missionId].map(tile=>({...tile,wire:true,solid:true}));
  game.wireGeometry=[...game.platforms,...game.wireStructures];
 }
 game.campaignWire=freshCampaignWire(game.player.classId);
 const ids=Object.values(CAMPAIGN_MOVING_PLATFORMS[game.missionId]??{}).flat();
 if(ids.length)game.campaignMovingPlatforms=game.platforms.filter(tile=>tile.moving&&tile.kind==='transport'&&ids.includes(tile.id));
 configureCampaignMovingWire(game);
}

export function campaignWireSweepsPlayer(w,p,input,dt){
 if(w.state!=='READY'&&(w.state!=='RELEASED'||!p.onGround))return true;
 if(w.state==='RELEASED'&&w.pending&&w.wait<=dt)return true;
 return !!input.up&&!w.upHeld&&w.wait<=dt&&w.confirm+dt>=w.settings.settle;
}
export function drawCampaignWireStructures(ctx,tiles,bounds){
 for(const t of tiles??[]){
  if(t.x+t.w<bounds.left||t.x>bounds.right)continue;
  ctx.fillStyle='#152734';ctx.fillRect(t.x,t.y,t.w,t.h);
  ctx.fillStyle='#719699';ctx.fillRect(t.x,t.y,t.w,2);
  ctx.fillStyle='#a1b5a7';ctx.fillRect(t.x,t.y+t.h-2,t.w,2);
  for(let x=t.x+4;x<t.x+t.w-4;x+=14){
   ctx.fillStyle='#456574';ctx.fillRect(x,t.y+2,3,t.h-4);
   ctx.fillStyle='#e2b455';ctx.fillRect(x,t.y+t.h-3,3,2);
  }
 }
}
export function freshCampaignWire(classId){
 const w=createClassWire('HYBRID',classId,'CLASS SPECIFIC');
 w.campaign=true;
 return w;
}
export const CLASS_WIRE_LIMITS=Object.freeze({
 min:[16,60],max:[60,400],shot:[100,1100],reel:[10,220],payout:[10,240],
 accel:[0,650],speed:[65,520],retain:[0,1],boost:[0,120],rearm:[0,.4],settle:[0,.08],
 drag:[0,10],reverse:[0,4],air:[0,3],buffer:[0,.12],aimAngle:[0,6],
 ledge:[0,1],edgeRange:[8,30],climbReach:[0,35],climbUp:[25,160],climbAcross:[25,130],
 climbTimeout:[.2,2],wallAssist:[0,60],forwardBoost:[0,40],boostCap:[40,520],
 reelDelay:[0,2],reelMultiplier:[1,1.3],stabilize:[0,6]
});
const classMultipliers={
 SCOUT:{max:4/3,min:5/6,shot:850/600,reel:1.6,payout:1.5,accel:1.5,speed:460/320,
  boostCap:460/320,rearm:.5,drag:.7,climbUp:1.3,climbAcross:1.3,air:1.3},
 GUARDIAN:{max:140/180,min:1.25,shot:5/6,reel:.65,payout:2/3,accel:.6,speed:220/320,
  boostCap:220/320,retain:.85,rearm:1.5,drag:1.8,climbUp:.8,climbAcross:.8,air:.7,climbTimeout:1.25}
};
export function sanitizeWireEdits(edits,allowed=CLASS_WIRE_LIMITS){
 const clean={};
 for(const [key,range] of Object.entries(CLASS_WIRE_LIMITS)){
  const value=edits?.[key];
  if(Object.hasOwn(allowed,key)&&Number.isFinite(value))clean[key]=clamp(value,...range);
 }
 return clean;
}
export function createClassWire(mode,classId,profile='CLASS SPECIFIC',edits={}){
 const w=modeWire(mode);
 if(w.mode==='A-BASELINE'){w.profile='A-BASELINE';return w}
 const s=w.settings;
 w.profile=CLASS_WIRE_PROFILES.includes(profile)?profile:'CLASS SPECIFIC';
 if(w.profile!=='COMMON'&&CLASS_WIRE_CLASSES.includes(classId)){
  for(const [key,multiplier] of Object.entries(classMultipliers[classId]??{}))s[key]*=multiplier;
  s.stabilize=classId==='GUARDIAN'?1.7:0;
 }
 if(w.profile==='CUSTOM')Object.assign(s,sanitizeWireEdits(edits));
 for(const [key,value] of Object.entries(sanitizeWireEdits(s)))s[key]=Math.round(value*10000)/10000;
 s.min=Math.min(s.min,s.max);
 return w;
}
export function createWire(settings={}){return {state:'READY',mode:'A-BASELINE',settings:{...WIRE,...WIRE_MODES['A-BASELINE'],...settings},upHeld:false,jumpHeld:false,wait:0,confirm:0,tension:false,debug:false,stats:{time:0,shots:0,attached:0,failed:0,releases:0,airAttached:0,maxSpeed:0,highest:116,airTime:0,maxAirTime:0,falls:0,hits:0,kills:0,retries:0,numericFaults:0,outcome:'RUNNING'}}}
export function modeWire(mode='HYBRID',settings={}){
 mode=Object.hasOwn(WIRE_MODES,mode)?mode:'HYBRID';
 const assists=mode==='A-BASELINE'?{}:{...WIRE_TECHNIQUE,...techniqueProfiles[mode]};
 const w=createWire({...WIRE_MODES[mode],...assists,...settings});
 w.mode=mode;
 w.climb=null;
 Object.assign(w.stats,{climbs:0,climbFailures:0,wallDistance:0,wallTime:0,maxChain:0,
  reShots:0,reHits:0,reattachTime:null,maxAirDistance:0,maxJumpDistance:0,
  releaseSpeed:0,recoveries:0,wireShots:0,assists:0,collisionAborts:0,
  flightTime:null,reel50:null,climbTime:null,maxSwingSpeed:0,quietTime:null,shotDrift:0});
 return w;
}
export function wireCourse(id='01'){
 if(id==='01')return {platforms:wireTerrain(),goal:2300};
 if(Number(id)>=6)return techniqueCourse(id);
 const platforms=[{x:0,y:148,w:200,h:80},{x:1800,y:128,w:600,h:100},...Array.from({length:13},(_,n)=>({x:n*152,y:10+(n%3)*2,w:144,h:8,solid:true,wire:true}))];
 if(id==='03')platforms.push({x:650,y:142,w:100,h:80},{x:1180,y:120,w:100,h:100});
 if(id==='04')platforms.push({x:0,y:190,w:2400,h:30,wire:false});
 if(id==='05')platforms.push({x:420,y:60,w:3,h:90,solid:true},{x:950,y:48,w:100,h:3,solid:true,wire:false});
 return {platforms,goal:1950};
}
function techniqueCourse(id){
 const tile=(x,y,w,h=8,wire=true)=>({x,y,w,h,solid:true,wire});
 const bridge=(x,count)=>Array.from({length:count},(_,i)=>tile(x+i*152,10+(i%3)*2,144));
 const layouts={
  '06':[tile(0,202,720,60,false),tile(155,147,70),tile(320,110,94,26),
   tile(480,144,28,12),tile(565,126,76),tile(560,89,90),tile(720,170,220,90)],
  '07':[tile(0,205,1100,55,false),tile(10,56,26,149),tile(270,52,44,153),
   tile(314,115,18,9),tile(470,76,36,129,false),tile(650,48,72,157),tile(800,156,175,12)],
  '08':[tile(0,148,200,100),...bridge(0,13),tile(1800,128,600,130)],
  '09':[tile(0,167,185,90),tile(175,18,95),tile(355,134,120,120),
   tile(480,12,110),tile(765,155,140,100),tile(930,14,135),tile(1130,121,220,135)],
  '10':[tile(0,148,200,110),tile(115,103,68),...bridge(0,13),
   tile(650,146,70),tile(1210,145,82),tile(1800,128,600,130),
   tile(2150,8,250),tile(2220,75,72,53),tile(2292,91,112,37)],
  '11':[tile(0,200,1000,60,false),tile(0,74,140),tile(210,37,160),tile(450,8,190),tile(760,100,240)],
  '12':[tile(0,148,200,110),...bridge(0,13),tile(550,163,100),tile(1170,152,100),tile(1800,128,600,130)],
  '13':[tile(0,190,800,70,false),tile(0,40,230),tile(360,62,190),tile(650,130,150)],
  '14':[tile(0,148,200,110),tile(170,65,110),...bridge(280,10),tile(480,157,100),
   tile(970,153,95),tile(1620,68,110,70),tile(1765,20,310),tile(1760,141,640,120),tile(2190,95,160)]
 };
 const goals={'06':845,'07':930,'08':1950,'09':1240,'10':2320,'11':900,'12':1950,'13':730,'14':2260};
 const platforms=layouts[id];
 return platforms?{platforms,goal:goals[id],start:{x:64,y:platforms[0].y-32},ground:260,fallY:220}:wireCourse('01');
}
export function wireTerrain(){return [{x:0,y:148,w:650,h:40},{x:900,y:148,w:1500,h:40},...[[0,24,420],[440,4,350],[820,30,400],[1280,12,250],[1570,38,240],[1880,14,500]].map(([x,y,w])=>({x,y,w,h:8,solid:true,wire:true})),{x:400,y:65,w:8,h:83,solid:true},{x:1180,y:70,w:8,h:78,solid:true},{x:1400,y:116,w:90,h:32,solid:true}]}
function origin(p){return {x:p.x,y:p.y+12}}
function hit(a,b,platforms,ignore=null){let best=null;for(const t of platforms){if(t===ignore||t.active===false||t.moving||t.wire===false)continue;const h=segmentEntry(a.x,a.y,b.x,b.y,t.x,t.y,t.x+t.w,t.y+t.h);if(h&&(!best||h.t<best.t))best={...h,target:t,x:a.x+(b.x-a.x)*h.t,y:a.y+(b.y-a.y)*h.t}}return best}
export function releaseWire(w,p,reason='USER_RELEASE'){
 const a=w.anchor,moving=a?.localX!=null;
 if(a)w.onFx?.('release',a.x,a.y,reason);
 const dynamicRelease=moving||w.movingLab&&!w.campaign;
 if(w.movingLab)w.movingLab.lastRelease={reason,id:a?.targetId??w.target?.id??null,before:[p.vx,p.vy],anchor:[a?.vx??0,a?.vy??0]};
 w.stats.releases++;w.state='RELEASED';w.target=null;w.wait=w.settings.rearm;w.tension=false;
 if(!dynamicRelease||reason==='USER_RELEASE'){p.vx*=w.settings.retain;p.vy=p.vy*w.settings.retain-w.settings.boost}
 if(dynamicRelease)w.anchor=null;
 if(w.movingLab)w.movingLab.lastRelease.after=[p.vx,p.vy];
}
export function clearWireInput(w){
 w.pending=null;
 w.confirm=0;
 w.upHeld=true;
 w.jumpHeld=true;
 w.previousUp=true;
}

// The first intersected surface decides whether a shot can attach.
function traceWire(a,b,platforms,ignore=null,lab=null,from=0,to=0){
 let best=null;
 const consider=target=>{
  if(target===ignore||target.active===false||target.invalidReason)return;
  const frame=lab?.frames.get(target),swept=frame&&to>from&&!frame.teleport;
  const contact=target.bossPart?(swept?platformContact(a,b,target,frame,from,to):
   platformContact(a,b,target,{x:target.x,y:target.y,angle:target.angle,dx:0,dy:0,turn:0},0,1)):
   swept?platformContact(a,b,target,frame,from,to):
   segmentEntry(a.x,a.y,b.x,b.y,target.x,target.y,target.x+target.w,target.y+target.h);
  if(contact&&(!best||contact.t<best.t)){
   best={...contact,target,x:a.x+(b.x-a.x)*contact.t,y:a.y+(b.y-a.y)*contact.t};
  }
 };
 for(const target of platforms)consider(target);
 if(lab?.boss?.options.enabled&&!lab.boss.defeated)for(const part of lab.boss.parts)consider(part);
 return best;
}
const dynamicTarget=(t,w)=>{
 const lab=w?.movingLab;
 return lab&&w.mode!=='A-BASELINE'&&t.moving&&(t.wire!==false||lab.campaign)&&
  (t.bossPart?lab.boss.options.enabled&&!bossPartReason(lab,t):lab.enabled)&&
  lab.targets.get(t.id)===t&&lab.frames.has(t)&&!lab.frames.get(t).teleport;
};
const anchorable=(contact,w)=>contact&&(contact.target.moving?dynamicTarget(contact.target,w):contact.target.wire!==false);

export function syncBossWire(w,p,reason=null){
 if(!w?.movingLab?.boss)return;
 if(!reason&&w.target?.bossPart){
  reason=bossPartReason(w.movingLab,w.target);
  if(!reason&&w.state==='ATTACHED'&&w.anchor.generation!==w.movingLab.generations.get(w.target))reason='BOSS_PHASE_INVALIDATED';
 }
 if(!reason)return;
 if(w.state==='ATTACHED')releaseWire(w,p,reason);
 else if(reason==='BOSS_DEFEATED'){w.state='READY';w.anchor=null;w.target=null}
 w.climb=null;w.pending=null;w.recoveryStart=null;clearWireInput(w);
}

function launchWire(p,w,side,platforms){
 const s=w.settings;
 w.stats.shots++;
 w.upHeld=true;
 w.confirm=0;
 w.state='FIRING';
 w.start=origin(p);
 w.anchor={...w.start};
 w.travel=0;
 w.shotTime=0;
 w.pending=null;
 const angle=Math.atan(side);
 let chosen=angle;
 if(s.aimAngle>0){
  const trace=a=>traceWire(w.start,{x:w.start.x+Math.sin(a)*s.max,y:w.start.y-Math.cos(a)*s.max},platforms,null,w.movingLab?.boss?w.movingLab:null);
  if(!trace(angle)){
   for(const fraction of [.5,-.5,1,-1]){
    const candidate=angle+fraction*s.aimAngle*Math.PI/180;
    if(anchorable(trace(candidate),w)){chosen=candidate;w.stats.assists++;break}
   }
  }
 }
 w.aimCorrection=(chosen-angle)*180/Math.PI;
 w.dx=chosen===angle?side/Math.hypot(side,1):Math.sin(chosen);
 w.dy=chosen===angle?-1/Math.hypot(side,1):-Math.cos(chosen);
 w.reShot=!p.onGround&&w.releasedAt!=null;
 if(w.reShot&&w.stats.reShots!=null)w.stats.reShots++;
 w.recoveryStart=!p.onGround&&p.vy>85?p.y:null;
 w.onFx?.('shot',w.start.x,w.start.y);
}

function ledgeCandidate(p,w,side,platforms){
 const t=w.target,s=w.settings;
 if(!s.ledge||t.y<33||t.w<38||w.length>s.min+s.climbReach)return null;
 const left=p.x<t.x+t.w/2;
 const inward=left?1:-1,edge=left?t.x:t.x+t.w;
 if(side===-inward||Math.abs(p.x-edge)>s.edgeRange||p.y<t.y-32||p.y>t.y+t.h+24)return null;
 const outside=edge-inward*8,top=t.y-32,inside=edge+inward*10;
 const points=[{x:outside,y:p.y},{x:outside,y:top},{x:inside,y:top}];
 let from=p;
 for(const point of points){
  if(point.x<8||point.x>(p.world??WORLD).width-25)return null;
  if(Math.hypot(point.x-w.anchor.x,point.y+12-w.anchor.y)>s.max)return null;
  const blocked=platforms.some(tile=>tile.active!==false&&
   Math.min(from.x,point.x)-7<tile.x+tile.w-1e-6&&Math.max(from.x,point.x)+7>tile.x+1e-6&&
   Math.min(from.y,point.y)<tile.y+(tile.h??8)-1e-6&&Math.max(from.y,point.y)+32>tile.y+1e-6);
  if(blocked)return {blocked:true,target:t};
  from=point;
 }
 if(w.anchor.type==='MOVING_PLATFORM')for(const point of points){point.x-=t.x;point.y-=t.y}
 return {points,index:0,time:0,target:t,inward,local:w.anchor.type==='MOVING_PLATFORM'};
}

function advanceClimb(p,w,platforms,step,carryX=0,carryY=0){
 const climb=w.climb,s=w.settings,local=climb.points[climb.index];
 const point=climb.local?{x:local.x+climb.target.x,y:local.y+climb.target.y}:local;
 climb.time+=step;
 const dx=point.x-p.x-carryX,dy=point.y-p.y-carryY;
 const vx=clamp(dx/step,-s.climbAcross,s.climbAcross)+carryX/step,vy=clamp(dy/step,-s.climbUp,s.climbUp)+carryY/step;
 const expectedX=p.x+vx*step,expectedY=p.y+vy*step;
 p.vx=vx;p.vy=vy;
 movePlayerBody(p,platforms,step,true);
 w.distance=Math.hypot(p.x-w.anchor.x,p.y+12-w.anchor.y);
 w.length=clamp(w.distance,s.min,s.max);
 w.error=Math.max(0,w.distance-w.length);
 w.tension=w.distance>=w.length-.5;
 if(Math.abs(p.x-expectedX)+Math.abs(p.y-expectedY)>.001||climb.time>s.climbTimeout){
  w.stats.climbFailures++;w.stats.collisionAborts++;w.climb=null;
  if(climb.local)releaseWire(w,p,'CRUSH_RISK');
  return;
 }
 if(Math.abs(p.x-point.x)+Math.abs(p.y-point.y)>.001)return;
 if(++climb.index<climb.points.length)return;
 w.stats.climbs++;
 w.onFx?.('climb',p.x,p.y+28);
 w.stats.climbTime=climb.time;
 w.stats.releases++;
 if(climb.local)w.movingLab.lastRelease={reason:'LEDGE_LANDED',id:climb.target.id,before:[p.vx,p.vy],after:[0,0]};
 w.climb=null;w.state='READY';w.target=null;w.anchor=null;w.tension=false;
 p.vx=p.vy=0;
}
export function moveWire(p,input,platforms,w,dt,applyDrift){
 const frames=w.movingLab?.frames;
 const target=w.target,length=w.length;
 try{return stepWire(p,input,platforms,w,dt,applyDrift)}
 finally{if(w.onFx){
  const delta=target&&target===w.target&&w.state==='ATTACHED'?w.length-length:0;
  const motion=delta<-.0001?'reel':delta>.0001?'extend':null;
  if(motion!==w.fxMotion){
   if(w.fxMotion)w.onFx('stopMotion',p.x,p.y,w.fxMotion);
   if(motion)w.onFx(motion,p.x,p.y+12);
   w.fxMotion=motion;
  }
 }
 if(frames)for(const [tile,f] of frames){
  tile.x=f.endX;tile.y=f.endY;
  if(tile.bossPart){tile.angle=f.endAngle;Object.assign(tile.physics??={}, {x:f.endX,y:f.endY,angle:f.endAngle})}
 }}
}
function stepWire(p,input,platforms,w,dt,applyDrift){
 if(!Number.isFinite(dt)||dt<=0)return;dt=Math.min(dt,.1);
 const lab=w.movingLab;
 if(p.dead){if(w.anchor?.localX!=null)releaseWire(w,p,'PLAYER_DEAD');w.state='READY';w.target=null;w.climb=null;clearWireInput(w);return}
 const s=w.settings,up=!!input.up,jump=!!input.jump,side=Number(!!input.right)-Number(!!input.left);
 const baseline=w.mode==='A-BASELINE',freshUp=up&&!w.previousUp;
 w.previousUp=up;
 w.stats.time+=dt;
 if(w.pending&&(w.pending.remaining-=dt)<=1e-9)w.pending=null;
 w.direction=[side,up?-1:input.down?1:0];w.wait=Math.max(0,w.wait-dt);
 if(!up)w.upHeld=false;
 if(w.state==='ATTACHED'){
  const manual=jump&&!w.jumpHeld;
  const boss=w.target?.bossPart,moving=w.anchor?.localX!=null;
  const missing=boss?bossPartReason(lab,w.target):!platforms.includes(w.target)||w.target.active===false;
  const invalid=moving&&(!dynamicTarget(w.target,w)||w.anchor.generation!==lab.generations.get(w.target));
  if(manual||missing||invalid){
   if(w.climb){w.stats.climbFailures++;w.climb=null}
   const originalSpeed=Math.hypot(p.vx,p.vy);
   const reason=missing?(boss?missing:'TARGET_LOST'):invalid?(lab.frames.get(w.target)?.teleport?'TARGET_TELEPORT':boss?'BOSS_PHASE_INVALIDATED':'TARGET_INVALID'):'USER_RELEASE';
   releaseWire(w,p,reason);
   if(!baseline){
    w.releasedAt=w.stats.time;
    if(manual&&reason==='USER_RELEASE'){
     if(up&&!freshUp)w.upHeld=true;
     const boost=(s.forwardBoost??0)*clamp((originalSpeed-100)/140,0,1);
     if(boost&&p.vx){p.vx+=Math.sign(p.vx)*boost;w.stats.assists++}
     const cap=Math.min(s.speed,s.boostCap),speed=Math.hypot(p.vx,p.vy);
     if(speed>cap&&speed>0){p.vx*=cap/speed;p.vy*=cap/speed}
     w.stats.releaseSpeed=Math.hypot(p.vx,p.vy);
     w.jumpOrigin=p.x;
     if(lab)lab.lastRelease.after=[p.vx,p.vy];
    }
   }
  }
 }
 if(freshUp&&s.buffer>0&&(w.state==='RETRACTING'||w.state==='RELEASED'&&w.wait>0)){
  const returnTime=w.state==='RETRACTING'?s.max/s.shot:0;
  w.pending={side,remaining:s.buffer+returnTime};
 }
 if(w.pending&&w.wait===0&&(w.state==='RELEASED'||w.state==='READY')){
  if(up&&side===w.pending.side)w.pending=null; // Held requests already use normal confirmation.
  else launchWire(p,w,w.pending.side,platforms);
 }
 if(up&&!w.upHeld&&w.wait===0&&['READY','RELEASED'].includes(w.state)){
  w.confirm+=dt;if(w.confirm>=s.settle)launchWire(p,w,side,platforms);
 }else if(!up)w.confirm=0;
 w.jumpHeld=jump;
 if(w.campaign&&(!lab||!lab.sweepPlayer)&&(w.state==='READY'||w.state==='RELEASED'&&p.onGround)){
  w.state='READY';w.chain=0;w.releasedAt=null;w.jumpOrigin=null;
  moveClassPlayer(p,input,platforms,dt);
  applyDrift?.(dt);
  return;
 }
 if(w.campaign){
  p.dashTime=0;
  p.dashCd=Math.max(0,p.dashCd-dt);
  p.dashHeld=!!input.special;
  p.hitPose=Math.max(0,p.hitPose-dt);
 }
 if(w.anchor?.localX!=null){w.anchor.previousX=w.anchor.x;w.anchor.previousY=w.anchor.y}
 for(let elapsed=0;elapsed<dt-1e-9;){const step=Math.min(1/240,dt-elapsed),from=elapsed/dt;elapsed+=step;
  const to=Math.min(1,elapsed/dt);
  if(lab){
   for(const [tile,f] of lab.frames){
    if(f.teleport||tile.active===false||!tile.bossPart&&!platforms.includes(tile))continue;
    tile.x=f.x+f.dx*to;tile.y=f.y+f.dy*to;
    if(tile.bossPart)tile.angle=f.angle+f.turn*to;
   }
   for(const [tile,f] of lab.frames){
    if(tile.bossPart||f.teleport||tile.active===false||!platforms.includes(tile))continue;
    const share=to-from;
     if((!lab.campaign||lab.sweepPlayer)&&!movePlatformBody(p,tile,platforms,f.dx*share,f.dy*share,step)){
     if(lab.campaign)clearPlatformOverlap(p,tile,platforms,step);
     if(!lab.crushPending)lab.counters.crushes++;
     lab.crushPending=true;
     if(w.state==='ATTACHED'){w.climb=null;releaseWire(w,p,'CRUSH_RISK')}
     break;
    }
   }
  }
  if(w.state==='FIRING'){
   const distance=Math.min(s.shot*step,s.max-w.travel),next={x:w.anchor.x+w.dx*distance,y:w.anchor.y+w.dy*distance};
   const fraction=distance/(s.shot*step);
   const contact=baseline&&!lab?hit(w.anchor,next,platforms):traceWire(w.anchor,next,platforms,null,lab,from,from+(to-from)*fraction);
   w.travel+=distance;
   w.shotTime+=contact?step*contact.t:step;
   if(anchorable(contact,w)){
    w.stats.attached++;if(!p.onGround)w.stats.airAttached++;
    if(!baseline){
     w.stats.flightTime=w.shotTime;
     w.reelOrigin=null;w.reelElapsed=0;w.quietElapsed=null;w.fireOrigin=null;
     if(!p.onGround){w.chain=(w.chain??0)+1;w.stats.maxChain=Math.max(w.stats.maxChain,w.chain)}
     if(w.reShot){w.stats.reHits++;w.stats.reattachTime=w.stats.time-w.releasedAt}
     w.reelHold=0;w.blockedClimb=null;
     w.wallSide=contact.nx!==0&&contact.target.h>=36?contact.nx:0;
    }
    w.anchor={x:contact.x,y:contact.y};w.target=contact.target;w.length=clamp(Math.hypot(p.x-contact.x,p.y+12-contact.y),s.min,s.max);w.state='ATTACHED';w.spark=.12;
    if(lab){
     if(lab.lastTarget&&lab.lastTarget!==w.target)lab.counters.transfers++;
     lab.lastTarget=w.target;
     w.anchor.type=w.target.bossPart?'BOSS_PART':w.target.moving?'MOVING_PLATFORM':'STATIC';
     w.anchor.targetId=w.target.id??w.target.wireId??null;
     if(w.target.moving){
      const frame=lab.frames.get(w.target);
      if(!frame){releaseWire(w,p,'TARGET_INVALID');continue}
      Object.assign(w.anchor,{generation:lab.generations.get(w.target),localX:contact.localX??contact.x-(contact.targetX??w.target.x),localY:contact.localY??contact.y-(contact.targetY??w.target.y),
       previousX:contact.x,previousY:contact.y,vx:frame.vx,vy:frame.vy});
     }
    }
    if(w.state==='ATTACHED')w.onFx?.(w.reShot?'reattach':'attach',w.anchor.x,w.anchor.y,w.anchor.type??'STATIC');
   }else{
    w.anchor=contact?{x:contact.x,y:contact.y}:next;
    if(contact||w.travel>=s.max){w.stats.failed++;w.state='RETRACTING';w.recoveryStart=null;
     w.onFx?.('miss',w.anchor.x,w.anchor.y,contact?'OCCLUDED':'OUT_OF_RANGE')}
   }
  }
  if(w.state==='RETRACTING'){const o=origin(p),d=Math.hypot(o.x-w.anchor.x,o.y-w.anchor.y);if(d<s.shot*step){w.state='READY';w.anchor=null}else{w.anchor.x+=(o.x-w.anchor.x)/d*s.shot*step;w.anchor.y+=(o.y-w.anchor.y)/d*s.shot*step}}
  const attached=w.state==='ATTACHED';
  const moving=attached&&w.anchor?.localX!=null;
  const oldLength=w.length;
  if(attached){
   if(moving)anchorPosition(w.anchor,lab.frames.get(w.target),to);
   if(!up)w.blockedClimb=null;
   if(w.climb&&(!up||side===-w.climb.inward||p.hitPose>0)){w.stats.climbFailures++;w.climb=null}
   if(up&&!w.climb&&s.ledge&&!w.target.bossPart&&!(p.hitPose>0)){
    const candidate=ledgeCandidate(p,w,side,platforms);
    if(candidate?.blocked){if(w.blockedClimb!==w.target){w.stats.climbFailures++;w.blockedClimb=w.target}}
    else if(candidate){w.climb=candidate;w.stats.assists++}
   }
   if(w.climb){
    const frame=moving?lab.frames.get(w.target):null,share=to-from,existing=w.climb.time>0;
    if(moving&&traceWire(origin(p),w.anchor,platforms,w.target)){
     w.stats.climbFailures++;w.stats.collisionAborts++;w.climb=null;releaseWire(w,p,'ROPE_OBSTRUCTED');
     continue;
    }
    applyDrift?.(step);advanceClimb(p,w,platforms,step,existing?(frame?.dx??0)*share:0,existing?(frame?.dy??0)*share:0);
    continue;
   }
   w.reelHold=up?(w.reelHold??0)+step:0;
   const multiplier=1+((s.reelMultiplier??1)-1)*clamp((w.reelHold-(s.reelDelay??.4))/.25,0,1);
   if(up&&!input.down&&!baseline){w.reelOrigin??=w.length;w.reelElapsed+=step}
   else{w.reelOrigin=null;w.reelElapsed=0}
   w.length=clamp(w.length+(input.down?s.payout:0)*step-(up?s.reel*multiplier:0)*step,s.min,s.max);
   if(w.reelOrigin!=null&&w.reelOrigin-w.length>=50-1e-6)w.stats.reel50??=w.reelElapsed;
   const reverse=side*p.vx<0?s.reverse:1;
   p.vx=clamp(p.vx+side*s.accel*reverse*step,-s.speed,s.speed);
   if(!side){const damping=Math.exp(-s.drag*step);p.vx*=damping;p.vy*=damping}
   if(!side&&s.stabilize&&(p.hitPose??0)<=0){
    const dx=p.x-w.anchor.x,dy=p.y+12-w.anchor.y,d=Math.hypot(dx,dy)||1;
    const taut=moving&&d>=w.length-1e-7;
    const tangent=((p.vx-(taut?w.anchor.vx:0))*dy-(p.vy-(taut?w.anchor.vy:0))*dx)/d;
    const reduction=tangent*(1-Math.exp(-s.stabilize*step));
    p.vx-=reduction*dy/d;p.vy+=reduction*dx/d;
   }
   w.assist=reverse>1;
   const edge=w.wallSide<0?w.target.x-7:w.target.x+w.target.w+7;
   w.wallClimbing=!!w.wallSide&&up&&Math.abs(p.x-edge)<10&&p.y+12>w.anchor.y;
   if(w.wallClimbing&&s.wallAssist&&side*w.wallSide<=0){
    if(!w.wallAssisted)w.stats.assists++;
    w.wallAssisted=true;
    p.vy=Math.min(p.vy,-s.wallAssist);
   }else w.wallAssisted=false;
  }else w.wallClimbing=false;
  if(!attached){
   const keepMomentum=!baseline&&w.reShot&&['FIRING','RETRACTING'].includes(w.state);
   if((w.state!=='RELEASED'&&!keepMomentum)||p.onGround){p.vx=side*PLAYER_CLASSES[p.classId].speed;if(jump&&p.onGround)p.vy=-PLAYER_CLASSES[p.classId].jump}
   else p.vx=clamp(p.vx+side*s.accel*s.air*step,-s.speed,s.speed);
  }
  const previousY=p.y;
  if(side)p.face=side;p.vy=Math.min(s.speed,p.vy+WORLD.gravity*step);if(w.mode!=='A-BASELINE'){const v=Math.hypot(p.vx,p.vy);if(v>s.speed){p.vx*=s.speed/v;p.vy*=s.speed/v}}movePlayerBody(p,platforms,step,true);
  applyDrift?.(step);
  if(attached){const o=origin(p),dx=o.x-w.anchor.x,dy=o.y-w.anchor.y,d=Math.hypot(dx,dy)||1;w.distance=d;w.tension=d>=w.length-.5;
   if(d>w.length){
    const nx=dx/d,ny=dy/d,excess=d-w.length,oldVx=p.vx,oldVy=p.vy;
    p.vx=-nx*excess/step;p.vy=-ny*excess/step;movePlayerBody(p,platforms,step,true);p.vx=oldVx;p.vy=oldVy;
    const ax=moving?w.anchor.vx:0,ay=moving?w.anchor.vy:0;
    const limit=moving?(w.length-oldLength)/step:0;
    const outward=(p.vx-ax)*nx+(p.vy-ay)*ny-limit;
    if(outward>0){p.vx-=outward*nx;p.vy-=outward*ny}
    if(moving){
     const speed=Math.hypot(p.vx,p.vy);
     if(speed>s.speed){p.vx*=s.speed/speed;p.vy*=s.speed/speed}
     if(w.debug)lab.lastConstraint={before:[oldVx,oldVy],after:[p.vx,p.vy],anchor:[ax,ay],limit};
    }
   }
   const o2=origin(p),near={x:w.anchor.x+(o2.x-w.anchor.x)*.002,y:w.anchor.y+(o2.y-w.anchor.y)*.002};
   const ax=moving?w.anchor.vx:0,ay=moving?w.anchor.vy:0;
   const finalDistance=Math.hypot(o2.x-w.anchor.x,o2.y-w.anchor.y);
   if(moving){w.distance=finalDistance;w.tension=finalDistance>=w.length-.5}
   w.error=Math.max(0,finalDistance-w.length);w.radial=((p.vx-ax)*dx+(p.vy-ay)*dy)/d;w.tangent=((p.vx-ax)*dy-(p.vy-ay)*dx)/d;
   const obstruction=lab?traceWire(o2,near,platforms,null,lab):w.campaign?traceWire(o2,near,platforms,w.target):hit(o2,near,platforms,w.target);
   if(obstruction||!baseline&&w.error>(moving ? .05 : 8)){
    if(!baseline)w.stats.collisionAborts++;
    releaseWire(w,p,obstruction?'ROPE_OBSTRUCTED':'CRUSH_RISK');w.recoveryStart=null;
   }
   if(!baseline&&w.state==='ATTACHED'){
    w.stats.maxSwingSpeed=Math.max(w.stats.maxSwingSpeed,Math.abs(w.tangent));
    if(side)w.quietElapsed=0;
    else if(w.quietElapsed!=null){
     w.quietElapsed+=step;
     if(Math.abs(w.tangent)<8){w.stats.quietTime=w.quietElapsed;w.quietElapsed=null}
    }
    if(!input.fire)w.fireOrigin=null;
    if(w.fireOrigin)w.stats.shotDrift=Math.max(w.stats.shotDrift,Math.hypot(p.x-w.fireOrigin.x,p.y-w.fireOrigin.y));
    if(w.wallClimbing){w.stats.wallTime+=step;w.stats.wallDistance+=Math.max(0,previousY-p.y)}
    if(w.recoveryStart!=null&&p.y<w.recoveryStart-16){w.stats.recoveries++;w.recoveryStart=null}
   }
  }
  if(!baseline){
   if(w.jumpOrigin!=null)w.stats.maxJumpDistance=Math.max(w.stats.maxJumpDistance,Math.abs(p.x-w.jumpOrigin));
   if(p.onGround){w.chain=0;w.airOrigin=null;w.jumpOrigin=null;w.releasedAt=null;w.recoveryStart=null}
   else{w.airOrigin??=p.x;w.stats.maxAirDistance=Math.max(w.stats.maxAirDistance,Math.abs(p.x-w.airOrigin))}
  }
  if(w.spark)w.spark=Math.max(0,w.spark-step);
 }
 if(!Number.isFinite(p.x+p.y+p.vx+p.vy)){w.stats.numericFaults++;p.x=64;p.y=116;p.vx=p.vy=0;w.state='READY';w.target=null}
 w.collision=p.onGround?'GROUND':platforms.some(t=>t.active!==false&&p.x+7>=t.x&&p.x-7<=t.x+t.w&&p.y+32>=t.y&&p.y<=t.y+t.h)?'CONTACT':'AIR';w.stats.maxSpeed=Math.max(w.stats.maxSpeed,Math.hypot(p.vx,p.vy));w.stats.highest=Math.min(w.stats.highest,p.y);w.stats.airTime=p.onGround?0:w.stats.airTime+dt;w.stats.maxAirTime=Math.max(w.stats.maxAirTime,w.stats.airTime);
}
export function drawWire(c,p,w,level=1){
 if(w.course==='04'){c.save();c.fillStyle='#9e4138';c.fillRect(0,190,2400,3);for(let x=0;x<2400;x+=24)c.fillRect(x,187,10,3);c.restore()}
 if(!w.anchor||!['FIRING','ATTACHED','RETRACTING'].includes(w.state)||w.climb?.local&&w.climb.index===2)return;
 const o=origin(p),endpoint=bossRenderEndpoint(w)??w.anchor,dx=endpoint.x-o.x,dy=endpoint.y-o.y;
 const span=Math.hypot(dx,dy)||1,x=Math.round(endpoint.x),y=Math.round(endpoint.y);
 c.save();c.strokeStyle=w.tension?'#ffe5a0':'#78cbd4';c.lineWidth=1;
 c.beginPath();c.moveTo(Math.round(o.x),Math.round(o.y));c.lineTo(x,y);c.stroke();
 if(w.state==='FIRING'&&level>1){
  c.globalAlpha=.5;c.strokeStyle='#d0ece8';const tail=Math.min(span,(level-1)*9);
  c.beginPath();c.moveTo(x,y);c.lineTo(Math.round(endpoint.x-dx/span*tail),Math.round(endpoint.y-dy/span*tail));c.stroke();c.globalAlpha=1;
 }
 if(w.state==='ATTACHED'&&w.fxMotion){
  const time=w.stats.time*(w.fxMotion==='reel'?-60:48),shift=((time%16)+16)%16;
  c.fillStyle=w.fxMotion==='reel'?'#ffdf9d':'#a9efe8';
  for(let s=shift+8;s<span-5;s+=16)c.fillRect(Math.round(o.x+dx*s/span),Math.round(o.y+dy*s/span),2,1);
 }
 const size=w.spark&&level>1?level+2:3;
 c.fillStyle=w.spark?'#fff6cc':'#d4e5dd';c.fillRect(x-Math.floor(size/2),y-Math.floor(size/2),size,size);
 c.restore();
}
export function drawWireSupportMarks(c,p,w,platforms){
 if(w.debug)return;
 const radius=w.settings.max+22;
 c.save();c.fillStyle='#8ab8b5';
 for(const t of platforms){
  if(t.w<8||t.active===false||(t.moving?!dynamicTarget(t,w):t.wire===false))continue;
  if(p.x<t.x-radius||p.x>t.x+t.w+radius||Math.abs(p.y+12-t.y)>radius)continue;
  const x=Math.round(clamp(p.x,t.x+3,t.x+t.w-5)),y=Math.round(t.y+t.h-2);
  c.fillRect(x,y,5,1);c.fillRect(x+1,y-1,3,1);
 }
 for(const part of w.movingLab?.boss?.parts??[]){
  if(!dynamicTarget(part,w)||Math.hypot(p.x-part.x,p.y+12-part.y)>radius)continue;
  const x=Math.round(part.x),y=Math.round(part.y);
  c.fillRect(x-3,y-1,2,3);c.fillRect(x+2,y-1,2,3);
 }
 if(w.state==='READY'&&w.mode!=='A-BASELINE'&&!w.upHeld){
  const a=origin(p),side=w.direction?.[0]??0,span=Math.hypot(side,1);
  const hit=traceWire(a,{x:a.x+side/span*w.settings.max,y:a.y-w.settings.max/span},platforms,null,w.movingLab);
  if(anchorable(hit,w)){
   const x=Math.round(hit.x),y=Math.round(hit.y);
   c.fillStyle='#07151d';c.fillRect(x-4,y-2,9,5);
   c.fillStyle='#c8f4e9';c.fillRect(x-3,y,7,1);c.fillRect(x,y-1,1,3);
  }
 }
 c.restore();
}
export function drawWireTargets(c,p,w,platforms){
 if(!w.debug)return;
 c.save();
 for(const t of platforms){
  if(t.active===false||t.moving&&!dynamicTarget(t,w)||t.wire===false||Math.abs(t.x+t.w/2-p.x)>420+t.w/2)continue;
  c.strokeStyle=t===w.climb?.target?'#f9ce78':t===w.blockedClimb?'#eb7862':'#528c92';
  c.strokeRect(t.x+.5,t.y+.5,t.w-1,t.h-1);
 }
 if(w.climb){
  const point=w.climb.points[w.climb.index];
  c.fillStyle='#f9ce78';c.fillRect(Math.round(point.x+(w.climb.local?w.climb.target.x:0))-2,Math.round(point.y+31+(w.climb.local?w.climb.target.y:0)),5,3);
 }
 c.restore();
}
export function padDirection(x,y,last=null){const r=Math.hypot(x,y);if(r<.24)return {x:0,y:0,sector:null};const angle=Math.atan2(y,x),sector=Math.round(angle/(Math.PI/4));if(last!==null&&Math.abs(Math.atan2(Math.sin(angle-last*Math.PI/4),Math.cos(angle-last*Math.PI/4)))<Math.PI/8+.10)return {x:Math.round(Math.cos(last*Math.PI/4)),y:Math.round(Math.sin(last*Math.PI/4)),sector:last};return {x:Math.round(Math.cos(sector*Math.PI/4)),y:Math.round(Math.sin(sector*Math.PI/4)),sector}}
