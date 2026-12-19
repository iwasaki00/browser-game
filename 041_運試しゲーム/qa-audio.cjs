const assert=require('node:assert/strict');
const {launch,open,save,point}=require('./qa-browser.cjs');
const trial=process.argv.includes('--before');
async function check(b){
  const p=await open(b,[390,844]);
  const result=await p.evaluate(()=>({
    live:!!(window.AudioContext||window.webkitAudioContext),
    offline:!!(window.OfflineAudioContext||window.webkitOfflineAudioContext)
  }));
  if(result.live){
    await p.evaluate(()=>{
      const Base=window.AudioContext||window.webkitAudioContext;
      window.contexts=[];
      window.AudioContext=class extends Base {
        constructor(){super();contexts.push(this);}
      };
      window.sources=0;
      for(const proto of [OscillatorNode.prototype,AudioBufferSourceNode.prototype]) {
        const start=proto.start;
        proto.start=function(...args){sources++;return start.apply(this,args);};
      }
    });
    await p.locator('#cards button').nth(7).tap();
    await p.touchscreen.tap(...await point(p));
    await p.waitForFunction(()=>sources>0);
    await p.locator('#sound').tap();
    result.muted=await p.evaluate(async()=>{
      const before=sources;
      for(const g of games)g.effect('complete');
      await new Promise(r=>setTimeout(r,60));
      return {extra:sources-before,old:contexts[0].state};
    });
    await p.locator('#sound').tap();
    result.unmuted=await p.evaluate(()=>[contexts[0].state,contexts.length]);
    await p.locator('#home').tap();
    assert.equal(result.muted.extra,0);
    assert.deepEqual(result.unmuted,['closed',2]);
    await p.reload();
  }
  if(result.offline){
    result.levels=await p.evaluate(async()=>{
      const Audio=window.OfflineAudioContext||window.webkitOfflineAudioContext;
      let seed=1300;
      Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
      const results={};
      const notes={knock:'',rustle:'',chime:'',bottle:'land',hoops:'swish',pool:'pocket',
        puzzle:'complete',usb:'click',darts:'bull2',cable:'tidy',overload:'land',exit:'slide'};
      for(const [key,name] of Object.entries(notes)){
        const ctx=new Audio(1,33600,48000);
        window.AudioContext=function(){return ctx};
        ctx.resume=()=>Promise.resolve();
        // The offline renderer has no physical device to close.
        ctx.close=()=>Promise.resolve();
        if(key==='exit') {
          select(games[7]);sound.unlock();sound.usb(name);
          document.querySelector('#home').click();
        } else {
          const s=createSound({});s.unlock();
          if(key==='overload')for(let i=0;i<12;i++)s.bottle(name);
          else s[key](name);
        }
        const data=(await ctx.startRendering()).getChannelData(0);
        const peak=Math.max(...data.map(Math.abs)),rms=Math.sqrt(data.reduce((v,n)=>v+n*n,0)/data.length);
        results[key]={peak,rms};
      }
      return results;
    });
  }
  assert.deepEqual(p.failures,[]);await p.close();return result;
}
(async()=>{
  const report={};
  for(const engine of ['chromium','webkit']){
    const b=await launch(engine);
    try {report[engine]=await check(b);}
    finally {await b.close();}
  }
  save(trial?'audio-before.json':'audio.json',report);
  console.log(JSON.stringify(report));
  for(const r of Object.values(report))if(r.offline)
    for(const [k,v] of Object.entries(r.levels))assert(k==='exit'?v.peak===0:v.peak>0&&v.peak<.71,k);
})().catch(e=>{console.error(e);process.exitCode=1});
