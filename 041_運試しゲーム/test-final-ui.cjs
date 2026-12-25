'use strict';
const assert=require('node:assert/strict');
const {launch,open,url}=require('./qa-browser.cjs');
const ids=['01','02','03','04','05','06','09'];
const key='luck.satisfaction.v1';
async function check(p){
  p.setDefaultTimeout(4500);
  assert.deepEqual(await p.locator('#cards small').allTextContents(),ids);
  assert.equal(await p.locator('#experiment').count(),0);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.tap('#sound');
  await p.tap('#cards button:first-child');
  await p.tap('#block');
  await p.waitForSelector('#outcome[data-result=miss]');
  await p.click('#watch');
  await p.waitForSelector('main[data-state=slow]');
  await p.waitForSelector('main[data-state=done]');
  await p.tap('#again');
  const block=await p.locator('#block').boundingBox();
  await p.mouse.move(block.x+block.width/2,block.y+block.height/2);
  await p.mouse.down();
  await p.mouse.move(1,block.y+block.height/2,{steps:3});
  await p.mouse.up();
  await p.waitForSelector('main[data-state=done]');
  assert(await p.evaluate(()=>!tape.success&&tape.frames[1].x<tape.frames[0].x));
  await p.tap('#again');
  const order=await p.evaluate(()=>{
    const seen=[];
    let tick;
    window.requestAnimationFrame=fn=>{tick=fn;return 1;};
    window.cancelAnimationFrame=()=>{};
    for(const pair of [[0,1000],[0,-1000],[0,1000],[0,-1640],[0,-1000],[500,-1200],[0,-650]]){
      seen.push(current.id);
      tape=Physical.launch(current.id,...pair);
      run(false);
      tick(0);tick(250);tick(9000);
      if(outcome.dataset.result!=='hit'||main.dataset.state!=='done')throw Error(current.id);
      document.querySelector('#next').click();
    }
    seen.push(current.id);
    document.querySelector('#home').click();
    return seen;
  });
  assert.deepEqual(order,[...ids,'01']);
  assert.equal(await p.getAttribute('#sound','aria-pressed'),'false');
  const row={id:'archive',game:'07',version:'v1.6.0',time:new Date().toISOString(),
    scores:[3,4,5,3],comment:'fixture',play:{mode:'BALANCED',route:'chain',time:new Date().toISOString()}};
  await p.evaluate(([schema,record])=>localStorage.setItem(schema,JSON.stringify({schema,ratings:[record]})),[key,row]);
  await p.goto(url+'lab.html');
  assert.deepEqual(await p.evaluate(()=>Array.from(document.querySelector('#game').options,o=>o.value)),ids);
  assert(!(await p.innerText('#ranking')).includes('ピタッとパズル'));
  await p.evaluate(()=>{
    document.querySelectorAll('#scores input[value="4"]').forEach(n=>n.checked=true);
    document.querySelector('#rating').requestSubmit();
  });
  const records=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).ratings,key);
  assert.deepEqual(records.find(r=>r.id==='archive'),row);
  assert(records.some(r=>r.version==='v1.7.0'&&!r.play));
  await p.goto(url+'lab.html?legacy=1');
  assert.equal(await p.locator('#game option').count(),10);
  assert((await p.innerText('#ranking')).includes('ピタッとパズル'));
  await p.goto(url+'index.html?legacy=1');
  assert.equal(await p.locator('#cards button').count(),10);
  assert.equal(await p.locator('#experiment').count(),1);
  assert.deepEqual(p.failures,[]);
}
(async()=>{
  for(const engine of ['chromium','webkit']){
    const browser=await launch(engine);
    try{
      for(const size of [[320,568],[390,844]]){
        const page=await open(browser,size);
        try{await check(page);console.log(engine,size,'PASS');}
        finally{await page.close();}
      }
    }finally{await browser.close();}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
