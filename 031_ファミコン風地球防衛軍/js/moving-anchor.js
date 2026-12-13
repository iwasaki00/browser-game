import {movePlayerBody} from './player.js';
import {segmentEntry} from './weapons.js';

export const MOVING_COURSES=Object.freeze({
 '15':'HORIZONTAL','16':'VERTICAL','17':'ACCELERATION','18':'TRANSFER',
 '19':'CRUSH SAFETY','20':'RELEASE VELOCITY','21':'ANCHOR LOST','22':'MOVING COMBINED'
});
export const MOVING_DEFAULTS=Object.freeze({pattern:'COURSE',speed:80,travel:48,ramp:1,pause:.6,turn:'RETURN',loss:'COURSE',enabled:true});

export function movingCourse(id,settings={}){
 const options={...MOVING_DEFAULTS,...settings},patterns={
  '15':['HORIZONTAL'],'16':['VERTICAL'],'17':['RAMP'],'18':['HORIZONTAL','VERTICAL'],
  '19':['HORIZONTAL','VERTICAL'],'20':['LINEAR'],'21':['HORIZONTAL'],'22':['HORIZONTAL','VERTICAL','RAMP']
 };
 if(!Object.hasOwn(patterns,id))return null;
 const floor={x:0,y:148,w:id==='22'?405:1100,h:72,solid:true,wire:false};
 const platforms=[floor], movers=[];
 const layouts={
  '15':[[40,44]],'16':[[40,90]],'17':[[40,45]],'18':[[138,40],[280,78]],
  '19':[[85,76],[228,71]],'20':[[40,46]],'21':[[40,46]],'22':[[42,48],[169,57],[292,46]]
 };
 for(const [i,[x,y]] of layouts[id].entries()){
  const pattern=options.pattern==='COURSE'?patterns[id][i]:options.pattern;
  const loss=options.loss==='COURSE'?(id==='21'&&i===0?'REMOVE':'NEVER'):options.loss;
  const target={id:`f1-${id}-${i+1}`,x,y,w:id==='19'&&i===1?48:66,h:10,solid:true,moving:true,wire:true,kind:'transport',active:true};
  platforms.push(target);
  movers.push({target,x,y,pattern,loss,generation:0});
 }
 if(id==='18')platforms.push({x:34,y:48,w:52,h:8,solid:true,wire:true},{x:390,y:52,w:72,h:8,solid:true,wire:true});
 if(id==='19')platforms.push({x:158,y:46,w:12,h:102,solid:true,wire:false},{x:211,y:31,w:86,h:11,solid:true,wire:false},{x:294,y:109,w:48,h:12,solid:true,wire:false});
 if(id==='22')platforms.push({x:353,y:47,w:57,h:8,solid:true,wire:true},{x:480,y:148,w:620,h:72,solid:true,wire:false});
 return {platforms,start:{x:id==='19'?104:64,y:116},ground:220,fallY:176,goal:id==='22'?560:id==='18'?460:240,movers,options};
}

// Pure position schedule. The continuous ramp has zero speed at its endpoints.
export function movingPose(m,options,time){
 const {speed,travel,ramp,pause,turn}=options;
 if(speed===0)return {x:m.x,y:m.y};
 const base=travel/speed, rampTime=base*Math.max(.5,ramp)*Math.PI/2;
 const length=m.pattern==='RAMP'?rampTime:base;
 const phase=turn==='STOP'||m.pattern==='LINEAR'?Math.min(time,length):(time%(2*(length+pause)));
 const returning=phase>=length+pause;
 const f=Math.min(1,(returning?phase-length-pause:phase)/length);
 let u=m.pattern==='RAMP'?(1-Math.cos(Math.PI*f))/2:f;
 if(returning)u=1-u;
 const v=u*travel;
 if(m.pattern==='VERTICAL')return {x:m.x,y:Math.max(8,m.y-v)};
 if(m.pattern==='DIAGONAL')return {x:m.x+v/Math.SQRT2,y:Math.max(8,m.y-v/Math.SQRT2)};
 if(m.pattern==='PERIODIC')return {x:m.x+Math.sin(time/base)*travel*.5,y:Math.max(8,m.y-(1-Math.cos(time/base))*travel*.25)};
 return {x:m.x+v,y:m.y};
}

export function createMovingLab(platforms,options,movers=[]){
 const targets=new Map(platforms.filter(t=>t.moving).map(t=>[t.id,t]));
 return {enabled:options.enabled,options,movers,frames:new Map(),targets,generations:new Map([...targets.values()].map(t=>[t,1])),
  counters:{transfers:0,stops:0,turns:0,crushes:0},lastTarget:null,lastVelocity:null};
}

