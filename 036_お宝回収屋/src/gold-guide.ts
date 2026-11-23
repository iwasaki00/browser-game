import type {State} from './engine';
import type {GravelBatch} from './gold';
import {availableGrains,goldFinds} from './gold';
import {goldProcessing,goldScreen} from './field-tools';

export const GOLD_GUIDE_STEPS=['gather','screen','separate','recover'] as const;
export type GoldGuideStep=typeof GOLD_GUIDE_STEPS[number];
export interface GoldGuideState {version:1;dismissed:boolean;seen:GoldGuideStep[];}
export interface GoldGuidePrompt {step:GoldGuideStep;title:string;text:string;missing:string;}

const unique=<T>(values:T[])=>[...new Set(values)];
const owns=(s:State,predicate:(id:string)=>boolean)=>s.ownedTools.some(predicate);
const storedGold=(s:State)=>[...s.explorationAreas.flatMap(p=>p.items),...s.retainedFinds].some(f=>f.id.startsWith('G')&&f.state==='stored');

function inferredSeen(s:State):GoldGuideStep[]{
 const batches=s.gravelBatches??[],seen:GoldGuideStep[]=[];
 if(batches.length)seen.push('gather');
 if(batches.some(b=>b.screened>0))seen.push('screen');
 if(batches.some(b=>b.processed>0))seen.push('separate');
 if(Object.keys(s.discoveredTreasures).some(id=>id.startsWith('G')))seen.push('recover');
 return seen;
}

export function ensureGoldGuide(s:State):GoldGuideState {
 if(!s.goldGuide)s.goldGuide={version:1,dismissed:false,seen:inferredSeen(s)};
 syncGoldGuide(s);
 return s.goldGuide;
}

export function syncGoldGuide(s:State){
 if(!s.goldGuide)return;
 s.goldGuide.seen=unique([...s.goldGuide.seen,...inferredSeen(s)]).filter((x):x is GoldGuideStep=>GOLD_GUIDE_STEPS.includes(x as GoldGuideStep));
}

export function acknowledgeGoldGuide(s:State,step:GoldGuideStep){const g=ensureGoldGuide(s);if(!g.seen.includes(step))g.seen.push(step);}
export function setGoldGuideVisible(s:State,visible:boolean){ensureGoldGuide(s).dismissed=!visible;}

function activeBatch(s:State,batch?:GravelBatch){return batch??s.gravelBatches?.find(b=>b.id===s.goldWork?.batchId)??s.gravelBatches?.find(b=>!b.automationJob&&(b.processed<b.amount||availableGrains(s,b).length>0));}

export function goldGuidePrompt(s:State,batch?:GravelBatch,review=false):GoldGuidePrompt|undefined {
 const guide=ensureGoldGuide(s);if(guide.dismissed)return undefined;
 const b=activeBatch(s,batch),grains=b?availableGrains(s,b):[],unseen=(step:GoldGuideStep)=>review||!guide.seen.includes(step);
 if(!b&&unseen('gather'))return {step:'gather',title:'1. 砂利を採取',text:'採取地点の輪を、素手または砂利用の道具で押し続けるか、なぞります。',missing:''};
 if(b&&b.screened<b.amount&&unseen('screen')){
  const hasScreen=owns(s,goldScreen);
  return {step:'screen',title:'2. 粒径を選別',text:'選別台で手選別するか、ふるいで大石を除きます。ふるいは任意ですが、後の皿作業が軽くなります。',missing:hasScreen?'':'ふるいは未所持です。手選別でも先へ進めます。'};
 }
 if(b&&b.processed<b.amount&&unseen('separate')){
  const hasProcessing=owns(s,goldProcessing);
  return {step:'separate',title:'3. 比重を選別',text:'パンニング皿で揺らすか、スルースへ投入します。どちらも既存の処理性能で選別します。',missing:hasProcessing?'':'パンニング皿またはスルースなど、比重選別用の道具が必要です。'};
 }
 if((grains.length>0||storedGold(s))&&unseen('recover')){
  const hasPrecision=owns(s,id=>['G104','G110','G204'].includes(id));
  return {step:'recover',title:'4. 回収・洗浄',text:grains.length?'見えている粒をピンセットや吸引瓶で回収し、洗浄して正式登録します。':'回収品は洗浄すると正式登録されます。',missing:grains.length&&!hasPrecision?'精密回収用のピンセットまたは吸引瓶が必要です。':''};
 }
 return undefined;
}

export function validateGoldGuide(s:State){
 const g=s.goldGuide;if(g===undefined)return;
 if(!g||g.version!==1||typeof g.dismissed!=='boolean'||!Array.isArray(g.seen)||g.seen.length>4||new Set(g.seen).size!==g.seen.length||g.seen.some(x=>!GOLD_GUIDE_STEPS.includes(x)))throw Error('河原ガイドの保存が不正です');
}

export function resetGoldGuideForDebug(s:State,seen=false){s.goldGuide={version:1,dismissed:seen,seen:seen?[...GOLD_GUIDE_STEPS]:[]};}
