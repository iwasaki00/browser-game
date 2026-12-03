import {mkdirSync,writeFileSync} from 'node:fs';
import {runtime} from '../tests/helpers/runtime.mjs';
import {earlyRoute} from '../tests/helpers/campaign-routes.mjs';
import {VERSION,SAVE_KEY} from '../js/data.js';
import {deploy,drive} from './campaign-integration.mjs';

function run(mission,classId,mode){
 const r=runtime({version:2,clearedMissions:mission==='M02'?['M01']:[]},{recordDraw:false,debug:mode==='OFF',randomSeed:11001008});
 if(mode==='OFF'){
  r.click('start');r.click('select-mission',mission);r.click('select-class',undefined,classId);
  r.get('campaignWireSwitch').listeners.change[0]({target:{checked:false}});r.click('deploy');
 }else deploy(r,mission,classId);
 // ASSISTED: only incoming damage is suppressed. Attacks, gates, bosses and
 // rewards still run. No coordinate or wire-state writes after sortie.
 r.run('game.player.invuln=3600');
 let opening=null;
 if(mode==='WIRE'){
  r.run(`
   var qaOpening=0,qaWire=game.campaignWire,qaStartLength=null,qaReeled=false,qaPaidOut=false;
   if(game.missionId==='M01'){
    for(let i=0;i<500&&game.player.x<512;i++){input.right=true;update(1/60);qaOpening++}
   }
   input.up=true;input.right=game.missionId==='M01';
   for(let i=0;i<95&&!qaWire.stats.attached;i++){update(1/60);qaOpening++}
   if(qaWire.state==='ATTACHED'){
    qaStartLength=qaWire.length;
    input.up=false;input.right=false;input.down=true;
    for(let i=0;i<8&&qaWire.state==='ATTACHED';i++){update(1/60);qaOpening++}
    const longer=qaWire.length;qaPaidOut=longer>qaStartLength;
    input.down=false;input.up=true;
    for(let i=0;i<9&&qaWire.state==='ATTACHED';i++){update(1/60);qaOpening++}
    qaReeled=qaWire.length<longer;
    input.up=false;input.jump=true;update(1/60);qaOpening++;input.jump=false;
   }
  `);
  opening=r.json('({frames:qaOpening,attached:qaWire.stats.attached,releases:qaWire.stats.releases,reel:qaReeled,payout:qaPaidOut})');
 }
 const controller=mission==='M01'?earlyRoute.replace("e.type==='armored'","e.type==='beetle'"):earlyRoute;
 const result=drive(r,mission,{assist:true,maxSeconds:170,controller});
 const summary={mission,classId,mode,kind:'ASSISTED',opening,...result,
  recorded:JSON.parse(r.storage.get(SAVE_KEY)).clearedMissions.includes(mission)};
 if(result.bossDefeated){
  const next=mission==='M01'?'M02':'M03';
  r.click('mission-select');r.click('select-mission',next);r.click('deploy');
  r.run(`${earlyRoute}for(let i=0;i<42;i++)update(1/60)`);
  summary.next=r.json('({mission:game.missionId,wire:!!game.campaignWire,x:game.player.x,seconds:game.time,shots:game.shots.length})');
 }
 return summary;
}
const results=[];
for(const mission of ['M01','M02']){
 for(const id of ['RANGER','SCOUT','GUARDIAN'])for(const mode of ['WIRE','GROUND','OFF']){
  const record=run(mission,id,mode);results.push(record);
  console.log(mission,id,mode,record.outcome,record.seconds.toFixed(2),JSON.stringify(record.opening),record.x);
 }
 const record=run(mission,'WING','FLIGHT');results.push(record);
 console.log(mission,'WING','FLIGHT',record.outcome,record.seconds.toFixed(2));
}
mkdirSync('reports/wire-campaign-e1',{recursive:true});
writeFileSync('reports/wire-campaign-e1/campaign-runs.json',JSON.stringify({version:VERSION,results},null,2)+'\n');
if(results.some(r=>!r.bossDefeated||!r.recorded||!r.next||r.next.x<=64||!r.next.shots||
 r.mode==='WIRE'&&(!r.opening.attached||!r.opening.reel||!r.opening.payout||!r.opening.releases)))process.exitCode=1;
