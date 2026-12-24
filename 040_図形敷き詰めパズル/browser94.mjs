import {preview} from 'vite'
import fs from 'node:fs'
import {chromium,webkit} from 'playwright-core'
import assert from 'node:assert/strict'
import {grow} from './src/dualGenerate.ts'
import {exact} from './src/dual.ts'
const root='results/v100/lab/',bank=JSON.parse(fs.readFileSync('dist/dual94.json')).bank
const server=await preview({preview:{host:'127.0.0.1',port:4274}})
fs.mkdirSync(root+'examples',{recursive:true});const results=[],reps=[0,1,10,11,12,18,30,34,40,41]
try{
for(const engine of [chromium,webkit]){
 const browser=await engine.launch(engine===chromium?{channel:'chrome'}:{})
 const e=engine.name()
 const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
 const errors=[]
 p.on('pageerror',err=>{errors.push(err.message);console.log(err.message)})
 p.setDefaultTimeout(20000)
 try{
 const url=server.resolvedUrls.local[0],at=Date.now()
 await p.goto(url);await p.waitForSelector('#start',{timeout:6500})
 const boot=Date.now()-at
 console.log(e,'start',boot)
 await p.goto(url+'?lab');await p.click('#tab14')
 const wait=()=>p.waitForFunction(()=>document.querySelector('#dStatus')?.textContent.includes('一致'))
 await wait()
 const click=id=>p.click('#d'+id)
 const snap=async(i,s)=>p.locator('#dView').screenshot({path:root+'examples/'+e+'-'+bank[i].id+'-'+s+'.png'})
 for(const i of (engine===chromium?reps:[0,11,34])){
 await p.selectOption('#dBank',String(i));await click('Load');await wait()
 assert((await p.innerText('#dInfo')).includes(bank[i].id))
 await snap(i,'open');await click('Answer');await snap(i,'answer')
 }
 await click('Next');assert.match(await p.innerText('#dMsg'),/M[1-6]/)
 await click('Prev');await click('Reset')
 const puzzle=bank[engine===chromium?41:34]
 for(const r of puzzle.solution){
 for(const c of r.cells)await p.tap('#dBoard button[data-cell="'+c+'"]')
 await click('Put')
 }
 assert.equal(await p.innerText('#dMsg'),'COMPLETE')
 await click('Undo');await click('Reset')
 await p.locator('#dualLab details summary').first().click()
 const sample=bank[0]
 const pieces=sample.pieces.map(t=>({...t,count:2}))
 for(const [i,t] of pieces.entries()){
 const k=i?'B':'A';await p.selectOption('#d'+k,String(t.shapeId));await p.fill('#dn'+k,'2')
 }
 let seed=1
 while(exact(grow(pieces,seed,1)).status!=='MULTIPLE')seed++
 await p.selectOption('#dMode','1');await p.fill('#dSeed',String(seed));await click('Gen')
 await p.waitForFunction(()=>document.querySelector('#dStatus').textContent.startsWith('MULTIPLE'))
 await click('Alt');assert.equal(await p.innerText('#dMsg'),'別解')
 for(let m=2;m<=6;m++){
 await p.selectOption('#dMode',String(m));await click('Gen')
 await p.waitForFunction(()=>/nodes/.test(document.querySelector('#dStatus').textContent))
 assert((await p.innerText('#dInfo')).includes('D'+m))
 }
 for(const id of ['Json','Csv']){
 const [d]=await Promise.all([p.waitForEvent('download'),click(id)])
 assert.equal(await d.failure(),null)
 }
 assert.deepEqual(errors,[])
 results.push({engine:e,boot,reps:engine===chromium?reps:[0,11,34],manual:puzzle.id,methods:6,alternate:true,downloads:2})
 fs.writeFileSync(root+'browser.json',JSON.stringify(results))
 console.log(e,'dual OK')
 }catch(err){console.log(await p.locator('body').innerText().then(t=>t.slice(0,600)));await p.screenshot({path:root+e+'-error.png'});throw err}
 finally{await browser.close()}
}
}finally{server.httpServer.close()}
