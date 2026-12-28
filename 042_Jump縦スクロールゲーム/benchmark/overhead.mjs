import {chromium} from "playwright"
import {pathToFileURL} from "node:url"
import {writeFileSync} from "node:fs"
const b=await chromium.launch()
const rows=[]
try{
 for(const v of ["051","052"]){
 const p=await b.newPage({viewport:{width:1280,height:900}})
 await p.addInitScript(()=>{
 const raw=requestAnimationFrame.bind(window)
 window.durations=[]
 window.requestAnimationFrame=f=>raw(t=>{const a=performance.now();f(t);window.durations.push(performance.now()-a)})
 })
 await p.goto(pathToFileURL(v==='051'?'benchmark/051/index.html':'index.html').href)
 await p.click('#lab');await p.selectOption('#quality','1',{force:true});await p.click('#cpu')
 const cd=await p.context().newCDPSession(p);await cd.send("Performance.enable")
 const cpu=async()=>(await cd.send('Performance.getMetrics')).metrics.find(x=>x.name==='TaskDuration').value
 for(const mode of v==='051'?['base','deep','restored']:['base','profile','profile','base']){
 const base=await cpu()
 const row=await p.evaluate(async mode=>{
 const bench=document.querySelector('#bench')
 bench.dataset.active='1'
 if(mode==='deep'||mode==='restored'){
 const ctx=document.querySelector("canvas").getContext('2d')
 for(let i=0;i<90000;i++){
 if(mode==='deep'){ctx.save();ctx.lineWidth=1+i%2}
 else ctx.restore()
 }}
 document.querySelector("#reset").click()
 if(mode==="profile")window.perfTest(mode)
 window.durations=[]
 const start=performance.now()
 const samples=[]
 await new Promise(done=>{
 function tick(){samples.push(bench.dataset.sample.split(',').map(Number));if(performance.now()-start<5500)requestAnimationFrame(tick);else done()}
 requestAnimationFrame(tick)
 })
 const avg=a=>a.reduce((n,v)=>n+v,0)/a.length
 return {mode,n:samples.length,height:samples.at(-1).at(-1),update:avg(samples.map(s=>s[1])),draw:avg(samples.map(s=>s[2])),callback:avg(window.durations.filter((v,i)=>i%2===0)),bothCallbacks:window.durations.reduce((s,v)=>s+v,0)/samples.length}
 },mode)
 rows.push({v,...row,task:await cpu()-base})
 console.log(rows.at(-1))
 }
 await p.close()
 }
 writeFileSync("benchmark/overhead.json",JSON.stringify(rows,null,2))
}finally{await b.close()}