'use strict';
// Exercise the actual HTTP handler in memory. No LAN listener or real user data.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {launch}=require('./qa-browser.cjs');
const serve=require('./serve-iphone.cjs').handler({address:'192.168.1.23',netmask:'255.255.255.0'});
const host='192.168.1.23:8041',root='http://'+host+'/';
function request(url,remoteAddress='192.168.1.7',method='GET',authority=host){
  const result={};
  serve({socket:{remoteAddress},method,url,headers:{host:authority}},{
    writeHead(status,headers){Object.assign(result,{status,headers});},
    end(body){result.body=body;}
  });
  return result;
}
for(const path of ['/../index.xml','/qa-1.3.0/summary.json','/serve-iphone.cjs','/test.mjs'])assert.equal(request(path).status,404);
assert.equal(request('/','192.168.2.7').status,403);
assert.equal(request('/',undefined,'POST').status,405);
assert.equal(request('/',undefined,'GET','other').status,403);
assert.equal(request('/index.html?mode=QUICK').status,200);
const key='luck.satisfaction.iphone.v1',legacy='luck.satisfaction.v1';
async function inspect(browser,width){
  const p=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width,height:750}});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',route=>{
    const url=route.request().url();
    if(!url.startsWith(root))return route.abort();
    const response=request('/'+url.slice(root.length));
    if(response.status!==200&&!url.endsWith('/favicon.ico'))errors.push(url);
    return route.fulfill(response);
  });
  await p.goto(root);
  assert.equal(await p.locator('#cards button').count(),10);
  const old=JSON.stringify({schema:legacy,ratings:[{game:'01',version:'v1.3.0',id:'old',comment:'fixture',
    time:new Date().toISOString(),scores:[3,2,4,5]}]});
  await p.evaluate(([k,v])=>localStorage.setItem(k,v),[legacy,old]);
  await p.goto(root+'lab.html');
  await p.tap('#iphone summary');
  assert.equal(await p.locator('#checks select').count(),17);
  assert(await p.evaluate(()=>[...document.querySelectorAll('#checks select')].every(s=>!s.value)));
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.fill('#deviceName','Test / simulated');
  for(let i=0;i<10;i++){
    await p.selectOption('#deviceGame',{index:i});
    await p.selectOption('[name=flick]','4');
    if(i===0)await p.selectOption('[name=volume]','要修正');
    await p.tap('#deviceForm button');
  }
  const get=k=>p.evaluate(key=>localStorage.getItem(key),k);
  const raw=await get(key),rows=JSON.parse(raw).records;
  assert.equal(rows.length,10);
  assert.equal(new Set(rows.map(r=>r.game)).size,10);
  assert(rows.every(r=>r.checks.flick==='4'&&r.checks.memory===''));
  assert.equal(rows[0].checks.volume,'要修正');
  assert.equal(rows[1].checks.volume,'');
  await p.reload();
  assert.equal(await p.locator('#deviceHistory details').count(),10);
  await p.locator('#iphone > summary').tap();
  const download=p.waitForEvent('download');
  await p.tap('#deviceExport');
  const data=fs.readFileSync(await (await download).path(),'utf8');
  assert.deepEqual(JSON.parse(data).records,rows);
  await p.evaluate(k=>localStorage.removeItem(k),key);
  for(const content of [data,data,'{bad',data.replace('"4"','"8"')]){
    await p.setInputFiles('#deviceImport',{name:'test.json',mimeType:'application/json',buffer:Buffer.from(content)});
    await p.waitForFunction(()=>!document.querySelector('#deviceImport').value);
    assert.equal(await get(key),raw);
  }
  await p.evaluate(k=>localStorage.setItem(k,'{bad'),key);
  await p.fill('#deviceName','Test');
  await p.tap('#deviceForm button');
  assert.equal(await get(key),'{bad');
  assert.equal(await get(legacy),old);
  assert.deepEqual(errors,[]);
  console.log(browser.browserType().name(),width,'10 games, LAB compatibility and device JSON OK');
  await p.close();
}
(async()=>{
  for(const engine of ['chromium','webkit']){
    const browser=await launch(engine);
    try{for(const width of [320,390])await inspect(browser,width);}
    finally{await browser.close();}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
