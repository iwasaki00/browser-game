'use strict';
const {launch,open,url}=require('./qa-browser.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
async function test(browser,size){
  const page=await open(browser,size);
  page.setDefaultTimeout(8000);
  const tap=s=>browser.browserType().name()==='chromium'?page.click(s):page.tap(s);
  const state=()=>page.getAttribute('main','data-state');
  await tap('#experiment');
  assert(await page.isHidden('#inspectShot'));
  await page.goto(url+'index.html?physics=1');
  await tap('#experiment');
  await tap('#sound');
  const box=await page.locator('#launch').boundingBox();
  const x=box.x+104*box.width/340,y=box.y+322*box.height/500;
  const cdp=browser.browserType().name()==='chromium'?await page.context().newCDPSession(page):null;
  await page.evaluate(()=>{
    const pending=new Map();
    let i=0;
    window.requestAnimationFrame=fn=>{pending.set(++i,fn);return i;};
    window.cancelAnimationFrame=id=>pending.delete(id);
    window.tick=ms=>{
      if(pending.size!==1)throw Error('animation count '+pending.size);
      const fn=[...pending.values()][0];pending.clear();fn(ms);
    };
  });
  for(const route of 'ABC'){
    await tap('[data-route='+route+']');
    if(route==='A'&&cdp){
      const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
      await touch('touchStart',{x,y});
      await touch('touchMove',{x:x-28,y:y+18});
      await touch('touchEnd');
    }else if(route==='C'){
      await page.mouse.move(x,y);await page.mouse.down();
      await page.mouse.move(x-35,y+27,{steps:5});await page.mouse.up();
    }else await page.touchscreen.tap(x,y);
    assert.equal(await state(),'playing');
    assert(await page.isDisabled('#samePull'));
    await page.evaluate(()=>{
      window.newTape=tape;
      tick(0);
      for(let i=1;i<Math.floor(tape.length*5);i++)tick(i*100);
      tick(tape.length*500);
      window.mid=document.querySelector('#launch').toDataURL();
    });
    if(process.env.SHOT_CAPTURE&&size[0]===320&&cdp)
      await page.screenshot({path:path.join(process.env.TEMP,'shot16-'+route+'.png')});
    await page.evaluate(()=>tick(tape.length*1000+1));
    assert.equal(await state(),'done');
    await tap('#watch');
    assert.deepEqual(page.failures,[]);
    assert.equal(await state(),'slow');
    assert(await page.evaluate(()=>{
      tick(0);tick(tape.length*1000);
      const match=tape===newTape&&mid===document.querySelector('#launch').toDataURL();
      tick(tape.length*2000+1);
      return match;
    }));
    await tap('#inspectShot');
    assert.deepEqual(page.failures,[]);
    assert(await page.isVisible('#physicsLab'));
    assert((await page.innerText('#shotInfo')).includes('FPS'));
    if(route==='A'){
      const file=page.waitForEvent('download');
      await tap('#saveShot');
      const r=JSON.parse(fs.readFileSync(await (await file).path(),'utf8'));
      assert(r.shot.success&&r.shot.frames.length>600&&r.shot.hits.length&&r.renderRuns.length===2);
    }
    await tap('#physicsLab form button');
    await tap('[data-engine=OLD]');await tap('#samePull');
    assert(await page.evaluate(()=>{
      const a=tape.frames[0],b=newTape.frames[0];tick(0);tick(tape.length*1000+1);
      return tape.engine==='OLD'&&a.x===b.x&&a.y===b.y;
    }));
    await tap('[data-engine=NEW]');
  }
  // Force a search miss without altering physics or switching to OLD.
  await page.evaluate(()=>{
    const search=ShotPhysics.search;
    ShotPhysics.search=(route,p)=>search(route,p,[4000]);
  });
  await tap('#samePull');
  assert.equal(await state(),'ready');
  assert((await page.innerText('#hint')).includes('探索失敗'));
  assert(await page.evaluate(()=>tape===null&&JSON.parse(localStorage['luck.search.C']).attempts===2));
  await page.goto(url+'lab.html');
  await tap('#longLab summary');
  assert.equal(await page.innerText('#longStats tr:last-child td:last-child'),'50.0%');
  for(const [engine,score] of [['OLD','2'],['NEW','5']]){
    await page.selectOption('#longEngine',engine);
    for(const input of await page.locator('#longFields select').all())await input.selectOption(score);
    await tap('#longRating button');
    assert.equal(await page.innerText('#longMeans tr:last-child td:nth-child(2)'),score+'.00');
  }
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(page.failures,[]);
  console.log(browser.browserType().name(),size,'NEW/OLD, 10 FPS, debug, replay, failure, LAB OK');
  await page.close();
}
(async()=>{
  for(const engine of ['chromium','webkit']){
    const b=await launch(engine);
    try{for(const size of [[320,568],[390,844]])await test(b,size);}
    finally{await b.close();}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
