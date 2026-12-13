import {IMPACT,impactLevel,pushImpactEffect,reducedImpact} from './impact.js?v=1.3.0-RC1-A';

const density=[0,1,3,5], tint={STATIC:'#a6e3e1',MOVING_PLATFORM:'#ffda9a',BOSS_PART:'#ffb873'};
const pitch={RANGER:1,SCOUT:1.19,GUARDIAN:.78};
const sounds={
 shot:[400,.04,'triangle'],STATIC:[680,.045,'square'],MOVING_PLATFORM:[470,.055,'triangle'],
 BOSS_PART:[210,.075,'sawtooth'],miss:[160,.035,'triangle'],blocked:[240,.04,'square'],
 release:[385,.034,'triangle'],forced:[132,.06,'square'],reel:[288,.055,'triangle'],
 extend:[190,.048,'triangle'],climb:[520,.04,'triangle'],break:[110,.075,'triangle']
};
export function fxNoise(seed){let n=Math.imul(seed^0x9e3779b9,0x85ebca6b);n=Math.imul(n^(n>>>13),0xc2b2ae35);return ((n^(n>>>16))>>>0)/4294967296}
export function sceneShake(clock,amplitude){return Math.round((fxNoise(Math.floor(clock*60+1e-6))-.5)*amplitude)}

function accent(g,kind,x,y,dx,dy,life,color,level){
 pushImpactEffect(g,{kind:'wireAccent',style:kind,x,y,dx,dy,life,max:life,color,level});
}
function sparks(g,x,y,count,color){
 const a=g.impact,limit=reducedImpact(g)?IMPACT.reducedParticles:IMPACT.maxParticles,seed=Math.round(x*17+y*31+a.clock*3600);
 for(let i=0;i<count&&a.particles.length<limit;i++){
  const spread=fxNoise(seed+i*13)*2-1,lift=fxNoise(seed+i*13+1),f=a.free.pop()??{};
  Object.assign(f,{x,y,vx:spread*105,vy:-25-lift*95,life:.12+lift*.12,max:.24,color,size:i%3===0?2:1,flame:false,wireFx:true});
  a.particles.push(f);
 }
}
export function wirePresentation(g,event,x,y,detail,tone,reduced=false,bounds=null){
 const level=reduced?1:impactLevel(g).id;
 const sound=event==='attach'||event==='reattach'?detail:event==='miss'&&detail==='OCCLUDED'?'blocked':event==='release'&&detail!=='USER_RELEASE'?'forced':event;
 const cue=sounds[sound];
 if(cue)tone(cue[0]*(pitch[g.player.classId]??1),cue[1],cue[2],.018,'wire:'+sound);
 if(!Number.isFinite(x+y)||bounds&&(x<bounds.left-16||x>bounds.right+16||y<bounds.top-16||y>bounds.bottom+16))return;
 const color=tint[detail]??(sound==='forced'||sound==='blocked'?'#f29873':'#c3e8de');
 if(['shot','attach','reattach','release','miss','climb','break'].includes(event))
  accent(g,event,x,y,0,0,event==='break'?.28:.16,color,level);
 if(event==='attach'||event==='reattach'||event==='break'||sound==='forced')
  sparks(g,x,y,reducedImpact(g)?Math.min(2,density[level]):density[level],color);
}
export function updateSpeedPresentation(g,w,reduced){
 if(reduced)return;
 const level=impactLevel(g).id,p=g.player;
 if(level<2||!w||p.dead||g.clear||g.time<(g.nextWireTrail??0))return;
 const speed=Math.hypot(p.vx,p.vy),threshold=p.classId==='SCOUT'?145:p.classId==='GUARDIAN'?190:165;
 if(speed<threshold)return;
 g.nextWireTrail=g.time+(level===3?.052:.09);
 accent(g,'speed',p.x,p.y+15,p.vx/speed,p.vy/speed,level===3?.14:.09,'#a6c6d0',level);
}
export function clearWirePresentation(g){
 if(!g)return;
 let write=0;
 for(const f of g.effects)if(f.kind!=='wireAccent')g.effects[write++]=f;
 g.effects.length=write;
 const a=g.impact;
 write=0;
 for(const f of a.particles){if(f.wireFx){delete f.wireFx;a.free.push(f)}else a.particles[write++]=f}
 a.particles.length=write;g.nextWireTrail=0;
}
export function drawWireAccent(ctx,f){
 const t=1-f.life/f.max,x=Math.round(f.x),y=Math.round(f.y);
 ctx.save();ctx.globalAlpha=(1-t)*(f.style==='speed'?.32:.8);ctx.fillStyle=f.color;ctx.strokeStyle=f.color;ctx.lineWidth=1;
 if(f.style==='speed'){
  for(let i=0;i<f.level-1;i++)ctx.fillRect(Math.round(x-f.dx*(4+i*7+t*10)),Math.round(y-f.dy*(4+i*7+t*10)+i*4),4,1);
 }else{
  ctx.fillRect(x-1,y-1,3,3);
  if(f.level>1&&['attach','reattach','break'].includes(f.style)){
   ctx.beginPath();ctx.arc(x,y,2+t*(f.style==='break'?8:2+f.level*2),0,Math.PI*2);ctx.stroke();
  }
  if(f.style==='break'&&f.level===3){
   ctx.globalAlpha=(1-t)*.25;ctx.fillStyle='#8593a4';
   for(let i=0;i<3;i++)ctx.fillRect(x+i*5-6,y-Math.round(t*14+i*4),4+i*2,3);
  }
 }
 ctx.restore();
}
