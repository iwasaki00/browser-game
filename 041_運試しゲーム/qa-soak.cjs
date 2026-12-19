// Wall-clock endurance, no clock changes or frame substitution.
const {launch,open,point,out,save}=require('./qa-browser.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
  const b=await launch('chromium');
  try {
    const p=await open(b,[390,844]);
    const c=await p.context().newCDPSession(p);
    await c.send('Performance.enable');
    await p.locator('#sound').tap();
    await p.locator('#cards button').first().tap();
    const log=path.join(out,'soak-'+Date.now()+'.jsonl');
    const start=Date.now(),clock=performance.now(),duration=3600000;
    const write=data=>fs.appendFileSync(log,JSON.stringify(data)+'\n');
    write({start:new Date(start),title:await p.title(),browser:b.version()});
    await p.evaluate(()=>{
      let frames=0,max=0,prev=performance.now(),since=prev;
      window.readFrames=()=>{
        const t=performance.now(),fps=1000*frames/(t-since),gap=max;
        frames=max=0;since=t;
        return {fps,gap};
      };
      requestAnimationFrame(function frame(t){
        frames++;max=Math.max(max,t-prev);prev=t;requestAnimationFrame(frame);
      });
    });
    const plays=[],samples=[];
    let next=60000;
    const elapsed=()=>performance.now()-clock;
    async function sample() {
      const {fps,gap}=await p.evaluate(()=>readFrames());
      const stats=Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
      const s={seconds:elapsed()/1000,completed:plays.length,fps,gap,
        heapMiB:stats.JSHeapUsedSize/1048576,nodes:stats.Nodes,listeners:stats.JSEventListeners,
        errors:p.failures.length};
      samples.push(s);write(s);
      if(samples.length%10===0)console.log(s);
    }
    while(elapsed()<duration) {
      const i=plays.length,id=String(i%10+1).padStart(2,'0');
      const state=await p.evaluate(()=>[main.dataset.game,main.dataset.state,document.querySelector('#sound').getAttribute('aria-pressed')]);
      assert.deepEqual(state,[id,'ready','false']);
      const xy=await point(p),t=performance.now();
      await p.touchscreen.tap(...xy);
      await p.waitForFunction(()=>main.dataset.state==='done',null,{timeout:60000});
      const ms=performance.now()-t;
      const [route,length]=await p.evaluate(()=>[tape.route,tape.length]);
      const play={id,route,length,ms,overhead:ms-length*1000};
      plays.push(play);write(play);
      await p.locator('#next').tap();
      if(elapsed()>=next){await sample();next+=60000;}
    }
    const result={start:new Date(start),end:new Date(),elapsed:elapsed()/1000,
      completed:plays.length,samples,errors:p.failures};
    save('soak.json',result);
    assert(result.elapsed>=3600&&samples.length>=60&&!p.failures.length);
    console.log('PASS',result.completed,result.elapsed);
  } finally {await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
