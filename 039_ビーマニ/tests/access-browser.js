import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

export async function checkAccess({send,evaluate,click,wait,name,url}) {
  const location = new URL(url);
  assert.equal(location.hostname,'127.0.0.1');
  const info = await (await fetch(new URL('access.json',url))).json();
  const dir='reports/v0.9.6.1';
  await mkdir(dir,{recursive:true});
  async function shot(label) {
    const {data}=await send('Page.captureScreenshot',{format:'png'});
    await writeFile(dir+'/'+name+'-'+label+'.png',Buffer.from(data,'base64'));
  }
  await send('Emulation.setDeviceMetricsOverride',{width:1100,height:820,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url});
  await wait('document.querySelectorAll(".pad").length===6','player');
  assert.ok(await evaluate('document.body.innerText.includes("0.9.6.2")'));
  const open=()=>click('[data-open=phone]');
  const close=()=>click('#phone .close-dialog');
  const values='Array.from(document.querySelectorAll("#addresses input"),e=>e.value)';
  async function verify(){
    if (info.mode==='lan') await wait('document.querySelector("#addresses input")','LAN');
    else await wait('document.querySelector("#addresses code")','localhost');
    assert.deepEqual(await evaluate(values),info.urls);
  }
  await open();
  await verify();
  await shot(info.mode);
  console.log(name,info);
  if (info.mode==='lan') return;
  for (const [reason,response] of [['404','new Response(null,{status:404})'],['network','Promise.reject(new TypeError("Failed to fetch"))']]) {
    await close();
    await evaluate('window.savedFetch=fetch; window.fetch=async()=>'+response);
    await open();
    await wait('document.querySelector("#addresses button")?.textContent==="再試行"','retry');
    assert.deepEqual(await evaluate(values),[]);
    if(reason==='404') await shot('error');
    await evaluate('window.fetch=savedFetch');
    await click('#addresses button');
    await verify();
    console.log(name,reason,'retry OK');
  }
  await close();
  await evaluate('window.fetch=async()=>Response.json({mode:"unavailable",urls:[]})');
  await open();
  await wait('document.querySelector("#connection").textContent.includes("見つかりません")','no NIC');
  assert.deepEqual(await evaluate(values),[]);
  console.log(name,'no NIC OK');
}
