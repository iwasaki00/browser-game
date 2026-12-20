// All fixtures live inside fresh Playwright contexts. No personal profile is loaded.
const assert=require('node:assert/strict');
const {open,launch,url}=require('./qa-browser.cjs');
async function inspect(b){
  const p=await open(b,[320,568]);
  const counts=await p.evaluate(()=>{
    const result={};
    for(const [id,[normal,,special]] of Object.entries(Variety.rules)) {
      const routes=special?[...normal,special]:normal;
      result[id]=routes.length;
      for(const mode of Variety.modes)for(const route of routes)
        Variety.complete(id,mode,{route,natural:normal[0],length:4});
    }
    return result;
  });
  assert.equal(Object.values(counts).reduce((a,b)=>a+b),38);
  await p.goto(url+'lab.html');
  const key='luck.satisfaction.v1';
  const records=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).ratings,key);
  const submit=()=>p.evaluate(()=>{
    for(const field of document.querySelectorAll('fieldset'))field.querySelector('input').click();
    document.querySelector('#comment').value='isolated test';
    document.querySelector('#save').click();
  });
  for(const [id,n] of Object.entries(counts)){
    await p.selectOption('#game',id);
    assert.equal(await p.locator('#link option').count(),n*3+1);
    assert.equal(await p.locator('#distribution progress').count(),n*3);
    assert.equal(await p.locator('#plays p').count(),n*3);
    for(const version of ['v1.2.0','v1.3.0']){
      await p.selectOption('#version',version);
      await p.selectOption('#link',{index:version==='v1.2.0'?1:n+1});
      await submit();
    }
    assert.equal(await p.locator('article').count(),2);
    assert.equal(await p.locator('#linked p').count(),2);
    assert.equal(await p.locator('#comparison table').count(),5);
    assert((await p.innerText('#comparison')).includes('0.00'));
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  const before=await records();
  assert.equal(before.length,20);
  assert.equal(new Set(before.map(r=>r.game)).size,10);
  assert.equal(await p.locator('#ranking p').count(),24);
  await p.evaluate(()=>{
    const put=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v) {
      if(k==='luck.satisfaction.v1')throw new DOMException('simulation','QuotaExceededError');
      return put.call(this,k,v);
    };
  });
  await submit();
  assert.deepEqual(await records(),before);
  assert((await p.innerText('#notice')).includes('保存できません'));
  assert.equal(await p.inputValue('#comment'),'isolated test');
  await p.reload();
  assert.deepEqual(await records(),before);
  await p.evaluate(k=>localStorage.setItem(k,'{broken'),key);
  await p.reload();
  assert(await p.isVisible('#rescue'));
  assert.equal(await p.locator('article').count(),2);
  await submit();
  assert.deepEqual((await records()).slice(0,20),before);
  assert.deepEqual(p.failures,[]);
  await p.close();
  return {ratings:20,games:10,patterns:38,modes:3,quota:'simulated full primary key, recovered original',backup:'restored'};
}
(async()=>{
  const result={};
  for(const engine of ['chromium','webkit']){
    const b=await launch(engine);
    try {result[engine]=await inspect(b);}finally{await b.close();}
  }
  console.log(result);
})().catch(e=>{console.error(e);process.exitCode=1});
