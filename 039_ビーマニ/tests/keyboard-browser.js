import assert from 'node:assert/strict';
import {mkdir,writeFile,mkdtemp,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';
import {execFileSync} from 'node:child_process';

export async function keyboardCheck({send,evaluate,wait,click,url,name}){
  const dir='reports/v0.9.7.4';
  await mkdir(dir,{recursive:true});
  const shot=async key=>{
    const {data}=await send('Page.captureScreenshot',{format:'png'});
    await writeFile(join(dir,name+'-'+key+'.png'),Buffer.from(data,'base64'));
  };
  const size=async(width,height,mobile=true)=>{
    await send('Emulation.setDeviceMetricsOverride',{width,height,mobile,deviceScaleFactor:mobile?2:1});
    await send('Emulation.setTouchEmulationEnabled',{enabled:mobile});
    await delay(140);
  };
  await send('Page.navigate',{url:new URL('player/',url).href});
  await wait('document.querySelectorAll(".pad").length===6','keyboard ready');
  await size(390,844);
  await send('Page.bringToFront');
  const selectValue='document.querySelector("#keyboard-layout").value';
  assert.equal(await evaluate(selectValue),'piano');
  const choose=async (mode,home=false)=>{
    await click(home?'[data-open=prefs]':'#more');
    await wait('document.querySelector("#prefs").open','settings');
    await evaluate(`(()=>{
      const e=document.querySelector('#keyboard-layout');
      if(e.disabled) throw Error('disabled');
      e.value='${mode}';e.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await delay(100);
    if(home) await shot('settings');
    await click('#prefs .close-dialog');
    assert.equal(await evaluate('document.querySelector("#keyboard-preview").dataset.layout'),mode);
    if(!home) await wait(`document.querySelector('#pads').dataset.layout==='${mode}'`,'drawn');
  };
  await choose('equal',true);
  await evaluate('window.beforeReload=true');
  await send('Page.reload',{ignoreCache:true});
  await delay(400);
  await wait('!window.beforeReload && document.querySelectorAll(".pad").length===6','reload');
  assert.equal(await evaluate(selectValue),'equal');
  const {root}=await send('DOM.getDocument');
  const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#zip'});
  await send('DOM.setFileInputFiles',{nodeId,files:[await realpath('songs/demo-ja/v1/song.zip')]});
  await wait('!document.querySelector("#play").disabled','ZIP');
  const state=s=>'document.body.dataset.state==="'+s+'"';
  const at=s=>'Number(document.querySelector("#position").dataset.frame)>='+Math.round(s*48000);
  const visible=async()=>{
    if(await evaluate('document.hidden')){
      await send('Page.bringToFront');
      await wait('!document.hidden','visible');
      if(await evaluate(state('interrupted'))) await click('#play');
    }
  };
  const start=async selector=>{
    await visible();await click(selector);
    await wait(state('playing'),'play');
    await wait(at(.1),'clock');
  };
  await start('#play');
  await wait(at(1.14),'white blue scratch');
  await shot('notes');
  await click('#pause');
  await wait(state('paused'),'paused');
  const measurements=[];
  const position='document.querySelector("#position").dataset.frame';
  await evaluate('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))');
  const frozen=await evaluate(position);
  for(const [w,h] of [[320,568],[375,812],[390,844],[1366,768]]){
    await size(w,h,w<600);
    for(const layout of ['piano','equal']){
      await choose(layout);
      const result=await evaluate(`(async()=>{
        const {keyboardLayout}=await import('./keyboard.js');
        const canvas=document.querySelector('#highway'), rect=canvas.getBoundingClientRect();
        const keys=keyboardLayout(rect.width,canvas.width,document.querySelector('#pads').dataset.layout);
        const centers=[],faces=[],widths=[];
        let error=0;
        for(const [i,pad] of [...document.querySelectorAll('.pad')].entries()){
          const box=pad.getBoundingClientRect(), face=pad.querySelector('.cap,.platter').getBoundingClientRect();
          const cx=rect.x+keys[i].center*rect.width/canvas.width;
          error=Math.max(error,Math.abs(cx-box.x-box.width/2),Math.abs(cx-face.x-face.width/2));
          centers.push(cx);widths.push(box.width);faces.push(face.width);
          for(const x of [box.left+1,cx,box.right-1]) for(const y of [box.top+5,box.bottom-5]){
            if(document.elementFromPoint(x,y)?.closest('.pad')!==pad) throw Error('wrong region '+i+' '+x+','+y);
          }
        }
        return {faces,widths,centers,error,inside:document.querySelector('#pads').getBoundingClientRect().bottom<=innerHeight};
      })()`);
      assert.ok(result.error<.5 && result.inside && Math.min(...result.widths)>=44,JSON.stringify(result));
      if(layout==='equal'){
        for(const values of [result.widths,result.faces]) assert.ok(values.slice(0,5).every(v=>Math.abs(v-values[0])<.04),JSON.stringify(result));
        const piano=measurements.at(-1);
        assert.ok(Math.abs(piano.centers[5]-result.centers[5])<.04 && Math.abs(piano.widths[5]-result.widths[5])<.04);
      } else assert.ok(result.faces[1]<result.faces[0]);
      measurements.push({w,h,layout,...result});
      assert.equal(await evaluate(position),frozen);
      await shot(layout+'-'+w);
    }
  }
  await writeFile(join(dir,name+'-layout.json'),JSON.stringify(measurements,null,2));
  await size(390,844);
  await start('#play');
  assert.ok(await evaluate('document.querySelector("#keyboard-layout").disabled'));
  await click('#pause');
  const check=async indexes=>assert.deepEqual(await evaluate('[...document.querySelectorAll(".pad")].flatMap((p,i)=>p.dataset.active==="true"?[i]:[])'),indexes);
  for(const layout of ['piano','equal']){
    await choose(layout);
    await start('#retry');
    const points=await evaluate(`[...document.querySelectorAll('.pad')].map((el,i)=>{
      const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height*.64,id:i+1}
    })`);
    const touch=(type,touchPoints=[])=>send('Input.dispatchTouchEvent',{type,touchPoints});
    for(let i=0;i<5;i++){
      await touch('touchStart',[points[i]]);
      await check([i]);
      await touch('touchMove',[{...points[i+1],id:points[i].id}]);
      await check([i]);
      await touch('touchEnd');await check([]);
    }
    await touch('touchStart',points);
    await check([0,1,2,3,4]);
    points[5].x-=60;
    await touch('touchMove',points);
    await check([0,1,2,3,4,5]);
    await shot('chord-'+layout);
    await touch('touchCancel');await check([]);
    await click('#pause');
  }
  await size(1366,768,false);
  await start('#retry');
  for(const [i,code] of ['KeyA','KeyS','KeyD','KeyF','KeyG','Space'].entries()){
    await send('Input.dispatchKeyEvent',{type:'keyDown',code});
    await check([i]);
    await send('Input.dispatchKeyEvent',{type:'keyUp',code});
    await check([]);
  }
  await wait(at(1.14),'pc notes');await shot('pc');
  await click('#pause');await size(390,844);
  await start('#retry');
  const record=name==='Chrome' && process.env.LAB_RECORD_KEYS==='1';
  const tmp=record?await mkdtemp(join(tmpdir(),'ral-keys-')):null;
  // Press at the first five demo note times. Verify the actual scoring path.
  await evaluate(`(()=>{
    let i=0;
    function play(){
      const frame=Number(document.querySelector('#position').dataset.frame);
      if(frame>=(i+1)*24000){
        const code=['KeyA','KeyS','KeyD','KeyF','KeyG'][i++];
        for(const type of ['keydown','keyup']) document.dispatchEvent(new KeyboardEvent(type,{code}));
      }
      if(i<5) requestAnimationFrame(play);
    }
    play();
  })()`);
  const begin=Date.now();
  let n=0;
  while(Date.now()-begin<15000 && !await evaluate(state('ended'))){
    await visible();
    if(record && Date.now()-begin<6200){
      const {data}=await send('Page.captureScreenshot',{format:'jpeg',quality:90});
      await writeFile(join(tmp,n+'.jpg'),Buffer.from(data,'base64'));
      n++;
    } else await delay(120);
  }
  await wait(state('ended'),'results');
  const result=await evaluate('({score:document.querySelector("#score").textContent,combo:document.querySelector("#max-combo").textContent})');
  console.log(name,measurements.map(v=>v.error),result);
  assert.equal(result.combo,'5');
  await shot('result');
  if(record) execFileSync('ffmpeg',['-loglevel','error','-y','-framerate',String(n/6.2),'-i',join(tmp,'%d.jpg'),'-pix_fmt','yuv420p','-c:v','libx264','-movflags','+faststart',join(dir,'keyboard.mp4')]);
}
