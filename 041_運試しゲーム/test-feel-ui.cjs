'use strict';
const {open,launch,url}=require('./qa-browser.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs');
function reference(folder){
  return new Function(['shot-physics','long-shot','replay','review-data'].map(n=>
    fs.readFileSync(__dirname+'/'+folder+(folder||n==='replay'?'':'games/11-long-shot/')+n+'.js','utf8')).join('\n')+'\nreturn ReviewData')();
}
const frozen=reference('feel-1.6.2/baseline/'),live=reference('');
for(const route of 'ABC'){
  const pair=live.pair(route),before=frozen.pair(route);
  for(const i of [0,1]){
    assert.deepEqual(pair[i].frames,before[i].frames);
    for(const mode of ['lead','center','fixed'])assert.deepEqual(live.camera(pair[i],mode),frozen.camera(before[i],mode));
  }
}
async function check(b,size){
  const p=await open(b,size);
  await p.goto(url+'review.html?feel=1');
  for(const route of 'ABC')for(const id of [1,2,3]){
    await p.selectOption('#route',route);
    await p.selectOption('#preset',String(id));
    assert.equal(await p.evaluate(()=>{
      if(document.querySelector('#results').hidden||document.documentElement.scrollWidth>innerWidth)return 'layout';
      const tape=JSON.stringify(Review.tracks);
      for(const camera of ['lead','fixed','center','quick','soft','zoom']){
        const menu=document.querySelector('#camera');menu.value=camera;menu.onchange();
        if(JSON.stringify(Review.tracks)!==tape)return 'changed';
        for(const v of Review.views)if(!v.frames.every(f=>Math.abs(f.sx)<308&&Math.abs(f.sy)<132))return 'bounds '+camera;
      }
      if(Review.tracks.some(s=>Object.values(s.warnings).some(Boolean)))return 'physics';
      return 'ok';
    }),'ok',route+id);
  }
  await p.tap('#next');
  assert.deepEqual(await p.evaluate(()=>Review.times),[1/120,1/120]);
  assert(await p.evaluate(()=>{
    let t=100;
    performance.now=()=>t;
    window.requestAnimationFrame=fn=>{window.drawNext=fn;return 1;};
    function picture(rate){
      document.querySelector('#zero').click();document.querySelector('#rate').value=String(rate);
      document.querySelector('#play').click();t+=4500/rate;window.drawNext(t);Review.pause();
      return [...document.querySelectorAll('#views canvas')].map(c=>c.toDataURL()).join();
    }
    return picture(1)===picture(.5)&&Review.times.every(v=>v===4.5);
  }));
  const link=await p.locator('#rateLink').getAttribute('href');
  assert(await p.evaluate(()=>{
    document.querySelector('#route').value='B';document.querySelector('#dx').value=0;document.querySelector('#dy').value=-70;
    document.querySelector('#settings').requestSubmit();
    return document.querySelector('#results').hidden&&document.querySelector('#error').textContent.includes('探索失敗');
  }));
  await p.goto(url+link);
  const saved=await p.evaluate(()=>{
    const other=()=>JSON.stringify(Object.entries(localStorage).filter(([k])=>k!=='luck.feel.v1'));
    const previous=other();
    for(const id of ['3','0']){
      const menu=document.querySelector('#feelPreset');
      if(id==='3'&&menu.value!==id)return false;
      menu.value=id;menu.onchange();
      document.querySelectorAll('#feelFields select').forEach((f,i)=>f.value=i+1);
      document.querySelector('#feelForm').requestSubmit();
    }
    const rows=JSON.parse(localStorage.getItem('luck.feel.v1'));
    return previous===other()&&rows.length===2&&rows.every(r=>r.camera==='zoom'&&r.route==='C'&&r.scores.join()==='1,2,3,4,5');
  });
  assert(saved);
  await p.reload();
  assert.equal(await p.locator('#feelMeans p').filter({hasText:'1件'}).count(),2);
  assert.deepEqual(p.failures,[]);await p.close();
}
(async()=>{
  for(const engine of ['chromium','webkit']){
    const b=await launch(engine);
    try{for(const size of [[320,568],[390,844]]){await check(b,size);console.log(engine,size,'OK');}}
    finally{await b.close();}
  }
})();
