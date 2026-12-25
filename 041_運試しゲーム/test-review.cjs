'use strict';
const {open,launch,url}=require('./qa-browser.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {D,L,S}=new Function(['games/11-long-shot/shot-physics','games/11-long-shot/long-shot','replay','games/11-long-shot/review-data'].map(n=>
  fs.readFileSync(path.join(__dirname,n+'.js'),'utf8')).join('\n')+'\nreturn {D:ReviewData,L:LongShot,S:ShotPhysics}')();
for(const route of 'ABC'){
  const pair=D.pair(route);
  assert.deepEqual(pair,D.pair(route));
  assert.equal(pair[0].goal,pair[1].goal);
  assert.equal(pair[0].frames[0].x,pair[1].frames[0].x);
  for(const s of pair){
    const before=JSON.stringify(s);
    for(const type of ['fixed','center','lead']){
      const camera=D.camera(s,type);
      assert.equal(before,JSON.stringify(s));
      assert(camera.frames.every(f=>Math.abs(f.sx)<320&&Math.abs(f.sy)<144));
      if(type==='fixed')assert.equal(camera.distance,0);
      if(type==='center')assert.equal(camera.screen,0);
    }
  }
  assert(Object.values(pair[1].warnings).every(n=>n===0));
  if(route==='B')assert.equal(pair[0].warnings.gain,1);
}
async function inspect(b,width){
  const p=await open(b,[width,width===320?568:844]);p.setDefaultTimeout(10000);
  await p.goto(url+'review.html');
  const tap=id=>p.tap('#'+id);
  const select=(id,value)=>p.selectOption('#'+id,value);
  const fits=()=>p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  await p.waitForSelector('#metrics table');
  for(const route of 'ABC'){
    await select('route',route);
    assert(await fits());
    for(const camera of ['fixed','center','lead']){
      await select('camera',camera);
      assert(await p.evaluate(()=>Review.times.every(t=>t===0)&&Review.tracks.length===2));
    }
    await tap('next');
    assert.deepEqual(await p.evaluate(()=>Review.times),[1/120,1/120]);
    await tap('back');await select('target','NEW');await tap('next');
    assert.deepEqual(await p.evaluate(()=>Review.times),[0,1/120]);
    await select('target','both');await tap('zero');
  }
  await select('route','B');
  await p.evaluate(()=>document.querySelector('#transport').scrollIntoView());
  await tap('play');
  assert(await p.evaluate(()=>{
    const bounds=document.querySelector('#views').getBoundingClientRect();
    return bounds.top>=-1&&bounds.bottom<=innerHeight+1;
  }));
  await tap('play');await tap('zero');
  await p.evaluate(()=>{
    const now=performance.now.bind(performance);
    let t=now();
    performance.now=()=>t;
    window.requestAnimationFrame=fn=>{window.drawNext=fn;return 1;};
    window.advance=ms=>{t+=ms;window.drawNext(t);};
    window.picture=()=>Array.from(document.querySelectorAll('#views canvas'),c=>c.toDataURL()).join();
  });
  assert(await p.evaluate(()=>{
    const play=document.querySelector('#play'),rate=document.querySelector('#rate');
    play.click();advance(2500);play.click();
    const first=picture();
    document.querySelector('#zero').click();rate.value='0.5';
    play.click();advance(5000);play.click();
    return Math.abs(Review.times[0]-2.5)<1e-8&&first===picture();
  }));
  if(process.env.CAPTURE_REVIEW&&b.browserType().name()==='chromium')
    await p.screenshot({path:path.join(process.env.TEMP,'compare-'+width+'.png')});
  await p.goto(url+'lab.html#visual');
  const legacy='luck.long.ratings.v1';
  const raw=JSON.stringify([{route:'B',engine:'OLD',scores:[5,4,3,2,1]}]);
  await p.evaluate(([k,v])=>localStorage.setItem(k,v),[legacy,raw]);
  for(const route of 'ABC'){
    await select('visualRoute',route);
    for(const engine of ['OLD','NEW']){
      await select('visualEngine',engine);
      for(const input of await p.locator('#visualFields select').all())await input.selectOption(engine==='OLD'?'2':'4');
      await p.tap('#visualForm button');
    }
    assert(await fits());
    assert.deepEqual(await p.locator('#visualMean tr:last-child td').allTextContents(),['2.00','4.00']);
  }
  await select('visualCamera','fixed');
  assert.deepEqual(await p.locator('#visualMean tr:last-child td').allTextContents(),['—','—']);
  await p.reload();
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),legacy),raw);
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage['luck.visual.v1']).length),6);
  assert.deepEqual(p.failures,[]);
  console.log(b.browserType().name(),width,'ABC, seek, camera, 0.5x and isolated ratings OK');
  await p.close();
}
(async()=>{
  for(const engine of ['chromium','webkit']){
    const b=await launch(engine);
    try{for(const width of [320,390])await inspect(b,width);}finally{await b.close();}
  }
  let success=0;
  for(let i=0;i<360;i++)for(const d of [60,70,78,10000]){
    const a=i*Math.PI/180,s=S.search('B',L.pull(d*Math.cos(a),d*Math.sin(a)));
    assert(s.shot?.success);
    assert.deepEqual(s.shot.hits.filter(h=>h.e>0).map(h=>h.kind),['deck1','deck2']);
    success++;
  }
  console.log({success});
})().catch(e=>{console.error(e);process.exitCode=1;});
