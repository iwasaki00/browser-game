// Optional developer test. Requires playwright-core and its Chromium/WebKit builds.
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const pw=require('playwright-core');
async function lab(p) {
  const labUrl='http://localhost/lab.html';
  await p.route('http://localhost/*',route=>{
   const name=new URL(route.request().url()).pathname.slice(1);
   return /^lab\.(html|js|css)$/.test(name)?route.fulfill({path:__dirname+'/'+name}):route.abort()
  });
  await p.goto(labUrl);
  const count=()=>p.locator('#history article').count();
  assert.equal(await count(),0);
  assert.equal(await p.locator('#game option').count(),10);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const rate=async (version,n)=>{
   await p.selectOption('#version',version);
   for(let i=0;i<4;i++)await p.locator('fieldset').nth(i).locator('span').nth(n-1).click();
   await p.fill('#comment','<img src=x> test');
   await p.click('#save')
  };
  await rate('v1.0.0',2);await rate('v1.1.0',5);await p.reload();
  assert.equal(await count(),2);assert((await p.innerText('#comparison')).includes('+3.00'));
  assert.equal(await p.locator('article img').count(),0);
  await p.selectOption('#game','10');await rate('v1.1.0',3);
  assert((await p.innerText('#ranking')).includes('2\u4f4d'));
  const download=p.waitForEvent('download');await p.click('#export');const file=await download;
  const raw=require('fs').readFileSync(await file.path(),'utf8');
  assert.equal(JSON.parse(raw).ratings.length,3);
  const loadFile=async raw=>{await p.setInputFiles('#import',{name:'test.json',mimeType:'application/json',buffer:Buffer.from(raw)});await p.waitForFunction(()=>document.querySelector('#import').value==='')};
  await p.evaluate(()=>localStorage.clear());await p.reload();await loadFile(raw);
  assert.equal(await count(),2);await loadFile(raw);assert.equal(await count(),2);
  await loadFile('{bad');assert.equal(await count(),2);
  const bad=JSON.parse(raw);bad.ratings[0].scores[0]=6;await loadFile(JSON.stringify(bad));assert.equal(await count(),2);
  await rate('v1.1.0',4);
  await p.evaluate(()=>localStorage.setItem('luck.satisfaction.v1','{bad'));await p.reload();
  assert.equal(await count(),2);assert(await p.isVisible('#rescue'));await rate('v1.1.0',4);await p.reload();
  assert.equal(await count(),3);assert(await p.evaluate(()=>Object.keys(localStorage).some(k=>k.includes('damaged')&&localStorage[k]==='{bad')));
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
}
async function audio(p) {
  await p.goto(pathToFileURL(__dirname+'/index.html').href);
  const peaks=await p.evaluate(async()=>{
    let seed=1000;
    Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
    const results={};
    const events={
      knock:[''],rustle:[''],chime:[''],bottle:['land'],hoops:['swish'],
      pool:['pocket'],puzzle:['complete'],usb:['click'],darts:['bull2'],cable:['tidy'],
      stress:['cue','rail','rail','rail','rail','rail','clack','click','pocket'],
      overload:Array(12).fill('land')
    };
    for(const [key,notes] of Object.entries(events)) {
      const ctx=new OfflineAudioContext(1,24000,48000);
      window.AudioContext=function(){return ctx};
      ctx.resume=()=>Promise.resolve();
      const s=createSound({});
      s.unlock();
      const play=s[key==='stress'?'pool':key==='overload'?'bottle':key];
      notes.forEach(name=>play(name));
      const data=(await ctx.startRendering()).getChannelData(0);
      results[key]=Math.max(...data.map(Math.abs));
    }
    return results;
  });
  console.log(peaks);
  for(const peak of Object.values(peaks))assert(peak>0&&peak<.71);
}
(async()=>{
  for(const engine of ['chromium','webkit']) {
    const browser=await pw[engine].launch(engine==='chromium'?
      {executablePath:process.env.LAB_CHROMIUM||pw.chromium.executablePath()}:{});
    try {
      for(const width of [320,390]) {
        const p=await browser.newPage({viewport:{width,height:width===320?568:844},hasTouch:true,isMobile:true});
        const errors=[];
        p.on('pageerror',e=>errors.push(e.message));
        if(engine==='chromium'&&width===320)await audio(p);
        await lab(p);
        assert.deepEqual(errors,[]);
        await p.close();
        console.log(engine,width,'LAB OK');
      }
    } finally {await browser.close();}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
