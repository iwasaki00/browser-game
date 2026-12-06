import {mkdirSync,writeFileSync} from 'node:fs';
import {runtime} from '../tests/helpers/runtime.mjs';
import {routeFor} from '../tests/helpers/campaign-routes.mjs';
import {deploy,drive} from './campaign-integration.mjs';
import {MISSIONS,SAVE_KEY,VERSION} from '../js/data.js';

const e3=process.argv.includes('--e3'),e4=process.argv.includes('--e4'),e5=process.argv.includes('--e5');
const reportDir=process.argv.find(arg=>arg.startsWith('--output='))?.slice(9)??`reports/wire-campaign-${e5?'e5':e4?'e4':e3?'e3':'e2'}`;
const late={
 M07:[575,1810,3530,5420,7850],
 M08:[380,1830,3775,5820,8480]
};
const middle={
 M05:[650,1520,3200,4720,6920],
 M06:[350,1550,3250,5000,7070]
};
const coast={
 M03:[650,1593,2761,4026,5534],
 M04:[586,1574,2868,4272,6254]
};
const opportunities=e5?{M01:[513,1201,2689,3476,4235],M02:[100,950,2250,3450,4650],...coast,...middle,...late}:
 e4?late:e3?middle:coast;
const route=mission=>e5&&mission==='M01'?routeFor(mission).replace("e.type==='armored'","e.type==='beetle'"):routeFor(mission);
const wireController=mission=>route(mission)+`
const wire=game.campaignWire,slot=game.area,place=positions[slot];
const diagonal=(game.missionId==='M03'&&slot===1)||(game.missionId==='M01'&&slot<4);
if(wire&&diagonal&&!checked[slot]&&p.x>place-45&&p.x<=place)input.jump=false;
if(wire&&!checked[slot]&&p.x>=place-1&&p.x<place+55){
 const entry=evidence[slot]??={frames:0,attachment:null,reel:false,payout:false,released:false};
 const side=diagonal;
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
  const releaseAt=game.missionId==='M06'&&slot===2?54:24;
  input.left=false;input.right=false;input.jump=false;input.up=age>10&&age<releaseAt;
  input.down=age<=10;
  if(age<=11){entry.paidLength=wire.length;entry.payout||=wire.length>entry.initialLength}
  if(age>=12)entry.reel||=wire.length<entry.paidLength-.1;
  if(age>=releaseAt){input.jump=true;entry.releaseRequested=true}
  if(age>releaseAt){entry.released=wire.state!=='ATTACHED';entry.exit=[p.x,p.y];checked[slot]=true}
 }
}
`;
const trackRoute=`
const gates=game.mobile?.devices.some(d=>['turret','drive','control'].includes(d.partKind))?game.platforms.filter(b=>b.gate):[];
for(const gate of gates)if(gate.active===false&&!routeEvents.some(e=>e.key===gate.gate))
 routeEvents.push({key:gate.gate,x:p.x,time:game.time});
if(game.living&&game.area===2){
 const wet=p.y+32>=128&&game.living.flows.some(f=>f.active&&p.x>=f.x&&p.x<f.x+f.w);
 if(wet)wetFrames++;
 if(wasWet&&!wet&&game.campaignWire?.state==='ATTACHED')wiredExits++;
 wasWet=wet;
}
if(!game.bossStarted&&(game.finalDefense||game.mothership)){
 const m=game.finalDefense??game.mothership;
 const flags={entry:m.entryOpen,fusion:game.time<m.fusionUntil,network:m.networkOpen,reveal:m.revealSeen};
 for(const [key,open] of Object.entries(flags))if(open&&!routeEvents.some(e=>e.key===key))
  routeEvents.push({key,x:p.x,time:game.time});
}
`;
function run(mission,classId,mode){
 const missionIndex=MISSIONS.findIndex(item=>item.id===mission);
 const seed={version:2,clearedMissions:MISSIONS.slice(0,missionIndex).map(item=>item.id)};
 const r=runtime(seed,{debug:mode==='OFF',recordDraw:false,randomSeed:11001008});
 if(mode==='OFF'){
  r.click('start');r.click('select-mission',mission);r.click('select-class',undefined,classId);
  r.get('campaignWireSwitch').listeners.change[0]({target:{checked:false}});r.click('deploy');
 }else deploy(r,mission,classId);
 r.run(`var positions=${JSON.stringify(opportunities[mission])},evidence={},checked={},routeEvents=[],wetFrames=0,wiredExits=0,wasWet=false;`);
 const controller=mode==='WIRE'?wireController(mission):route(mission);
 const started=performance.now();
 const result=drive(r,mission,{assist:true,maxSeconds:700,controller:controller+(e3||e4||e5?trackRoute:'')});
 const nextId=mission==='M08'?'M01':MISSIONS[missionIndex+1].id;
 const out={mission,classId,mode,kind:'ASSISTED',...result,
  evidence:r.json('evidence'),route:r.json('({routeEvents,wetFrames,wiredExits})'),
  events:r.json('game.finalDefense?.events??game.mothership?.events??game.mobile?.events??game.living?.events??[]'),
  saved:JSON.parse(r.storage.get(SAVE_KEY)).clearedMissions.includes(mission),
  testId:`ASSISTED-${mission}-${classId}-${mode}`,seed:11001008,elapsedMs:Math.round(performance.now()-started)};
 if(result.bossDefeated){
  if(mission==='M08'){
   out.ending=[];
   for(let i=0;i<6&&r.run("state==='ending'");i++){
    out.ending.push(r.run('endingPlayer.scene'));
    r.click('ending-next');
   }
   out.completed=r.run('save.campaignComplete&&save.firstEndingReached&&save.campaignRewardClaimed');
  }
  r.click('mission-select');r.click('select-mission',nextId);r.click('deploy');
  r.run("input.right=input.fire=true;input.aimMode='touch';input.touchDx=1;input.touchDy=0;for(let i=0;i<42;i++)update(1/60)");
  out.next=r.json('({mission:game.missionId,wire:!!game.campaignWire,x:game.player.x,shots:game.shots.length})');
 }
 return out;
}
const results=[];
mkdirSync(reportDir,{recursive:true});
const saveResults=()=>writeFileSync(reportDir+'/runs.json',JSON.stringify({version:VERSION,environment:`Node ${process.version} / ${process.platform}`,results},null,2)+'\n');
const selection=process.argv.find(arg=>arg.startsWith('--mission='))?.slice(10);
for(const mission of Object.keys(opportunities).filter(id=>!selection||selection===id)){
 for(const id of ['RANGER','SCOUT','GUARDIAN','WING'])for(const mode of id==='WING'?['FLIGHT']:['WIRE','GROUND','OFF']){
  const row=run(mission,id,mode);results.push(row);
  console.log(mission,id,mode,row.outcome,row.seconds.toFixed(2),JSON.stringify(Object.values(row.evidence).map(a=>a.attachment)));
  saveResults();
 }
}
saveResults();
if(results.some(r=>{
 const areas=Object.values(r.evidence);
 return !r.bossDefeated||!r.saved||r.areas.join(',')!=='0,1,2,3,4'||r.next?.x<=64||!r.next?.shots||
  r.next.wire!==(r.classId!=='WING'&&r.mode!=='OFF')||
  r.mission==='M05'&&r.route.routeEvents.map(e=>e.key).join(',')!=='turrets,drive,control'||
  r.mission==='M06'&&r.mode==='WIRE'&&!r.route.wiredExits||
  r.mission==='M07'&&r.route.routeEvents.map(e=>e.key).join(',')!=='entry,fusion,network'||
  r.mission==='M08'&&(!r.completed||r.ending.join(',')!=='0,1,2,3,4,5'||
   r.route.routeEvents.map(e=>e.key).join(',')!=='entry,network,reveal'||
   !['TRANSITION_1','FORM_2','TRANSITION_2','FORM_3','CORE_DESTROYED'].every(event=>r.events.some(e=>e.event===event)))||
  r.mode==='WIRE'&&(areas.length!==5||areas.some(e=>!e.attachment||!e.reel||!e.payout||!e.released));
}))process.exitCode=1;
