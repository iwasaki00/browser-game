import {readFileSync,writeFileSync} from "node:fs"
import assert from "node:assert/strict"
const read=p=>JSON.parse(readFileSync("benchmark/"+p+".json","utf8"))
const round=(v,n=3)=>+v.toFixed(n)
const sum=(a,fn)=>a.reduce((n,r)=>n+fn(r),0)
const measurements=["051","052"].map(rev=>{
const d=read(rev+"-chromium-base-600")
assert(d.rows.length===10&&d.gcEnd&&!d.errors.length)
let prev=0
const rows=d.rows.map((r,i)=>{
const task=r.cpu.find(x=>x.name==="TaskDuration").value
const row={version:rev==="051"?"v0.5.1":"v0.5.2",minute:i+1,height:parseInt(r.height),fps:r.fps,p50:r.p50,p95:r.p95,p99:r.p99,slow:r.slow,ms:r.ms,balance:r.balance,heap:round(r.heap/1e6),task:round(task-prev),live:r.live,peak:r.peak,total:r.total,pending:r.max,frames:r.n,durationMs:round(r.dt)}
prev=task;return row})
const first=rows[0].fps,last=rows[9].fps,avg=round(sum(d.rows,r=>r.n)*1000/sum(d.rows,r=>r.dt)),loss=round(100*(first-last)/first)
return {version:rows[0].version,first,last,avg,loss,pass:avg>=55&&last>=55&&loss<=5,gcStart:round(d.gcStart/1e6),gcEnd:round(d.gcEnd/1e6),totalTask:round(prev),rows}
})
const iso=read("isolate")
assert(iso.trace&&!iso.errors.length)
const tests=iso.tests.map(x=>({condition:x.key,ms:round(x.duration),fps:round(x.fps),p95:round(x.p95),height:x.height,world:x.current?.world,steps:x.stats?.steps,heldPeak:x.stats?.peak,meanJS:x.stats?round(x.stats.total/x.stats.frames):null,costsPerFrame:x.stats?Object.fromEntries(Object.entries(x.stats.costs).map(([k,v])=>[k,round(v/x.stats.frames,5)])):null,status:x.status,hostBusyPct:round(100*x.hostBusy,1),browserCpuSeconds:round(sum(x.processCPUSeconds,v=>v[1]))}))
const phases=read("phases")
const intervals=phases.map((r,i)=>({minute:i+1,world:r.current.world,height:r.height,peak:r.stats.peak,perFrame:Object.fromEntries(Object.entries(r.stats.costs).map(([k,v])=>[k,round((v-(phases[i-1]?.stats.costs[k]||0))/900,4)]))}))
const cpu=read("physics").map(x=>({policy:x.name,steps:x.n,usPerStep:round(sum(x.live,r=>r.costs.cpu)*1000/x.n),scansPerStep:round(sum(x.live,r=>r.candidates)/x.n),predictionsPerStep:round(sum(x.live,r=>r.predictions)/x.n)}))
const result={environment:{browser:"Chromium 148.0.7778.96",os:"Windows 10.0.26300",viewport:[1280,900],canvas:[360,680],dpr:1,quality:"STANDARD",seed:42,policy:0},measurements,tests,syntheticIntervals:intervals,cpu}
writeFileSync("BENCHMARK_RESULTS.json",JSON.stringify(result,null,2)+"\n")
writeFileSync("benchmark/measurements.js","const runs = "+JSON.stringify(measurements,null,2)+";\n")
const rows=measurements.flatMap(m=>m.rows)
writeFileSync("BENCHMARK_RESULTS.csv",[Object.keys(rows[0]),...rows.map(Object.values)].map(x=>x.join(",")).join("\r\n")+"\r\n")
const table=(head,rows)=>[head,head.map(()=>"---"),...rows].map(a=>"|"+a.join("|")+"|").join("\n")
const sections=[
"# 計測表　v0.5.2",
"[操作できるグラフ](index.html) ・ [条件と解釈](../PERFORMANCE_REPORT.md) ・ [JSON](../BENCHMARK_RESULTS.json) ・ [CSV](../BENCHMARK_RESULTS.csv)",
"## 10分連続・画質STANDARD",
table(["版","最初","全体平均","最後","低下率 %","最終P95/P99 ms","最終未復元","GC後 開始→終了 MB","TaskDuration 秒","FPS目標"],measurements.map(m=>[m.version,m.first,m.avg,m.last,m.loss,m.rows[9].p95+" / "+m.rows[9].p99,m.rows[9].balance,m.gcStart+" → "+m.gcEnd,m.totalTask,m.pass?"達成":"未達"])),
table(["版","分","m","FPS","P50","P95","P99","25ms超","JS ms/回","タスク秒","未復元","ヒープMB","発音中/最大"],rows.map(r=>[r.version,r.minute,r.height,r.fps,r.p50,r.p95,r.p99,r.slow,r.ms,r.task,r.balance,r.heap,r.live+"/"+r.peak])),
"## 条件別の短時間試験",
"表のJS時間は区間計測の合計を描画数で割った値。監視と画面更新の一部を含まない。ホスト使用率はOSの論理CPU時間差から、ブラウザCPU秒はCDPのプロセス別CPU時間差から算出。条件を同時に走らせた冒険の影響を受ける。再生一致は終了時要約の比較。",
table(["条件","秒","到達m","世界ID","FPS","P95 ms","JS ms/回","保持最大","ホスト %","ブラウザCPU秒","照合"],tests.map(t=>[t.condition,round(t.ms/1000,2),t.height??"—",t.world??"—",t.fps,t.p95,t.meanJS??"—",t.heldPeak??"—",t.hostBusyPct,t.browserCpuSeconds,t.status||"—"])),
"## 描画と更新の内訳",
"人工時計で進めた描画1回あたりの実測ms。1描画に8物理更新。1、5、10分目を抜粋。GPU完了や実時間のFPS比較には使えない。音は停止し、記録の書き込みは別試験。",
table(["区間","1分目","5分目","10分目"],Object.keys(intervals[0].perFrame).map(k=>[k,...[0,4,9].map(i=>intervals[i].perFrame[k])])),
"## 探索CPU",
"Node.jsで物理1ステップ当たり。方針によってルートとステップ数が異なるため、ランキングには用いない。",
table(["方針","ステップ","判断 μs","走査枚数","予測候補数"],cpu.map(c=>Object.values(c)))
]
writeFileSync("benchmark/tables.md",sections.join("\n\n")+"\n")
console.log(sections[3])
