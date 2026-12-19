// Compare the same physical viewport at three device scale / CSS width pairs.
const {launch,open,point,save}=require('./qa-browser.cjs');
const assert=require('node:assert/strict');
(async()=>{
  const report=[];
  for(const engine of ['chromium','webkit']){
    const b=await launch(engine);
    try {
      for(const [width,height,dpr] of [[400,800,1],[320,640,1.25],[400,800,3]]){
        const p=await open(b,[width,height],dpr);
        await p.locator('#cards button').last().tap();
        await p.touchscreen.tap(...await point(p));
        assert.equal(await p.evaluate(()=>main.dataset.state),'playing');
        const metrics=await p.evaluate(()=>{
          const r=field.getBoundingClientRect();
          return {dpr:devicePixelRatio,ratio:r.width/r.height,overflow:document.documentElement.scrollWidth-innerWidth,
            pointer:typeof PointerEvent,canvas:!!document.querySelector('#cord').getContext('2d')};
        });
        assert(Math.abs(metrics.ratio-.68)<.002&&metrics.overflow<=1&&metrics.canvas&&metrics.pointer==='function');
        const png=await p.screenshot();
        const physical=png.readUInt32BE(16);
        assert(Math.abs(physical-width*dpr)<=1);
        assert.deepEqual(p.failures,[]);
        report.push({engine,width,height,dpr,physical,...metrics});
        await p.close();
      }
    } finally{await b.close();}
  }
  save('scale.json',report);console.log(report);
})().catch(e=>{console.error(e);process.exitCode=1});
