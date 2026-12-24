import {chromium} from 'playwright-core'
import {preview} from 'vite'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {category,group,generateDual} from './src/dualPlay.ts'
import {challenge,journey} from './src/journey.ts'
const root='results/v100/', read=f=>JSON.parse(fs.readFileSync('dist/'+f+'.json'))
const bank=[...read('set'),...read('mini'),...read('dual95')].map((a,i)=>({...a,number:i+1}))
assert.equal(journey(bank).flat().length,130)
for(const [n,size] of [[0,250],[-1,70],[-2,200],[1,115],[10,50],[11,10],[12,20],[13,10],[14,10]])assert.equal(bank.filter(a=>category(a,n)).length,size)
assert.equal(generateDual(read('dual94'),11,'EXPERT',new Set(),123),null)
for(let i=0;i<=6;i++){
 const a=challenge(bank,i,[])
 if([2,3,4].includes(i))assert(a.every(v=>!v.dual))
 assert.equal(new Set(a.map(v=>v.id)).size,a.length)
 console.log(i,a.length,a.filter(v=>v.dual).length)
}
const server=await preview({preview:{port:4498,host:'127.0.0.1'}}),b=await chromium.launch({channel:'chrome'})
const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
const click=id=>p.click('#'+id),state=()=>p.evaluate(()=>JSON.parse(localStorage['sb4-current']))
p.setDefaultTimeout(18000)
const errors=[]
p.on('pageerror',e=>errors.push(e.message))
p.on('dialog',d=>d.accept())
try{
 await p.goto(server.resolvedUrls.local[0]);await p.waitForSelector('#start')
 await p.evaluate(()=>{localStorage.setItem('sb95-intro','true');localStorage.setItem('sb4-mode','1')})
 await p.reload()
 await click('recommend')
 await p.selectOption('#pick',{index:8})
 await click('stage0');await p.waitForSelector('#confirm')
 const {a}=await state();assert(a.dual)
 await click('star');await click('home');await click('favorites')
 await click('p0');await p.waitForSelector('#surface');assert.equal((await state()).a.id,a.id)
 await click('home')
 await click('settings');await click('cat3')
 const [dl]=await Promise.all([p.waitForEvent('download'),click('export6')])
 const data=fs.readFileSync(await dl.path(),'utf8').trim().split('\n').map(s=>JSON.parse(s))
 assert.equal(data.length,250)
 const saved=data.find(t=>t.id===a.id)
 assert(saved.favorite)
 const restore=async v=>{
 await p.setInputFiles('#restore6',{name:'dual.jsonl',mimeType:'application/x-ndjson',buffer:Buffer.from(JSON.stringify(v)+'\n')})
 await p.waitForFunction(()=>!document.querySelector('#restore6').disabled)
 return p.innerText('#feedback6')
 }
 assert.match(await restore(saved),/照合 1/)
 assert.match(await restore({...saved,count:saved.count+1}),/復元中止/)
 console.log('DUAL recommendation, favorite, backup, restore and invalid count OK')
 await click('home')
 const out=[]
 for(const n of [11,12,13,14])for(let i=0;i<3;i++){
 await click('infinite')
 const old=await p.waitForSelector('#baseSize')
 await p.selectOption('#baseSize',String(n));await old.waitForElementState('hidden')
 await click('g'+i)
 await p.waitForSelector('#surface,#retry')
 if(await p.locator('#retry').count()){out.push({n,i,status:'retry'});await click('home');continue}
 const g=await state()
 assert.equal(group(g.a.dual),n)
 assert.equal(g.a.grade,['BEGINNER','EASY','NORMAL'][i])
 out.push({n,i,status:g.s.source})
 await click('home')
 }
 await p.evaluate(()=>{const W=window.Worker;window.Worker=class extends W{postMessage(data){if(data.band){this.onmessage({data:null});return}super.postMessage(data)}}})
 await click('infinite')
 const old=await p.waitForSelector('#baseSize')
 await p.selectOption('#baseSize','12');await old.waitForElementState('hidden')
 await click('g1');await p.waitForSelector('#surface')
 const g=await state()
 assert.equal(g.s.source,'FALLBACK');assert.equal(group(g.a.dual),12);assert.equal(g.a.grade,'EASY')
 assert.deepEqual(errors,[])
 fs.writeFileSync(root+'conditions.json',JSON.stringify(out))
 console.log('12 conditions, forced fallback OK')
}finally{await b.close();server.httpServer.close()}
