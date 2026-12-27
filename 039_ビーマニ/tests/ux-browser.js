export async function bench(send,evaluate) {
  const rows=[];
  for(const [width,height,deviceScaleFactor] of [[1920,1080,1],[1366,768,1],[844,390,2],[667,375,2],[932,430,3]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor,mobile:height<500});
    rows.push(await evaluate(`new Promise(resolve=>{
      let start,n=0;
      function tick(t){
        start??=t;
        if(t-start<850){n++;requestAnimationFrame(tick);return}
        const c=document.querySelector('canvas'), p=document.querySelector('.pad').getBoundingClientRect();
        resolve({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,canvas:[c.clientWidth,c.clientHeight],pad:[p.width,p.height],bottom:p.bottom,fps:+(n*1000/(t-start)).toFixed(1)})
      }
      requestAnimationFrame(tick)
    })`));
  }
  return rows;
}
export async function run({send,evaluate,click,wait,name,url}) {
  const {writeFile}=await import('node:fs/promises');
  const out='reports/v0.9.6.0/'+name+'-';
  await send('Page.navigate',{url});
  await wait('document.querySelectorAll(".pad").length===6','player');
  async function shot(id) {
    await writeFile(out+id+'.png',Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  }
  async function size(width,height,dpr=1){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:dpr,mobile:height<500});
    await new Promise(resolve=>setTimeout(resolve,160));
  }
  await size(1366,768);
  await shot('home');
  await click('[data-open=phone]');
  await wait('document.querySelector("#addresses code")','local');
  await shot('localhost');
  await click('#phone button');
  await click('#quality-demo');
  await wait('document.querySelector("#feedback").textContent.includes("曲データ")','demo');
  await click('#play');
  await wait('document.querySelector("#status").dataset.state==="playing"','playing');
  await new Promise(resolve=>setTimeout(resolve,500));
  await shot('play');
  const rows=await bench(send,evaluate);
  console.log(rows);
  await writeFile(out+'after.json',JSON.stringify(rows,null,2));
  await size(844,390);
  await shot('phone');
  const assert=(await import('node:assert/strict')).default;
  for(const row of rows) assert.ok(row.bottom<=row.height && row.pad[0]>=80 && row.canvas[1]>=160);
  await click('#pause');
  await wait('document.body.dataset.state==="paused"','pause');
  await wait('document.querySelector("#save-log").offsetWidth>0','paused log');
  await click('#play');
  await wait('document.body.dataset.state==="playing"','resume');
  await click('#stop');
  await size(1366,768);
  // The PC stays on loopback. Supply a simulated answer only for the example screenshot.
  await evaluate(`window.normalFetch=fetch;window.fetch=async()=>Response.json({mode:'lan',urls:['http://192.168.10.17:9071/player/','http://10.4.2.3:9071/player/']})`);
  await click('[data-open=phone]');
  await wait('document.querySelectorAll("#addresses input").length===2','LAN');
  await evaluate(`document.querySelector('#phone h2').textContent+='（模擬応答）'; window.fetch=normalFetch`);
  await shot('LAN-example');
  await click('#phone button');
  for (const arg of process.argv.slice(3)) {
    const {root}=await send('DOM.getDocument');
    const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#zip'});
    await evaluate('document.querySelector("#feedback").textContent=""');
    await send('DOM.setFileInputFiles',{nodeId,files:[arg]});
    for(let attempt=0;attempt<150;attempt++){
      const info=await evaluate('({state:document.querySelector("#status").dataset.state,status:document.querySelector("#status").textContent,feedback:document.querySelector("#feedback").textContent})');
      if(info.feedback.includes('曲データ v'))break;
      if(info.state==='error'||attempt===149)throw new Error(JSON.stringify(info));
      await new Promise(resolve=>setTimeout(resolve,200));
    }
    console.log(await evaluate('document.querySelector("#song").textContent+" "+document.querySelector("#meta").textContent'));
    const split=await evaluate('document.querySelector("#feedback").textContent.includes("v3")');
    if(split) await shot('long-zip');
    else {
      await wait('document.querySelector("#meta").textContent.includes("SCRATCH 13")','scratch');
      await shot('zip');
    }
    // Edge can background the tab after a file selection in headless mode.
    await send('Page.bringToFront');
    await wait('!document.hidden','visible after selecting ZIP');
    await click('#play');
    await new Promise(resolve=>setTimeout(resolve,1500));
    console.log(await evaluate('[document.hidden,document.body.dataset.state,document.querySelector("#status").textContent,document.querySelector("#position").textContent,document.querySelector("#play").disabled]'));
    if (await evaluate('document.hidden')) {
      await send('Page.bringToFront');
      await wait('!document.hidden','return from background');
      await wait('["ready","interrupted"].includes(document.body.dataset.state)','background pause');
      await click('#play');
      console.log('Foreground restored, explicit playback requested');
    }
    await wait('document.body.dataset.state==="playing"','ZIP playing');
    await shot(split?'split-start':'standard-start');
    await wait('Number(document.querySelector("#position").dataset.frame)>4000','clock '+arg);
    await click('#stop');
  }
  await click('#demo');
  await wait('document.querySelector("#song").textContent.includes("LAB DEMO")','demo');
  await evaluate(`const originalURL=URL.createObjectURL.bind(URL); URL.createObjectURL=b=>{window.logText=b.text();return originalURL(b)};HTMLAnchorElement.prototype.click=()=>{}`);
  await click('#play');
  const at=seconds=>wait('parseFloat(document.querySelector("#position").textContent)>='+seconds,'time '+seconds);
  await at(.98);
  await evaluate(`for(const code of ['KeyA','KeyS','KeyD','KeyF','KeyG','Space'])document.dispatchEvent(new KeyboardEvent('keydown',{code}))`);
  await wait('document.querySelectorAll(".pad[data-active=true]").length===6','chord');
  await evaluate(`for(const code of ['KeyA','KeyS','KeyD','KeyF','KeyG','Space'])document.dispatchEvent(new KeyboardEvent('keyup',{code}))`);
  await at(1.26);
  await evaluate(`window.touch=(type,i,x=0)=>document.querySelectorAll('.pad')[i].dispatchEvent(new PointerEvent(type,{pointerType:'touch',pointerId:i+2,bubbles:true,clientX:x}));
    for(let i=0;i<6;i++)touch('pointerdown',i);
    touch('pointermove',5,70)`);
  await wait('document.querySelectorAll(".pad[data-active=true]").length===6 && !document.querySelector("#free-flash").hidden','touch FREE');
  await shot('chord');
  await evaluate(`for(let i=0;i<6;i++)touch(i%2?'pointercancel':'pointerup',i)`);
  await wait('!document.querySelector(".pad[data-active=true]")','release');
  await at(2);
  await evaluate("touch('pointerdown',5);touch('pointermove',5,-50);touch('pointerup',5)");
  await new Promise(resolve=>setTimeout(resolve,6700));
  await wait('document.body.dataset.page==="results"','end');
  await shot('results');
  await click('#save-log');
  const log=await evaluate('logText.then(JSON.parse)');
  assert.equal(log.format,'rhythm-audio-lab-input');
  assert.equal(log.version,2);
  assert.ok(log.inputs.some(i=>i.freeSounds?.length) && log.inputs.some(i=>i.kind==='swipe' && i.sounds.length));
  assert.equal(Object.values(log.summary.counts).reduce((a,b)=>a+b),21);
  assert.ok(log.summary.score>0);
  console.log(name,log.summary);
  await click('#retry');
  await wait('document.body.dataset.state==="playing" && document.querySelector("#score").textContent==="0"','retry');
  await click('#stop');
  await wait('document.body.dataset.page==="home"','home');
}
