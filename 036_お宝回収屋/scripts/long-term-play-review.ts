import {writeFileSync} from 'node:fs';
import {VERSION,areas,treasures,tools,weights} from '../src/data';
import {firstThirty,uxPolicies} from '../src/dev-ux-model';
import {worldBenchmark} from '../src/dev-world-model';
import {advancedBenchmark} from '../src/dev-advanced-model';
import {auditTreasures} from '../src/dev-reachability';
import {eligibleTreasures} from '../src/world-generation';
import {rng} from '../src/engine';

type Field='B'|'R'|'G';
const fields:Field[]=['B','R','G'];
const mean=(xs:number[])=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
const percentile=(xs:number[],p:number)=>{if(!xs.length)return null;const a=[...xs].sort((x,y)=>x-y);return a[Math.min(a.length-1,Math.floor((a.length-1)*p))];};
const stats=(xs:number[])=>({mean:mean(xs),min:xs.length?Math.min(...xs):null,p50:percentile(xs,.5),p95:percentile(xs,.95),max:xs.length?Math.max(...xs):null});

// A draw model is intentionally separated from real play time. It models only the
// currently shipped rarity bucket and area candidate rules.
function drawProbability(id:string,area:string){
 const item=treasures.find(t=>t.id===id);if(!item)return 0;
 const candidates=eligibleTreasures(area).filter(t=>area[0]==='B'||t.rarity!=='J');
 if(!candidates.some(t=>t.id===id))return 0;
 const groups=[...new Set(candidates.map(t=>t.rarity))];
 const denom=groups.reduce((n,k)=>n+weights[k],0);
 return weights[item.rarity]/denom/candidates.filter(t=>t.rarity===item.rarity).length;
}
function bestDraw(id:string){
 const item=treasures.find(t=>t.id===id)!;
 if(item.category!=='B'&&item.rarity==='J'){
  const area=`${item.category}-D`,n=eligibleTreasures(area).filter(t=>t.rarity==='J').length;
  return {area,probability:n?.002/n:0,unit:'generatedPlot',expectedAttempts:n?500*n:Infinity};
 }
 const options=areas.filter(a=>a.id[0]===item.category).map(a=>({area:a.id,probability:drawProbability(id,a.id)})).sort((a,b)=>b.probability-a.probability);
 return {...options[0],unit:'eligibleDraw',expectedAttempts:options[0]?.probability?1/options[0].probability:Infinity};
}

const geometric=(random:()=>number,p:number)=>p>0?Math.ceil(Math.log(Math.max(Number.EPSILON,1-random()))/Math.log(1-p)):Infinity;
// Independent best-area waiting maxima are a tail proxy, not a completion bound.
// Generation slots and correlations are omitted; consult the review limitations.
function collectionTail(field:Field,seed:number){
 const random=rng(seed),regular=treasures.filter(t=>t.category===field&&(field==='B'||t.rarity!=='J')).map(t=>({id:t.id,wait:geometric(random,bestDraw(t.id).probability)}));
 const jackpots=field==='B'?[]:treasures.filter(t=>t.category===field&&t.rarity==='J').map(t=>({id:t.id,wait:geometric(random,bestDraw(t.id).probability)}));
 return {regularDraws:Math.max(...regular.map(x=>x.wait)),regularLast:regular.sort((a,b)=>b.wait-a.wait)[0]?.id??'',jackpotPlots:jackpots.length?Math.max(...jackpots.map(x=>x.wait)):0,jackpotLast:jackpots.sort((a,b)=>b.wait-a.wait)[0]?.id??'',complete:regular.every(x=>Number.isFinite(x.wait))&&jackpots.every(x=>Number.isFinite(x.wait))};
}

const earlyRows=[] as ReturnType<typeof firstThirty>[];
for(let seed=9400;seed<9500;seed++)for(const policy of uxPolicies)earlyRows.push(firstThirty(seed,policy,1800));
const earlySummary=uxPolicies.map(policy=>{const rows=earlyRows.filter(r=>r.policy===policy);const event=(id:string)=>rows.map(r=>r.events.find(e=>e.id===id)?.time).filter((x):x is number=>Number.isFinite(x));return {policy,runs:rows.length,operations:stats(rows.map(r=>r.operations)),earnedFN:stats(rows.map(r=>r.earned)),fnPerMinute:stats(rows.map(r=>r.fnPerMinute)),registeredCount:stats(rows.map(r=>r.finds)),firstFindSeconds:stats(event('find')),firstWashSeconds:stats(event('wash')),firstPurchaseSeconds:stats(event('purchase')),firstAreaSeconds:stats(event('area')),failedAttempts:stats(rows.map(r=>r.failedAttempts)),stopped:rows.filter(r=>r.progressStopped).length};});

