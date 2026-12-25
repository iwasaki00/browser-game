const pw=require('playwright-core'), assert=require('node:assert/strict');
const root='http://localhost/';
async function test(browser,width) {
  const page=await browser.newPage({viewport:{width,height:width===320?568:844},isMobile:true,hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(root+'**',route=>{
    const file=new URL(route.request().url()).pathname.slice(1);
    return /^(?:games\/\d{2}-[a-z-]+\/)?[a-z-]+\.(html|js|css|svg)$/.test(file)?route.fulfill({path:__dirname+'/'+file}):route.abort();
  });
  page.setDefaultTimeout(18000);
  const tap=s=>page.locator(s).tap();
  const done=()=>page.waitForSelector('#next');
  const history=id=>page.evaluate(id=>JSON.parse(localStorage.getItem('luck.variety.v1.'+id)||'[]'),id);
  await page.goto(root+'index.html');
  assert.equal(await page.locator('#cards button').count(),10);
  assert.equal(await page.evaluate(()=>mode),'BALANCED');
  await tap('#sound');
  await tap('#cards button:first-child');
  const ids=['block','paper','coin','bottle','basketball','cue','puzzle','usb','dart','plug'];
  for(const [i,name] of ids.entries()) {
    const id=String(i+1).padStart(2,'0');
    assert.equal(await page.evaluate(()=>main.dataset.game),id);
    assert.equal(await page.getAttribute('#sound','aria-pressed'),'false');
    const box=await page.locator('#'+name).boundingBox();
    const x=box.x+box.width*(i===6?90/340:.5),y=box.y+box.height*(i===6?92/500:.5);
    if(i===0) {
      await page.mouse.move(x,y);await page.mouse.down();
      await page.mouse.move(x+43,y+55,{steps:5});await page.mouse.up();
      await page.touchscreen.tap(x,y);
    } else await page.touchscreen.tap(x,y);
    await done();
    assert.equal((await history(id)).length,1);
    if(i===0) {
      await tap('#watch');await done();
      assert.equal((await history(id)).length,1);
      await tap('#again');await tap('#block');await done();
      assert.equal((await history(id))[1].streak,2);
    }
    await tap('#next');
  }
  assert.equal(await page.evaluate(()=>main.dataset.game),'01');
  await tap('#home');
  const key='luck.satisfaction.v1';
  const old={schema:key,ratings:['v1.0.0','v1.1.0'].map((version,i)=>({
    version,id:'old'+i,game:'01',time:new Date(1234+i).toISOString(),comment:'test',scores:[1,2,3,4]}))};
  await page.evaluate(old=>localStorage.setItem(old.schema,JSON.stringify(old)),old);
  await page.goto(root+'lab.html');
  assert.equal(await page.locator('article').count(),2);
  for(const mode of ['SURPRISE','QUICK']) {
    await page.selectOption('#mode',mode);
    const url=await page.getAttribute('#play','href');
    await page.goto(root+url);
    await tap('#cards button:first-child');await tap('#block');await done();
    assert.equal((await history('01')).at(-1).mode,mode);
    await page.goto(root+'lab.html');
  }
  assert.equal(await page.locator('#plays p').count(),4);
  assert.equal(await page.locator('#distribution h3').count(),3);
  await page.selectOption('#link',{index:1});
  for(const group of await page.locator('fieldset').all())await group.locator('span').last().click();
  await page.click('#save');
  assert((await page.innerText('#linked')).includes('QUICK'));
  const file=page.waitForEvent('download');
  await page.click('#export');
  const raw=require('fs').readFileSync(await (await file).path());
  const exported=JSON.parse(raw);
  assert.deepEqual(exported.ratings.slice(0,2),old.ratings);
  assert.equal(exported.ratings[2].play.mode,'QUICK');
  await page.evaluate(k=>localStorage.removeItem(k),key);await page.reload();
  await page.setInputFiles('#import',{name:'ratings.json',mimeType:'application/json',buffer:raw});
  await page.waitForFunction(()=>document.querySelectorAll('article').length===3);
  assert((await page.innerText('#linked')).includes('QUICK'));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  console.log(browser.browserType().name(),width,'OK');
  await page.close();
}
Promise.all(['chromium','webkit'].map(async engine=>{
  const b=await pw[engine].launch(engine==='webkit'?{}:{executablePath:process.env.LAB_CHROMIUM||pw.chromium.executablePath()});
  try {await Promise.all([320,390].map(w=>test(b,w)));} finally {await b.close();}
})).catch(e=>{console.error(e);process.exitCode=1;});
