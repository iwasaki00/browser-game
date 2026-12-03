import {WORLD,PLAYER_CLASSES,clamp} from './data.js';
import {movePlayerBody} from './player.js';
import {segmentEntry} from './weapons.js';
export const WIRE=Object.freeze({max:180,min:24,shot:600,reel:100,payout:120,accel:240,speed:320,retain:1,boost:0,rearm:.08,settle:.025});
export function createWire(settings={}){return {state:'READY',settings:{...WIRE,...settings},upHeld:false,jumpHeld:false,wait:0,confirm:0,tension:false,debug:false}}
export function wireTerrain(){return [{x:0,y:148,w:650,h:40},{x:900,y:148,w:1500,h:40},...[[0,24,420],[440,4,350],[820,30,400],[1280,12,250],[1570,38,240],[1880,14,500]].map(([x,y,w])=>({x,y,w,h:8,solid:true,wire:true})),{x:400,y:65,w:8,h:83,solid:true},{x:1180,y:70,w:8,h:78,solid:true},{x:1400,y:116,w:90,h:32,solid:true}]}
function origin(p){return {x:p.x,y:p.y+12}}
function hit(a,b,platforms,ignore=null){let best=null;for(const t of platforms){if(t===ignore||t.active===false||t.moving||t.wire===false)continue;const h=segmentEntry(a.x,a.y,b.x,b.y,t.x,t.y,t.x+t.w,t.y+t.h);if(h&&(!best||h.t<best.t))best={...h,target:t,x:a.x+(b.x-a.x)*h.t,y:a.y+(b.y-a.y)*h.t}}return best}
export function releaseWire(w,p){w.state='RELEASED';w.target=null;w.wait=w.settings.rearm;p.vx*=w.settings.retain;p.vy=p.vy*w.settings.retain-w.settings.boost;w.tension=false}
export function moveWire(p,input,platforms,w,dt){
 if(!Number.isFinite(dt)||dt<=0)return;dt=Math.min(dt,.1);
 if(p.dead){w.state='READY';w.target=null;return}
 const s=w.settings,up=!!input.up,jump=!!input.jump,side=Number(!!input.right)-Number(!!input.left);
 w.direction=[side,up?-1:input.down?1:0];w.wait=Math.max(0,w.wait-dt);
 if(!up)w.upHeld=false;
 if(w.state==='ATTACHED'&&(jump&&!w.jumpHeld||!platforms.includes(w.target)||w.target.active===false))releaseWire(w,p);
 if(up&&!w.upHeld&&w.wait===0&&['READY','RELEASED'].includes(w.state)){
  w.confirm+=dt;if(w.confirm>=s.settle){w.upHeld=true;w.confirm=0;w.state='FIRING';w.start=origin(p);w.anchor={...w.start};const n=Math.hypot(side,1);w.dx=side/n;w.dy=-1/n;w.travel=0}
 }else if(!up)w.confirm=0;
 w.jumpHeld=jump;
 for(let elapsed=0;elapsed<dt-1e-9;){const step=Math.min(1/240,dt-elapsed);elapsed+=step;
  if(w.state==='FIRING'){
   const distance=Math.min(s.shot*step,s.max-w.travel),next={x:w.anchor.x+w.dx*distance,y:w.anchor.y+w.dy*distance},contact=hit(w.anchor,next,platforms);w.travel+=distance;
   if(contact){w.anchor={x:contact.x,y:contact.y};w.target=contact.target;w.length=clamp(Math.hypot(p.x-contact.x,p.y+12-contact.y),s.min,s.max);w.state='ATTACHED';w.spark=.12}
   else{w.anchor=next;if(w.travel>=s.max)w.state='RETRACTING'}
  }
  if(w.state==='RETRACTING'){const o=origin(p),d=Math.hypot(o.x-w.anchor.x,o.y-w.anchor.y);if(d<s.shot*step){w.state='READY';w.anchor=null}else{w.anchor.x+=(o.x-w.anchor.x)/d*s.shot*step;w.anchor.y+=(o.y-w.anchor.y)/d*s.shot*step}}
  const attached=w.state==='ATTACHED';
  if(attached){w.length=clamp(w.length+(input.down?s.payout:0)*step-(up?s.reel:0)*step,s.min,s.max);p.vx=clamp(p.vx+side*s.accel*step,-s.speed,s.speed)}
  else if(w.state!=='RELEASED'||p.onGround){p.vx=side*PLAYER_CLASSES[p.classId].speed;if(jump&&p.onGround)p.vy=-PLAYER_CLASSES[p.classId].jump}
  else p.vx=clamp(p.vx+side*s.accel*step,-s.speed,s.speed);
  if(side)p.face=side;p.vy=Math.min(s.speed,p.vy+WORLD.gravity*step);movePlayerBody(p,platforms,step,true);
  if(attached){const o=origin(p),dx=o.x-w.anchor.x,dy=o.y-w.anchor.y,d=Math.hypot(dx,dy)||1;w.distance=d;w.tension=d>=w.length-.5;
   if(d>w.length){const nx=dx/d,ny=dy/d,excess=d-w.length,oldVx=p.vx,oldVy=p.vy;p.vx=-nx*excess/step;p.vy=-ny*excess/step;movePlayerBody(p,platforms,step,true);p.vx=oldVx;p.vy=oldVy;const outward=p.vx*nx+p.vy*ny;if(outward>0){p.vx-=outward*nx;p.vy-=outward*ny}}
   const o2=origin(p),near={x:w.anchor.x+(o2.x-w.anchor.x)*.002,y:w.anchor.y+(o2.y-w.anchor.y)*.002};if(hit(o2,near,platforms,w.target))releaseWire(w,p);
  }
  if(w.spark)w.spark=Math.max(0,w.spark-step);
 }
 if(!Number.isFinite(p.x+p.y+p.vx+p.vy)){p.x=64;p.y=116;p.vx=p.vy=0;w.state='READY';w.target=null}
}
export function drawWire(c,p,w){if(!w.anchor||!['FIRING','ATTACHED','RETRACTING'].includes(w.state))return;const o=origin(p);c.save();c.strokeStyle=w.tension?'#ffe5a0':'#78cbd4';c.lineWidth=1;c.beginPath();c.moveTo(Math.round(o.x),Math.round(o.y));c.lineTo(Math.round(w.anchor.x),Math.round(w.anchor.y));c.stroke();c.fillStyle=w.spark?'#fff6cc':'#d4e5dd';c.fillRect(Math.round(w.anchor.x)-2,Math.round(w.anchor.y)-2,4,4);c.restore()}
export function padDirection(x,y,last=null){const r=Math.hypot(x,y);if(r<.24)return {x:0,y:0,sector:null};const angle=Math.atan2(y,x),sector=Math.round(angle/(Math.PI/4));if(last!==null&&Math.abs(Math.atan2(Math.sin(angle-last*Math.PI/4),Math.cos(angle-last*Math.PI/4)))<Math.PI/8+.10)return {x:Math.round(Math.cos(last*Math.PI/4)),y:Math.round(Math.sin(last*Math.PI/4)),sector:last};return {x:Math.round(Math.cos(sector*Math.PI/4)),y:Math.round(Math.sin(sector*Math.PI/4)),sector}}
