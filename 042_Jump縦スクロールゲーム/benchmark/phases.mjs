// CPU-side phase timing only. The artificial clock is NOT an FPS benchmark.
import {chromium} from "playwright"
import {pathToFileURL} from "node:url"
import {writeFileSync} from "node:fs"
import assert from "node:assert/strict"
const b=await chromium.launch()
try{
 const p=await b.newPage({viewport:{width:1280,height:900}})
 await p.addInitScript(()=>{window.requestAnimationFrame=fn=>{window.drawNext=fn;return 1}})
 await p.goto(pathToFileURL("index.html").href)
 await p.evaluate(()=>{
   const click=id=>document.querySelector("#"+id).click()
   click("lab");click("cpu")
   const q=document.querySelector("#quality");q.value=1;q.dispatchEvent(new Event("change"))
   click("reset");window.at=performance.now()+1
   window.perfTest("no-audio")
 })
 const rows=[]
 for(let i=0;i<10;i++){
 const d=await p.evaluate(async()=>{
 for(let n=0;n<900;n++){
 window.at+=8000/120
 window.drawNext(window.at)
 if(n%40===39)await new Promise(r=>setTimeout(r,0))
 }
 return window.perfRead()
 })
 rows.push(d)
 console.log(i,d.stats.steps,d.height,d.stats.peak)
 }
 assert.equal(rows.at(-1).stats.steps,72000)
 writeFileSync("benchmark/phases.json",JSON.stringify(rows,null,2))
}finally{await b.close()}