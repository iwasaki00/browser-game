import {mkdirSync,writeFileSync} from 'node:fs';
import {runtime} from '../tests/helpers/runtime.mjs';
import {earlyRoute} from '../tests/helpers/campaign-routes.mjs';
import {deploy,drive} from './campaign-integration.mjs';
import {SAVE_KEY,VERSION} from '../js/data.js';

const opportunities={
 M03:[650,1593,2761,4026,5534],
 M04:[586,1574,2868,4272,6254]
};
const wireController=earlyRoute+`
const wire=game.campaignWire,slot=game.area,place=positions[slot];
if(wire&&game.missionId==='M03'&&slot===1&&!checked[slot]&&p.x>1548&&p.x<=place)input.jump=false;
if(wire&&!checked[slot]&&p.x>=place-1&&p.x<place+55){
 const entry=evidence[slot]??={frames:0,attachment:null,reel:false,payout:false,released:false};
 const side=game.missionId==='M03'&&slot===1;
 entry.frames++;
 if(entry.frames>135)checked[slot]=true;
 else if(!entry.attachment){
  input.left=false;input.right=side;input.jump=false;input.up=entry.frames>2;
  if(wire.state==='ATTACHED'){
   entry.attachment=wire.target.wireId;entry.anchorAt=[p.x,p.y];entry.anchorFrame=entry.frames;
   entry.initialLength=wire.length;
  }
 }else{
  const age=entry.frames-entry.anchorFrame;
  input.left=false;input.right=false;input.jump=false;input.up=age>10&&age<24;
  input.down=age<=10;
  if(age<=11){entry.paidLength=wire.length;entry.payout||=wire.length>entry.initialLength}
  if(age>=12)entry.reel||=wire.length<entry.paidLength-.1;
  if(age>=24){input.jump=true;entry.releaseRequested=true}
  if(age>=25){entry.released=wire.state!=='ATTACHED';entry.exit=[p.x,p.y];checked[slot]=true}
 }
}
`;
function run(mission,classId,mode){
 const seed={version:2,clearedMissions:mission==='M03'?['M01','M02']:['M01','M02','M03']};
 const r=runtime(seed,{debug:mode==='OFF',recordDraw:false,randomSeed:11001008});
 if(mode==='OFF'){
  r.click('start');r.click('select-mission',mission);r.click('select-class',undefined,classId);
  r.get('campaignWireSwitch').listeners.change[0]({target:{checked:false}});r.click('deploy');
 }else deploy(r,mission,classId);
 r.run(`var positions=${JSON.stringify(opportunities[mission])},evidence={},checked={};`);
 const result=drive(r,mission,{assist:true,maxSeconds:350,controller:mode==='WIRE'?wireController:earlyRoute});
 const nextId=mission==='M03'?'M04':'M05';
 const out={mission,classId,mode,kind:'ASSISTED',...result,
  evidence:r.json('evidence'),saved:JSON.parse(r.storage.get(SAVE_KEY)).clearedMissions.includes(mission)};
 if(result.bossDefeated){
  r.click('mission-select');r.click('select-mission',nextId);r.click('deploy');
  r.run("input.right=input.fire=true;input.aimMode='touch';input.touchDx=1;input.touchDy=0;for(let i=0;i<42;i++)update(1/60)");
  out.next=r.json('({mission:game.missionId,wire:!!game.campaignWire,x:game.player.x,shots:game.shots.length})');
 }
 return out;
}
const results=[];
for(const mission of Object.keys(opportunities)){
 for(const id of ['RANGER','SCOUT','GUARDIAN','WING'])for(const mode of id==='WING'?['FLIGHT']:['WIRE','GROUND','OFF']){
  const row=run(mission,id,mode);results.push(row);
  console.log(mission,id,mode,row.outcome,row.seconds.toFixed(2),JSON.stringify(Object.values(row.evidence).map(a=>a.attachment)));
 }
}
mkdirSync('reports/wire-campaign-e2',{recursive:true});
writeFileSync('reports/wire-campaign-e2/runs.json',JSON.stringify({version:VERSION,results},null,2)+'\n');
if(results.some(r=>{
 const areas=Object.values(r.evidence);
 return !r.bossDefeated||!r.saved||r.areas.join(',')!=='0,1,2,3,4'||r.next?.x<=64||!r.next?.shots||
  r.next.wire!==(r.mission==='M03'&&r.classId!=='WING'&&r.mode!=='OFF')||
  r.mode==='WIRE'&&(areas.length!==5||areas.some(e=>!e.attachment||!e.reel||!e.payout||!e.released));
}))process.exitCode=1;
