// Input-only route verification, separate from the 600s stability controller.
import {mkdirSync,writeFileSync} from 'node:fs';
import {moveWire,modeWire,wireCourse} from '../js/wire.js';
import {WORLD,VERSION} from '../js/data.js';
const results=[];
for(const course of ['02','03'])for(const mode of ['CLASSIC','PHYSICS','HYBRID'])for(const classId of ['RANGER','SCOUT','GUARDIAN']){
 const c=wireCourse(course),w=modeWire(mode),p={classId,x:64,y:116,vx:0,vy:0,onGround:true,face:1,world:{...WORLD,width:2400,ground:220}};
 let time=0,releaseUntil=-1,fall=false,penetrations=0,landings=0,grounded=true,clear=false;
 while(time<60){
  const dt=Math.min(time%1<.5?1/30:1/144,60-time);
  const jump=w.state==='ATTACHED'&&w.length<25&&p.x>w.anchor.x+(mode==='HYBRID'?5:7);
  let up=time>releaseUntil;
  if(jump){releaseUntil=time+.02;up=false}
  if(w.state==='READY'&&w.upHeld){releaseUntil=time+.02;up=false}
  moveWire(p,{right:time>.5,up,jump},c.platforms,w,dt);time+=dt;
  if(p.y>180)fall=true;
  if(!grounded&&p.onGround)landings++;grounded=p.onGround;
  if(c.platforms.some(t=>t.active!==false&&p.x+7>t.x+.01&&p.x-7<t.x+t.w-.01&&p.y+32>t.y+.01&&p.y<t.y+t.h-.01))penetrations++;
  if(p.x>=c.goal&&p.onGround){clear=true;break}
 }
 results.push({course,mode,classId,status:clear&&!fall&&!penetrations&&w.stats.airAttached>=5?'PASS':'NOT_CLEARED',seconds:time,landings,fall,penetrations,numericFaults:w.stats.numericFaults,connections:w.stats.attached,aerialConnections:w.stats.airAttached,releases:w.stats.releases,final:{x:p.x,y:p.y},inputPolicy:'Up vertically for first 0.5s; then right/up to reel to <25px. Jump/release at +5px (HYBRID) or +7px from anchor; release up for >=.02s then retry. No position/anchor/state writes after initialization.'});
}
const output=process.argv.includes('--class-wire-report')?'reports/class-wire-system':'reports/wire-technique';
mkdirSync(output,{recursive:true});writeFileSync(output+'/routes.json',JSON.stringify({version:VERSION,results},null,2)+'\n');
console.log(JSON.stringify({total:results.length,pass:results.filter(r=>r.status==='PASS').length,notCleared:results.filter(r=>r.status!=='PASS').length}));
if(results.some(r=>r.status!=='PASS'))process.exitCode=1;
