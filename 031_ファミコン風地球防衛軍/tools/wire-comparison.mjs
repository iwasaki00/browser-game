// Continuous input-only QA: never edits positions/anchors after initialization.
import {mkdirSync,writeFileSync} from 'node:fs';
import {moveWire,modeWire,wireCourse} from '../js/wire.js';import {WORLD} from '../js/data.js';
const results=[];
for(const course of ['02','03','05'])for(const mode of ['CLASSIC','PHYSICS','HYBRID'])for(const classId of ['RANGER','SCOUT','GUARDIAN']){
 const p={classId,x:64,y:116,vx:0,vy:0,onGround:true,world:{...WORLD,width:2400,ground:220},face:1},w=modeWire(mode),c=wireCourse(course);let time=0,error=0,penetrations=0,cleared=false,firstFall=null;
 while(time<600){const dt=Math.min(time%1<.5?1/30:1/144,600-time),phase=time%2;
  const input={right:true,up:phase<1.2,jump:w.state==='ATTACHED'&&phase>1,down:phase>1.5};moveWire(p,input,c.platforms,w,dt);time+=dt;
  if(!Number.isFinite(p.x+p.y+p.vx+p.vy))throw Error('nonfinite');error=Math.max(error,w.error??0);
  if(p.y>180&&firstFall===null)firstFall={seconds:time,x:p.x,y:p.y};
  if(c.platforms.some(t=>t.active!==false&&p.x+7>t.x+.01&&p.x-7<t.x+t.w-.01&&p.y+32>t.y+.01&&p.y<t.y+t.h-.01))penetrations++;
  if(p.x>=c.goal&&p.onGround)cleared=true;
 }
 results.push({course,mode,classId,seconds:time,cleared,status:cleared?'CLEAR':'NOT_CLEARED',classification:cleared?null:'UNRESOLVED: controller/course/physics not distinguished',firstFall,connections:w.stats.attached,releases:w.stats.releases,shots:w.stats.shots,maxSpeed:w.stats.maxSpeed,maxError:error,penetrationSamples:penetrations,finite:true,numericFaults:w.stats.numericFaults,resets:w.stats.numericFaults,final:{x:p.x,y:p.y,state:w.state},note:'No renderer, weapons or real browser. Simulated fallback ground is below the playable fall threshold; remaining there is not a clear. Completion does not imply five aerial reconnects.'});
}
mkdirSync('reports/wire-physics-lab',{recursive:true});writeFileSync('reports/wire-physics-lab/continuous.json',JSON.stringify({version:'1.3.0-B',results},null,2)+'\n');console.log(JSON.stringify({runs:results.length,clear:results.filter(r=>r.cleared).length,notCleared:results.filter(r=>!r.cleared).length,penetrationRuns:results.filter(r=>r.penetrationSamples).length,minConnections:Math.min(...results.map(r=>r.connections)),maxConnections:Math.max(...results.map(r=>r.connections))}));