const extendedRows=[] as ReturnType<typeof firstThirty>[];
for(let seed=9500;seed<9505;seed++)for(const policy of uxPolicies)extendedRows.push(firstThirty(seed,policy,21600));
const extendedSummary=uxPolicies.map(policy=>{const rows=extendedRows.filter(r=>r.policy===policy);const bought=(id:string)=>rows.map(r=>r.purchases.find(p=>p.id===id)?.time).filter((x):x is number=>Number.isFinite(x));return {policy,runs:rows.length,earnedFN:stats(rows.map(r=>r.earned)),finalFN:stats(rows.map(r=>r.fn)),operations:stats(rows.map(r=>r.operations)),registeredCount:stats(rows.map(r=>r.finds)),purchases:Object.fromEntries(['B101','B104','B105','R101','G101'].map(id=>[id,{reached:bought(id).length,timeSeconds:stats(bought(id))}])),machineReached:rows.filter(r=>r.events.some(e=>e.id==='machine')).length,stopped:rows.filter(r=>r.progressStopped).length};});

const worldRows=[] as ReturnType<typeof worldBenchmark>[];
for(let seed=9600;seed<9610;seed++)for(const field of fields)for(const area of [`${field}-A`,`${field}-D`])for(const mode of ['basic','advanced','line'] as const)worldRows.push(worldBenchmark(seed,area,mode,180));
const worldSummary=fields.flatMap(field=>['A','D'].flatMap(suffix=>['basic','advanced','line'].map(mode=>{const rows=worldRows.filter(r=>r.area===`${field}-${suffix}`&&r.mode===mode);return {field,area:`${field}-${suffix}`,mode,runs:rows.length,fnPerMinute:stats(rows.map(r=>r.fnPerMinute)),operations:stats(rows.map(r=>r.operations)),recovered:stats(rows.map(r=>r.recovered)),discoveredTypes:stats(rows.map(r=>r.discoveredTypes.length)),failures:stats(rows.map(r=>r.failures)),noIncome:rows.filter(r=>r.noIncome).length};})));

const equipmentRows=[] as ReturnType<typeof advancedBenchmark>[];
for(let seed=9700;seed<9710;seed++)for(const field of fields)for(const batches of [1,20])for(const mode of [0,1,2,3,4])equipmentRows.push(advancedBenchmark(seed,field,mode,batches));
const equipmentSummary=fields.flatMap(field=>[1,20].flatMap(batches=>[0,1,2,3,4].map(mode=>{const rows=equipmentRows.filter(r=>r.field===field&&r.batches===batches&&r.mode===mode);return {field,batches,mode,runs:rows.length,cost:mean(rows.map(r=>r.cost)),seconds:stats(rows.map(r=>r.seconds)),manualSeconds:stats(rows.map(r=>r.manualSeconds)),operations:stats(rows.map(r=>r.operations)),fnPerMinute:stats(rows.map(r=>r.fnPerMinute)),recovered:stats(rows.map(r=>r.recovered)),pending:stats(rows.map(r=>r.pending))};})));

const reachability=auditTreasures();
const tails=treasures.map(t=>({...t,best:bestDraw(t.id)})).sort((a,b)=>b.best.expectedAttempts-a.best.expectedAttempts);
const collectionRows=[] as any[];
for(let seed=9800;seed<10800;seed++)for(const field of fields)collectionRows.push({seed,field,...collectionTail(field,seed)});
const collectionSummary=fields.map(field=>{const rows=collectionRows.filter(r=>r.field===field);return {field,runs:rows.length,regularDraws:stats(rows.map(r=>r.regularDraws)),jackpotPlots:field==='B'?null:stats(rows.map(r=>r.jackpotPlots)),completed:rows.filter(r=>r.complete).length,tail:tails.filter(t=>t.category===field).slice(0,12).map(t=>({id:t.id,name:t.name,rarity:t.rarity,area:t.best.area,unit:t.best.unit,expectedAttempts:t.best.expectedAttempts}))};});

