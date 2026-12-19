const assert=require('node:assert/strict');
const {launch,open,point,sizes,url,save}=require('./qa-browser.cjs');

async function geometry(p) {
  return p.evaluate(()=>{
    const r=field.getBoundingClientRect();
    return {w:innerWidth,h:innerHeight,dpr:devicePixelRatio,zoom:visualViewport.scale,
      overflow:document.documentElement.scrollWidth-innerWidth,
      aspect:r.width/r.height,scroll:[scrollX,scrollY],fits:r.left>=0&&r.top>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1};
  });
}
async function run(b,engine,[w,h]){
  const p=await open(b,[w,h],2);
  const result={engine,w,views:[],actions:[]};
  await p.locator('#sound').tap();
  await p.locator('#cards button').first().tap();
  const state=()=>p.evaluate(()=>main.dataset.state);
  const next=async()=>{
    await p.waitForFunction(()=>main.dataset.state==='done',null,{timeout:18000});
    assert.deepEqual(await p.evaluate(()=>[scrollX,scrollY,document.querySelector('#sound').getAttribute('aria-pressed')]),[0,0,'false']);
    await p.locator('#again').tap();
    assert.equal(await state(),'ready');
  };
  await p.evaluate(()=>{
    window.events=[];
    for(const type of ['click','pointerdown','pointercancel','pointerup'])
      document.addEventListener(type,e=>events.push([type,e.target.id,e.pointerId,e.pointerType,main.dataset.state]),true);
    const choose=Variety.choose;
    window.inputs=[];
    Variety.choose=(g,x,y,...rest)=>{inputs.push([x,y]);return choose(g,x,y,...rest);};
  });
  const [x,y]=await point(p);
  await p.mouse.move(x,y);await p.mouse.down();
  assert.equal(await state(),'held');
  await p.evaluate(()=>{
    const [,target,pointerId,pointerType]=events.at(-1);
    document.getElementById(target).dispatchEvent(new PointerEvent('pointercancel',{pointerId,pointerType,bubbles:true}));
  });
  await p.mouse.up();
  assert.equal(await state(),'ready');
  assert.equal(await p.evaluate(()=>inputs.length),0);
  for(const [name,dx,dy,steps,pause] of [
    ['short',2,-2,1,0],['fast-edge',w-1-x,1-y,2,0],
    ['slow-diagonal',-50,110,16,22],['hold-release',0,60,5,0]]){
    await p.mouse.move(x,y);await p.mouse.down();
    for(let j=1;j<=steps;j++){
      await p.mouse.move(x+dx*j/steps,y+dy*j/steps);
      if(pause)await p.waitForTimeout(pause);
    }
    if(name==='hold-release')await p.waitForTimeout(160);
    await p.mouse.up();
    assert.equal(await state(),'playing');
    const v=await p.evaluate(()=>inputs.at(-1));
    if(name==='hold-release')assert.deepEqual(v,[0,0]);
    else assert(Math.hypot(...v)>0,name);
    result.actions.push({name,v});
    await next();
  }
  await p.evaluate(()=>events.length=0);
  await p.touchscreen.tap(x,y);
  await p.touchscreen.tap(x,y);
  await p.touchscreen.tap(x,y);
  await p.waitForTimeout(350);
  assert.equal(await p.evaluate(()=>inputs.length),5);
  assert.equal(await state(),'playing');
  const clicks=await p.evaluate(()=>events.filter(e=>e[0]==='click'));
  result.tapClicks=clicks;
  assert(!clicks.some(e=>['again','watch','next','home','sound'].includes(e[1])));
  for(const [width,height] of [[h,w],[w,h-105],[w,h+40],[w,h]]) {
    await p.setViewportSize({width,height});await p.waitForTimeout(80);
    const g=await geometry(p);result.views.push(g);
    assert(g.fits&&g.overflow<=1&&Math.abs(g.aspect-.68)<.002);
  }
  await next();
  if(engine==='chromium'){
    const c=await p.context().newCDPSession(p);
    const fire=(type,touchPoints=[])=>c.send('Input.dispatchTouchEvent',{type,touchPoints});
    await fire('touchStart',[{x,y,id:1}]);await fire('touchCancel');
    assert.equal(await state(),'ready');
    await fire('touchStart',[{x,y,id:1}]);
    await fire('touchStart',[{x,y,id:1},{x:x+8,y:y+5,id:2}]);
    await fire('touchMove',[{x:1,y:h-3,id:1},{x:x+10,y:y+7,id:2}]);
    await fire('touchEnd');
    assert.equal(await state(),'playing');
    assert.equal(await p.evaluate(()=>inputs.length),6);
    await next();
    await c.send('Emulation.setPageScaleFactor',{pageScaleFactor:1.25});
    result.scale=(await geometry(p)).zoom;
    await c.send('Emulation.setPageScaleFactor',{pageScaleFactor:1});
  }
  // Check that leaving in the middle of a throw cancels future RAF/cues.
  await p.touchscreen.tap(x,y);
  await p.locator('#home').tap();
  const previous=await p.evaluate(()=>Variety.read('01').length);
  await p.waitForTimeout(4900);
  assert.equal(await state(),'home');
  assert.equal(await p.evaluate(()=>Variety.read('01').length),previous);
  await p.reload();
  assert.equal(await p.evaluate(()=>Variety.read('01').length),previous);
  await p.goto(url+'lab.html');
  await p.goBack();assert.equal(await state(),'home');
  await p.goForward();assert.equal(await p.locator('#game option').count(),10);
  await p.goBack();
  assert.equal(await p.locator('#cards button').count(),10);
  assert.deepEqual(p.failures,[]);
  await p.close();
  return result;
}
(async()=>{
  const results=[];
  for(const engine of ['chromium','webkit']){
    const b=await launch(engine);
    try{
      for(const s of sizes) {
        const row=await run(b,engine,s);
        results.push(row);save('controls.json',results);
        console.log(engine,s[0],row.actions,row.tapClicks.length);
      }
    }finally{await b.close();}
  }
})().catch(e=>{console.error(e);process.exitCode=1});
