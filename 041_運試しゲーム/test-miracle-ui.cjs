'use strict';
const {open,launch,url}=require('./qa-browser.cjs'),fs=require('node:fs'),assert=require('node:assert/strict');
const out=__dirname+'/miracle-1.6.4/';
const results=[];
async function test(b,engine,size){
  const p=await open(b,size);
  await p.goto(url+'miracle.html');
  p.setDefaultTimeout(10000);
  await p.waitForFunction(()=>document.querySelector('#seek').max!=='');
  if(engine==='chromium')await p.screenshot({path:out+size[0]+'.png'});
  await p.tap('#sound');await p.tap('#inspect');
  const rows=await p.evaluate(()=>{
    const $=id=>document.getElementById(id);
    if(document.documentElement.scrollWidth>innerWidth||document.querySelector('footer').getBoundingClientRect().bottom>innerHeight+1)throw Error('overflow');
    const rows=[];
    for(const id of ['M1','M2','M3','A','B','C']){
      $('stage').value=id;$('stage').onchange();
      const s=LabShot.track,before=JSON.stringify(s.tape);
      if(!s||!$('debug').textContent.includes('Δθ'))throw Error('debug');
      for(const mode of 'ABCM'){
        $('camera').value=mode;$('camera').onchange();
        LabShot.seek(s.impact-.1);
        if(s!==LabShot.track||JSON.stringify(s.tape)!==before)throw Error('tape');
      }
      $('next').click();$('back').click();
      if(Math.abs(LabShot.time-s.impact+.1)>.00001)throw Error('step');
      rows.push(id);
    }
    return rows;
  });
  assert.equal(rows.length,6);
  await p.tap('#inspect');
  await p.selectOption('#stage','M2');
  const r=await p.locator('canvas').boundingBox(),x=r.x+r.width*.4,y=r.y+r.height*.56;
  await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x-35,y+24);await p.mouse.up();
  await p.waitForFunction(()=>LabShot.time>0);
  await p.tap('#play');
  assert(await p.evaluate(()=>LabShot.track.result.raw.x<104));
  await p.tap('#rate');
  await p.evaluate(()=>{
    localStorage.setItem('luck.cinema.v1','legacy');
    document.querySelectorAll('#fields select').forEach(f=>f.value='4');
    document.querySelector('textarea').value='test';
    document.querySelector('#scores').requestSubmit();
  });
  assert(await p.evaluate(()=>JSON.parse(localStorage.getItem('luck.miracle.v1'))[0].comment==='test'&&localStorage.getItem('luck.cinema.v1')==='legacy'));
  await p.tap('#close');
  await p.reload();
  if(engine==='chromium'&&size[0]===390){
    for(const stage of ['M1','M2','M3']){
      await p.selectOption('#stage',stage);
      await p.click('#play');
      await p.waitForFunction(()=>LabShot.time===LabShot.track.length,null,{timeout:45000});
      const fps=await p.evaluate(()=>LabShot.fps);
      results.push({stage,fps});console.log(stage,fps);
    }
  }
  assert(await p.evaluate(()=>{
    let now=0,next;
    performance.now=()=>now;window.requestAnimationFrame=fn=>{next=fn;return 1;};window.cancelAnimationFrame=()=>{};
    const press=id=>document.getElementById(id).click();
    function render(ms){
      press('replay');now+=ms;next(now);press('play');
      return document.querySelector('canvas').toDataURL();
    }
    const first=render(5400);press('slow');return first===render(10800)&&LabShot.time===5.4;
  }));
  assert.deepEqual(p.failures,[]);await p.close();console.log(engine,size[0],'OK');
}
(async()=>{
  for(const engine of ['chromium','webkit']){
    const b=await launch(engine);
    try{for(const size of [[320,568],[390,844],[430,932]])await test(b,engine,size);}
    finally{await b.close();}
  }
  fs.writeFileSync(out+'fps.json',JSON.stringify(results,null,2)+'\n');
})();