const availableTools=tools.filter(t=>t.implementationStatus==='available');
const toolFunding=availableTools.map(t=>{const field=t.category as Field;const rates=worldRows.filter(r=>r.area===`${field}-A`&&r.mode==='basic').map(r=>r.fnPerMinute);const rate=mean(rates)??0;return {id:t.id,name:t.name,field,priceFN:t.priceFN,baselineFnPerMinute:rate,linearFundingMinutes:rate>0?t.priceFN/rate:null,note:'購入前提・解放条件・先行購入を除外した線形モデル。実プレイ時間ではない'};});

const output={version:VERSION,generatedAt:new Date().toISOString(),basis:{early:'100 seeds × 4方針、30モデル分。固定操作時間で人間の実プレイ時間ではない。Jなし。',extended:'5 seeds × 4方針、6モデル時間。通常の購入・解放ロジック。Jなし。旧資産 extended-growth-v091 の1 seedとも照合する。',world:'10 seeds、各分野A/D、basic/advanced/line、180モデル秒。同一区画・設備/道具付与。既存 world-results-v070 の100 seedも参照する。',equipment:'10 seeds、同一材料1/20バッチ、手動/1台/強化/2台/2台強化。資金制約なし。既存 advanced-balance-v080 の100 seedも参照する。',collection:'1000 seeds。各品を最適エリアで狙う独立幾何分布の収集尾部モデル。R/GのJはD区画ごとの0.2%ゲートを別計算。抽選回数/生成区画数であり、同時取得を合算しない上限寄りの比較値で実プレイ時間ではない。',reachability:'現行の通常回収・洗浄・図鑑登録・二重報酬防止を各300件で実行。'},earlySummary,extendedSummary,worldSummary,equipmentSummary,toolFunding,reachability:{total:reachability.length,normal:reachability.filter(r=>!r.issues.length).length,errors:reachability.filter(r=>r.issues.length)},collectionSummary,collectionRows,rarityCounts:Object.fromEntries(['C','U','R','SR','J'].map(r=>[r,treasures.filter(t=>t.rarity===r).length])),tailItems:tails.slice(0,40).map(t=>({id:t.id,name:t.name,field:t.category,rarity:t.rarity,locations:t.locations,best:t.best})),issues:{critical:[],high:[],medium:[],low:[]}};
output.basis.collection='1000 seeds。最適候補エリアの独立幾何待ち時間の最大値。生成固有枠・品間相関を省略した比較指標で、完了回数の上限・下限や実プレイ時間ではない。R/GのJも独立近似。';
writeFileSync('docs/long-term-play-data.json',JSON.stringify(output,null,2)+'\n');
const csv=['field,runs,regular_draw_mean,regular_draw_p50,regular_draw_p95,regular_draw_max,jackpot_plot_mean,jackpot_plot_p50,jackpot_plot_p95,jackpot_plot_max,completed',...collectionSummary.map(r=>[r.field,r.runs,r.regularDraws.mean,r.regularDraws.p50,r.regularDraws.p95,r.regularDraws.max,r.jackpotPlots?.mean??'',r.jackpotPlots?.p50??'',r.jackpotPlots?.p95??'',r.jackpotPlots?.max??'',r.completed].join(','))].join('\n')+'\n';
writeFileSync('docs/long-term-collection-summary.csv',csv);
writeFileSync('docs/long-term-collection-tail.csv','id,name,field,rarity,best_area,unit,expected_attempts\n'+tails.map(t=>[t.id,`"${t.name.replaceAll('"','""')}"`,t.category,t.rarity,t.best.area,t.best.unit,t.best.expectedAttempts].join(',')).join('\n')+'\n');
console.log(JSON.stringify({version:VERSION,early:earlySummary.map(x=>({policy:x.policy,firstPurchase:x.firstPurchaseSeconds.p50,fnPerMinute:x.fnPerMinute.mean})),extended:extendedSummary.map(x=>({policy:x.policy,earned:x.earnedFN.mean,machineReached:x.machineReached})),reachability:output.reachability,collection:collectionSummary.map(x=>({field:x.field,drawP50:x.regularDraws.p50,jackpotPlotP50:x.jackpotPlots?.p50,completed:x.completed}))},null,2));
