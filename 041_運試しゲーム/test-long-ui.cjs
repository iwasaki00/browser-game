'use strict';
const assert=require('node:assert/strict');
const {open,launch,url}=require('./qa-browser.cjs');
async function test(b,size){
  const p=await open(b,size);
  p.setDefaultTimeout(6000);
  await p.tap('#sound');
  await p.tap('#experiment');
  await p.tap('[data-engine=OLD]');
  const state=()=>p.getAttribute('main','data-state');
  assert.equal(await state(),'ready');
  assert.equal(await p.getAttribute('#sound','aria-pressed'),'false');
  await p.evaluate(()=>{
    let next=0;
    const pending=new Map();
    window.requestAnimationFrame=fn=>{pending.set(++next,fn);return next;};
    window.cancelAnimationFrame=id=>pending.delete(id);
    window.step=time=>{
      const queue=Array.from(pending.values());pending.clear();
      if(queue.length!==1)throw Error('active animation count '+queue.length);
      queue[0](time);
    };
  });
  const box=await p.locator('#launch').boundingBox();
  const x=box.x+box.width*104/340,y=box.y+box.height*322/500;
  const session=b.browserType().name()==='chromium'?await p.context().newCDPSession(p):null;
  const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
  if(session){
    await touch('touchStart',{x,y});
    await touch('touchMove',{x:x-38,y:y+12});
    assert.equal(await state(),'held');
    await touch('touchCancel');
    assert.equal(await state(),'ready');
  }
  for(const route of 'ABC'){
    await p.tap('[data-route='+route+']');
    assert.equal(await p.getAttribute('[data-route='+route+']','aria-pressed'),'true');
    if(route==='C'&&session){
      await touch('touchStart',{x,y});
      await touch('touchMove',{x:x-41,y:y+29});
      assert.equal(await state(),'held');
      await touch('touchEnd');
      assert(await p.evaluate(()=>tape.frames[0].x<70&&tape.frames[0].y>340));
    }else if(route==='B')await p.touchscreen.tap(x,y);
    else {
      await p.mouse.move(x,y);await p.mouse.down();
      await p.mouse.move(x-48,y+30,{steps:4});
      assert.equal(await state(),'held');
      await p.mouse.up();
    }
    assert.equal(await state(),'playing');
    await p.evaluate(()=>window.original=tape);
    await p.touchscreen.tap(x,y);
    assert(await p.evaluate(()=>original===tape));
    await p.evaluate(()=>{
      step(0);step(tape.length*500);
      window.halfway=document.querySelector('#launch').toDataURL();
      step(tape.length*1000+1);
    });
    assert.equal(await state(),'done');
    assert(await p.isHidden('#next'));
    await p.tap('#watch');
    assert.equal(await state(),'slow');
    assert(await p.evaluate(()=>{
      step(0);step(tape.length*1000);
      const match=tape===original&&halfway===document.querySelector('#launch').toDataURL();
      step(tape.length*2000+1);return match;
    }));
    assert.equal(await state(),'done');
    if(route==='C'){
      await p.tap('#watch');
      assert.equal(await state(),'slow');
      assert(await p.isDisabled('[data-route=A]'));
      await p.evaluate(()=>step(0));
      await p.tap('#home');
      await p.tap('#experiment');
    }else{
      await p.tap('#again');
    }
    assert.equal(await state(),'ready');
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
      [...document.querySelectorAll('#variants button')].every(e=>e.getBoundingClientRect().height>=44)));
  }
  await p.tap('#home');
  assert.equal(await state(),'home');
  await p.goto(url+'lab.html');
  await p.tap('#longLab summary');
  await p.selectOption('#longEngine','OLD');
  const first=p.locator('#longFields select').first();
  await first.selectOption('5');
  await p.selectOption('#longRoute','B');
  assert.equal(await first.inputValue(),'');
  await p.selectOption('#longRoute','A');
  assert.equal(await first.inputValue(),'5');
  for(const [i,route] of [...'ABC'].entries()){
    const values=await p.locator('#longStats tr td:nth-child('+(i+2)+')').allTextContents();
    assert.equal(values[0],'1');assert(Number(values[1])>=7&&Number(values[1])<=12);
    assert.deepEqual(values.slice(2),[route==='C'?'2':'1','1']);
    await p.selectOption('#longRoute',route);
    for(const select of await p.locator('#longFields select').all())await select.selectOption(String(i+2));
    await p.tap('#longRating button');
  }
  await p.reload();await p.locator('#longLab > summary').tap();
  await p.selectOption('#longEngine','OLD');
  assert.deepEqual(await p.locator('#longMeans tr:last-child td').allTextContents(),['2.00','3.00','4.00']);
  await p.evaluate(()=>localStorage.setItem('luck.long.A',JSON.stringify({plays:3,seconds:24,replays:2})));
  await p.reload();await p.locator('#longLab > summary').tap();
  await p.selectOption('#longEngine','OLD');
  assert.deepEqual(await p.locator('#longStats tr td:nth-child(2)').allTextContents(),['3','8.00','2','2']);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(p.failures,[]);
  console.log(b.browserType().name(),size,'ABC, slow playback and LAB OK');
  await p.close();
}
(async()=>{
  for(const engine of ['chromium','webkit']){
    const b=await launch(engine);
    try{for(const size of [[320,568],[390,844]])await test(b,size);}
    finally{await b.close();}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
