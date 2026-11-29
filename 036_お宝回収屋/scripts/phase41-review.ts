import fs from 'node:fs';
import {createState,plot,addPlot,buy,refresh,digForTime,recover,exposure,sortSand,stored,reward,tick} from '../src/engine';
import {areas,treasures,tool,VERSION} from '../src/data';
import {areaUnlocked,riverStart,riverPull,riverCapabilities} from '../src/river';
import {generateWorld} from '../src/world-generation';
import {purchaseMachine,automationTick,enqueueMaterials,setMachineRunning} from '../src/automation';
import {createLine,setLineRunning,lineTick,assignMaterial} from '../src/lines';
import {ensureFacilities,upgradeFacility} from '../src/facilities';
import {collectGravel,beginGoldWork,goldMotion,goldTick,availableGrains,collectGrain,handSortGravel} from '../src/gold';
const out='docs/phase41';fs.mkdirSync(out,{recursive:true});
const stats=(a:number[])=>{const b=a.filter(Number.isFinite).sort((x,y)=>x-y),q=(p:number)=>b[Math.floor((b.length-1)*p)]??null;return {n:b.length,p50:q(.5),p90:q(.9),p95:q(.95),max:b.at(-1)??null};};
const generated:any[]=[];
for(let run=0;run<(process.argv.includes('--routes-only')||process.argv.includes('--coverage-only')?0:30);run++)for(const field of ['R','G']){
 const ids=treasures.filter(t=>t.category===field&&t.rarity==='J').map(t=>t.id),first:Record<string,number>={},repeat:Record<string,number>={};let n=0;
 while(n<20000&&ids.some(id=>!first[id])){const seed=1000000+run*100000+(++n),p=generateWorld(seed,field+'-D');for(const f of p.items)if(ids.includes(f.id)){first[f.id]??=n;repeat[f.id]=(repeat[f.id]??0)+1;}}
 generated.push({run,field,seedStart:1000000+run*100000+1,plots:n,first,occurrences:repeat,complete:ids.every(id=>!!first[id])});
}
if(generated.length)fs.writeFileSync(out+'/j-generation.json',JSON.stringify({version:VERSION,scope:'実generateWorld・Dエリア解放後の区画生成。回収時間は含まない。',rows:generated,summary:['R','G'].map(field=>({field,allJ:stats(generated.filter(r=>r.field===field).map(r=>r.complete?r.plots:Infinity)),individual:Object.fromEntries(treasures.filter(t=>t.category===field&&t.rarity==='J').map(t=>[t.id,stats(generated.filter(r=>r.field===field).map(r=>r.first[t.id]??Infinity))]))}))},null,2)+'\n');
console.log('J generation done');
// Catalog milestones below measure generation coverage, not successful collection.
const coverage=[];
for(let run=0;run<(process.argv.includes('--routes-only')?0:3);run++){const found=new Set<string>(),milestones:Record<string,number>={};for(let n=1;n<=10000;n++){const a=areas[(n-1)%areas.length].id,p=generateWorld(5000000+run*100000+n,a);p.items.forEach(f=>found.add(f.id));for(const k of [290,295,299,300])if(found.size>=k)milestones[k]??=n;if(found.size===300)break;}coverage.push({run,seedBase:5000000+run*100000,milestones,found:found.size,missing:treasures.filter(t=>!found.has(t.id)).map(t=>t.id)});console.log('coverage',run,found.size);}
if(coverage.length)fs.writeFileSync(out+'/coverage.json',JSON.stringify({scope:'全12エリア解放後を仮定した自然生成カバレッジ。取得・解放時間を除外し図鑑到達時間とは呼ばない。',rows:coverage,summary:Object.fromEntries([290,295,299,300].map(k=>[k,stats(coverage.map(r=>r.milestones[k]??Infinity))]))},null,2)+'\n');
console.log('coverage done');
function route(seed:number,policy:string){const s=createState(seed),log:any[]=[],trace:any[]=[],visited=new Set<string>(),unlocks:Record<string,number>={};let serial=0,point=0,ops=0,failures=0,fieldRounds=0,machineAt:number|null=null,lineAt:number|null=null,upgradeAt:number|null=null,earnedAt=0;
 const advance=(dt:number,idle=true)=>{automationTick(s,dt);lineTick(s,dt);goldTick(s,dt);tick(s,dt,idle);};
 const act=(name:string,fn:()=>unknown,dt:number,idle=true)=>{ops++;fn();advance(dt,idle);};
 const move=(area:string)=>{if(!areaUnlocked(s,area))throw Error('locked '+area);act('move',()=>addPlot(s,seed*100000+(++serial),false,area),4);visited.add(area);point=0;fieldRounds++;};
 const purchase=(id:string)=>{if(buy(s,id)){log.push({time:s.playTime,id,fn:s.currentFN,earned:s.totalEarnedFN});advance(2);ops++;return true;}return false;};
 const horizon=43200;let loops=0;
 while(s.playTime<horizon&&loops++<150000){
  for(const f of stored(s))act('wash',()=>reward(s,f.uid),1.4);
  refresh(s);for(const a of areas)if(areaUnlocked(s,a.id))unlocks[a.id]??=s.playTime;
  if(trace.length<=s.playTime/600)trace.push({time:s.playTime,fn:s.currentFN,earned:s.totalEarnedFN,types:Object.keys(s.discoveredTreasures).length,area:plot(s).areaId,ops});
  const buying=policy==='beginner'?['B101','B104','B105','R101','R106','R104','R110','R201','R206','G101','G103','G102','G110']:policy==='collection'?['B101','B104','R101','R106','R104','R110','R201','R206','G101','G103','G102','G110','B105']:['B101','B104','R101','R104','R110',...(machineAt?['R106','R201','R206','G101','G103','G102','G110']:[])];
  for(const id of buying)if(!s.ownedTools.includes(id)&&s.unlockedTools.includes(id)){if(policy==='equipment'&&s.ownedTools.includes('R110')&&!machineAt)break;purchase(id);break;}
  if(!machineAt&&purchaseMachine(s,'R301')){machineAt=s.playTime;earnedAt=s.totalEarnedFN;log.push({time:machineAt,id:'R301',fn:s.currentFN,earned:earnedAt});}
  if(machineAt&&!lineAt){const r=createLine(s,'R');if(s.lines?.R){lineAt=s.playTime;s.lines.R.primary=s.ownedTools.includes('R201')?'R201':'R104';s.lines.R.tools=['R104','R110',...(s.ownedTools.includes('R206')?['R206']:[])];setLineRunning(s,'R',true);log.push({time:lineAt,id:'line-R',fn:s.currentFN});}}
  if(lineAt&&!upgradeAt){const f=Object.values(ensureFacilities(s)).find(f=>f.id==='R301');if(f&&upgradeFacility(s,f.instanceId!).ok){upgradeAt=s.playTime;log.push({time:upgradeAt,id:'upgrade-R',fn:s.currentFN});}}
  if(s.playerStats.stamina<8){advance(16);continue;}
  const area=plot(s).areaId??'B-A';
  if(area[0]==='B'){
   if(areaUnlocked(s,'R-A')&&(policy!=='collection'||point>=221)){move('R-A');continue;}
   const visible=plot(s).items.find(f=>f.state==='buried'&&exposure(plot(s),f)>=.55);if(visible){act('recover',()=>recover(s,visible.uid,s.ownedTools.includes('B101')?'B101':'hand'),.45);continue;}
   if(s.sandBatches.some(b=>!b.processed&&b.items.length)){act('sort',()=>sortSand(s,s.ownedTools.includes('B104')?'sieve':'hand'),.6);continue;}
   const id=s.ownedTools.includes('B101')?'B101':'hand',x=point===0&&serial===0?30:15+point%17*20,y=point===0&&serial===0?150:15+Math.floor(point/17)%13*20;
   act('dig',()=>{for(let step=0;step<30;step++)digForTime(s,id,x,y,.1);},3,false);point++;if(point>=221)move(policy==='collection'&&areaUnlocked(s,'R-A')?'R-A':'B-A');
  }else if(area[0]==='R'){
   if(lineAt){const target=plot(s).items.find(f=>f.state==='buried'&&!f.automationJob);if(target){act('register',()=>assignMaterial(s,'R',target.uid),.6);if(target.automationJob)continue;}if(s.automation?.jobs.some(j=>j.state==='working'||j.state==='queued')){advance(.5);continue;}}
   const f=plot(s).items.filter(f=>f.state==='buried'&&!f.automationJob)[point++];
   if(f){act('inspect',()=>{},2);const candidates=['R201','R104','R106','R101','hand'].filter(id=>id==='hand'||s.ownedTools.includes(id));for(const id of candidates){s.equippedTools=[id,...['R104','R110','R206'].filter(x=>x!==id&&s.ownedTools.includes(x))].slice(0,4);let ok=false;act('start',()=>{ok=riverStart(s,id,f.x,f.y,riverCapabilities(s,id).rope).ok;},.5);if(!ok){failures++;continue;}for(let i=0;i<120&&s.riverSession?.uid;i++)act('pull',()=>riverPull(s,70),.75,false);if(String(f.state)==='stored')break;} }
   else {const open=areas.filter(a=>areaUnlocked(s,a.id));let next=policy==='collection'?open[fieldRounds%open.length].id:policy==='beginner'&&fieldRounds%4===0&&areaUnlocked(s,'G-A')?'G-A':s.ownedTools.includes('R206')&&areaUnlocked(s,'R-D')?'R-D':s.ownedTools.includes('R104')&&areaUnlocked(s,'R-B')?'R-B':'R-A';move(next);}
  }else{
   const b=s.gravelBatches?.find(b=>!b.automationJob&&(s.ownedTools.includes('G102')?b.processed<b.amount:b.handProcessed<b.amount));if(b){for(const f of availableGrains(s,b))act('pick',()=>collectGrain(s,b.id,f.uid,s.ownedTools.includes('G110')?'G110':'hand'),.45);if(s.ownedTools.includes('G102')){if(!s.goldWork)act('load',()=>beginGoldWork(s,b.id,b.screened<b.amount&&s.ownedTools.includes('G103')?'G103':'G102'),1);if(s.goldWork)act('shake',()=>goldMotion(s,24,.6),.6,false);}else act('sort',()=>handSortGravel(s,b),1.6);}
   else {for(const batch of s.gravelBatches??[])for(const f of availableGrains(s,batch))act('pick',()=>collectGrain(s,batch.id,f.uid,s.ownedTools.includes('G110')?'G110':'hand'),.45);const site=plot(s).goldSites?.find(x=>x.collected<x.total);if(site)act('gather',()=>collectGravel(s,s.ownedTools.includes('G101')?'G101':'hand',site.x,site.y,24),1.2,false);else move(areaUnlocked(s,'R-B')?'R-B':'R-A');}
  }
  if(machineAt&&upgradeAt&&s.playTime-machineAt>=1800)break;
 }
 return {seed,policy,seconds:s.playTime,ops,failures,earned:s.totalEarnedFN,fn:s.currentFN,types:Object.keys(s.discoveredTreasures).length,unlocks,visited:[...visited],purchases:log,machineAt,lineAt,upgradeAt,postMachineEarned:machineAt?s.totalEarnedFN-earnedAt:null,postMachineSeconds:machineAt?s.playTime-machineAt:null,trace,reason:machineAt?'設備到達。設備処理効率は別比較が必要':loops>=150000?'モデル反復上限':'時間上限。財布・前提道具・未解放をログで区別',normalBuild:true};
}
const onlyCollection=process.argv.includes('--collection-only'),routes:any[]=onlyCollection?JSON.parse(fs.readFileSync(out+'/routes.json','utf8')).filter((r:any)=>r.policy!=='collection'):[];if(!process.argv.includes('--coverage-only'))for(let seed=4101;seed<=4103;seed++)for(const policy of onlyCollection?['collection']:['beginner','efficient','collection','equipment']){const r=route(seed,policy);routes.push(r);fs.writeFileSync(out+'/routes.json',JSON.stringify(routes,null,2)+'\n');console.log(policy,seed,r.seconds,r.machineAt,r.earned);}