export function prepareMovingFrame(lab,platforms,time){
 lab.frames.clear();
 for(const target of lab.targets.values()){
  if(platforms.includes(target)&&target.active!==false)lab.frames.set(target,{x:target.x,y:target.y});
 }
 for(const m of lab.movers){
  let t=m.target;
  if(time>=3&&m.loss!=='NEVER'&&!m.lost){
   m.lost=true;lab.lossAt=time;
   if(m.loss==='INVALID')t.wire=false;
   else t.active=false;
  }
  if(m.loss==='REPLACE'&&m.lost&&!m.generation&&time>=4){
   const index=platforms.indexOf(t);
   const replacement={...t,...movingPose(m,lab.options,time),active:true};
   if(index>=0)platforms[index]=replacement;
   m.target=t=replacement;m.generation++;
   lab.generations.delete(lab.targets.get(t.id));lab.generations.set(t,m.generation+1);
   lab.targets.set(t.id,t);
  }
  if(t.active!==false)Object.assign(t,movingPose(m,lab.options,time));
 }
}

export function completeMovingFrame(lab,dt){
 const velocities=new Map();
 for(const [target,frame] of lab.frames){
  frame.endX=target.x;frame.endY=target.y;
  frame.dx=target.x-frame.x;frame.dy=target.y-frame.y;
  frame.endAngle=target.angle??0;frame.angle??=0;
  const angularDelta=frame.endAngle-frame.angle;
  frame.turn=Math.atan2(Math.sin(angularDelta),Math.cos(angularDelta));
  frame.teleport=!Number.isFinite(frame.dx+frame.dy+frame.turn)||Math.hypot(frame.dx,frame.dy)>Math.max(12,dt*400)||Math.abs(frame.turn)>.35;
  frame.vx=frame.teleport?0:frame.dx/dt;frame.vy=frame.teleport?0:frame.dy/dt;
  frame.omega=frame.teleport?0:frame.turn/dt;
  const prior=lab.lastVelocity?.get(target);
  const speed=Math.hypot(frame.vx,frame.vy);
  if(prior?.moving&&speed<=.001)lab.counters.stops++;
  if(speed>.001&&prior&&prior.vx*frame.vx+prior.vy*frame.vy<0)lab.counters.turns++;
  velocities.set(target,speed>.001?{moving:true,vx:frame.vx,vy:frame.vy}:{...prior,moving:false});
 }
 lab.lastVelocity=velocities;
}

export function platformContact(a,b,target,frame,from,to){
 if(!frame||frame.teleport)return null;
 if(target.bossPart){
  const start=partLocal(a,frame,from),end=partLocal(b,frame,to);
  const hit=segmentEntry(start.x,start.y,end.x,end.y,-target.w/2,-target.h/2,target.w/2,target.h/2);
  if(!hit)return null;
  return {...hit,target,x:a.x+(b.x-a.x)*hit.t,y:a.y+(b.y-a.y)*hit.t,
   localX:start.x+(end.x-start.x)*hit.t,localY:start.y+(end.y-start.y)*hit.t};
 }
 const x=frame.x+frame.dx*from,y=frame.y+frame.dy*from;
 const hit=segmentEntry(a.x,a.y,b.x-frame.dx*(to-from),b.y-frame.dy*(to-from),x,y,x+target.w,y+target.h);
 if(!hit)return null;
 const at=from+(to-from)*hit.t;
 return {...hit,target,x:a.x+(b.x-a.x)*hit.t,y:a.y+(b.y-a.y)*hit.t,
  targetX:frame.x+frame.dx*at,targetY:frame.y+frame.dy*at};
}

function partLocal(point,frame,t){
 const x=point.x-frame.x-frame.dx*t,y=point.y-frame.y-frame.dy*t;
 const angle=frame.angle+frame.turn*t,c=Math.cos(angle),s=Math.sin(angle);
 return {x:x*c+y*s,y:-x*s+y*c};
}

export function partWorld(part,localX,localY){
 const c=Math.cos(part.angle),s=Math.sin(part.angle);
 return {x:part.x+localX*c-localY*s,y:part.y+localX*s+localY*c};
}

export function anchorPosition(anchor,frame,fraction){
 const x=frame.x+frame.dx*fraction,y=frame.y+frame.dy*fraction;
 if(anchor.type==='BOSS_PART'){
  const angle=frame.angle+frame.turn*fraction;
  const point=partWorld({x,y,angle},anchor.localX,anchor.localY);
  Object.assign(anchor,point,{angle,angularVelocity:frame.omega,vx:frame.vx-frame.omega*(point.y-y),vy:frame.vy+frame.omega*(point.x-x)});
 }else{
  anchor.x=x+anchor.localX;anchor.y=y+anchor.localY;
  anchor.vx=frame.vx;anchor.vy=frame.vy;
 }
}

