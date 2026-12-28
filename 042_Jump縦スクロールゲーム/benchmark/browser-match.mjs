import {chromium} from 'playwright'
import {pathToFileURL} from 'node:url'
import {writeFileSync} from 'node:fs'
import {Game} from '../src/stage.ts'
import {defaults} from '../src/physics.ts'
import assert from 'node:assert/strict'
const b=await chromium.launch()
const runs=[]
try{
for(const file of ["benchmark/051/index.html","index.html"]){
 const p=await b.newPage({viewport:{width:1280,height:900}})
 await p.addInitScript(()=>{
 window.requestAnimationFrame=fn=>{window.next=fn;return 1}
 const json=JSON.stringify
 window.captures=[]
 JSON.stringify=function(item,...args){
 if(item?.stage?.ps&&item?.a?.tick%60===0)window.captures.push([item.a.tick,item.score,item.b.y,item.b.x,item.stage.seed,item.sky.id])
 return json(item,...args)
 }
 })
 await p.goto(pathToFileURL(file).href)
 await p.evaluate(()=>{
 for(const id of ["lab","cpu","reset","mute"])document.querySelector("#"+id).click()
 const q=document.querySelector("#quality");q.value=1;q.dispatchEvent(new Event("change"))
 window.at=performance.now()+1
 })
 for(let i=0;i<10;i++)await p.evaluate(async()=>{
 for(let j=0;j<900;j++){window.next(window.at+=8000/120);if(j%40===39)await new Promise(r=>setTimeout(r,0))}
 })
 runs.push(await p.evaluate(()=>({frames:window.captures,height:document.querySelector("#score").textContent})))
 await p.close()
}
}finally{await b.close()}
const node=new Game({...defaults},42)
const comparison={matches:runs[0].frames.length,heights:runs.map(r=>r.height),firstNodeDifference:null,firstSeedDifference:null}
for(const frame of runs[0].frames){
 while(node.a.tick<frame[0]&&!node.over)node.step(node.cpu(),true)
 const actual=[node.a.tick,node.score,node.b.y,node.b.x,node.stage.seed,node.sky.id]
 if(JSON.stringify(frame)!==JSON.stringify(actual))comparison.firstNodeDifference??={frame,actual}
 if(frame[4]!==actual[4])comparison.firstSeedDifference??={frame,actual}
}
writeFileSync("benchmark/browser-match.json",JSON.stringify(comparison,null,2))
assert.equal(runs[0].frames.length,1200)
assert.deepEqual(runs[0],runs[1]);console.log(comparison)