const overlap=(p,t)=>p.x+7>t.x+1e-7&&p.x-7<t.x+t.w-1e-7&&p.y+32>t.y+1e-7&&p.y<t.y+t.h-1e-7;

// Collision only: carry a rider or push a body on the leading face. Preserve
// its world velocity; a feasible displacement must sweep past other solids.
export function movePlatformBody(p,target,platforms,dx,dy,step){
 if(!dx&&!dy)return !overlap(p,target);
 const old={x:target.x-dx,y:target.y-dy,w:target.w,h:target.h};
 const supported=p.onGround&&Math.abs(p.y+32-old.y)<.001&&p.x+7>old.x&&p.x-7<old.x+old.w;
 if(!supported&&!overlap(p,target))return true;
 let x=dx,y=dy;
 if(!supported){
  if(dx&&(!dy||p.y+32>old.y&&p.y<old.y+old.h)){x=dx>0?target.x+target.w+7-p.x:target.x-7-p.x;y=0}
  else {x=0;y=dy>0?target.y+target.h-p.y:target.y-32-p.y}
 }
 const vx=p.vx,vy=p.vy,oldX=p.x,oldY=p.y;
 target.active=false;
 try{p.vx=x/step;p.vy=y/step;movePlayerBody(p,platforms,step,true)}
 finally{target.active=true;p.vx=vx;p.vy=vy}
 p.onGround ||= Math.abs(p.y+32-target.y)<.001&&p.x+7>target.x&&p.x-7<target.x+target.w;
 if(!overlap(p,target))return true;
 p.x=oldX;p.y=oldY;p.onGround=false;
 return false;
}

// Move only far enough to exit an overlapping platform. A roof or beam
// on the way blocks the escape just like it would block ordinary movement.
export function clearPlatformOverlap(p,target,platforms,step){
 if(!overlap(p,target))return true;
 const {y,vx,vy,onGround}=p;
 target.active=false;
 try{
  for(const destination of [target.y+target.h,target.y-32]){
   p.y=y;p.vx=0;p.vy=(destination-y)/step;
   movePlayerBody(p,platforms,step,true);
   if(!platforms.some(t=>t.active!==false&&overlap(p,t))&&!overlap(p,target))return true;
  }
  p.y=y;p.onGround=onGround;
  return false;
 }finally{
  target.active=true;p.vx=vx;p.vy=vy;
 }
}

export function movingDiagnostics(w,p){
 const lab=w?.movingLab, a=w?.anchor;
 if(!lab)return null;
 return {enabled:lab.enabled,type:w.state==='ATTACHED'?(a?.type??'STATIC'):null,id:a?.targetId??w.target?.id??null,
  generation:a?.generation??null,local:a?.localX!=null?[a.localX,a.localY]:null,world:a?[a.x,a.y]:null,
  previous:a?.localX!=null?[a.previousX,a.previousY]:null,anchorSpeed:[a?.vx??0,a?.vy??0],
  boss:lab.boss?{id:lab.boss.id,part:a?.type==='BOSS_PART'?w.target.partId:null,phase:lab.boss.phase,
   origin:a?.type==='BOSS_PART'?[w.target.x,w.target.y]:null,angle:a?.angle,angularVelocity:a?.angularVelocity,
   renderWorld:a?.type==='BOSS_PART'?partWorld(w.target,a.localX,a.localY):null,
   phaseChanges:lab.boss.phaseChanges,destroyed:lab.boss.destroyed,contactDamage:lab.boss.contactDamage,bulletHits:lab.boss.bulletHits}:null,
  velocity:[p.vx,p.vy],relative:[p.vx-(a?.vx??0),p.vy-(a?.vy??0)],length:w.length,distance:w.distance,
  error:w.error,tension:w.tension,stats:{...w.stats,...lab.counters},lastRelease:lab.lastRelease,lastConstraint:lab.lastConstraint};
}

export function drawMovingCourse(ctx,platforms,bounds){
 ctx.fillStyle='#102332';ctx.fillRect(bounds.left,148,bounds.right-bounds.left,Math.max(0,bounds.bottom-148));
 ctx.fillStyle='#9b5344';ctx.fillRect(bounds.left,176,bounds.right-bounds.left,2);
 for(const t of platforms){
  if(t.active===false||t.x+t.w<bounds.left||t.x>bounds.right)continue;
  const x=Math.round(t.x),y=Math.round(t.y);
  ctx.fillStyle=t.moving?'#254b57':'#1b303e';ctx.fillRect(x,y,t.w,t.h);
  ctx.fillStyle=t.moving?t.wire===false?'#7f878c':'#6de2dd':t.wire?'#8fb0c2':'#526775';
  ctx.fillRect(x,y,t.w,2);
  if(t.moving){ctx.fillStyle='#cfa652';ctx.fillRect(x+3,y+t.h-3,t.w-6,2)}
 }
}
