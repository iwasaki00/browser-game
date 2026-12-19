// Real browser, real pointer dispatch and renderer, controlled rAF time.
const {open,launch,point,save}=require('./qa-browser.cjs');
const assert=require('node:assert/strict');
(async()=>{
  const b=await launch('chromium');
  try {
    const p=await open(b,[390,844]),began=Date.now();
    await p.locator('#sound').tap();
    await p.locator('#cards button').first().tap();
    await p.evaluate(()=>{
      let seed=1300;
      Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
      const pending=new Map(),timers=new Set();
      let id=0,runIndex=0,now,rate,reference,refTape,events,expected,n,peakLag=0;
      const check=(ok,label)=>{if(!ok)throw Error(main.dataset.game+' / '+label);};
      window.requestAnimationFrame=fn=>{pending.set(++id,fn);return id;};
      window.cancelAnimationFrame=k=>pending.delete(k);
      const delay=window.setTimeout.bind(window),clear=window.clearTimeout.bind(window);
      window.setTimeout=(fn,d,...args)=>{
        const k=delay(()=>{timers.delete(k);fn(...args);},d);
        timers.add(k);return k;
      };
      window.clearTimeout=k=>{timers.delete(k);clear(k);};
      const play=Replay.play;
      Replay.play=(t,speed,draw,sound,done,rim)=>{
        check(!pending.size,'stale callback before playback');
        rate=speed;n=0;events=[];
        if(rate===1){reference=[];refTape=t;runIndex++;}
        else check(t===refTape,'record replaced');
        expected=t.cues.map(c=>[c.name,c.time]);
        if(t.rim!=null)expected.push(['rim',t.rim]);
        expected.push([t.finish||'finish',t.impact]);
        expected.sort((a,b)=>a[1]-b[1]);
        function emit(name) {
          const [event,at]=expected[events.length]||[];
          const lag=now*rate-at*1000;
          check(event===name&&lag>=-.001&&lag<=1000/60*rate+.001,'audio '+name+' '+lag);
          peakLag=Math.max(peakLag,lag);events.push(name);
        }
        return play(t,rate,(pose,time)=>{
          if(rate===1)reference.push(JSON.stringify([pose,time]));
          else if(n%2===0)check(reference[n/2]===JSON.stringify([pose,time]),'pose mismatch '+n);
          draw(pose,time);
        },name=>{emit(name||'finish');sound(name);},done,()=>{emit('rim');rim?.();});
      };
      window.drive=(game,slow)=>{
        check(main.dataset.game===game&&main.dataset.state===(slow?'slow':'playing'),'state');
        check(rate===(slow?.5:1),'rate');
        check(document.querySelector('#sound').getAttribute('aria-pressed')==='false','mute lost');
        const count=Math.ceil(tape.length*60/rate);
        for(n=0;n<=count;n++){
          now=n*1000/60;
          check(pending.size===1,'RAF '+n);
          const fn=pending.values().next().value;pending.clear();fn(now);
        }
        check(!pending.size&&!timers.size&&main.dataset.state==='done','unfinished');
        check(events.length===expected.length,'missing audio cue');
        const history=Variety.read(game);
        check(history.length===Math.ceil(runIndex/10),'duplicate history');
        return {route:tape.route,frames:count+1,events:events.length,peakLag};
      };
    });
    const stats={passes:0,replays:0,frames:0,cues:0,perGame:{},peakLag:0};
    for(let round=0;round<100;round++){
      for(let game=1;game<=10;game++) {
        const id=String(game).padStart(2,'0');
        const xy=await point(p);
        await p.touchscreen.tap(...xy);
        const play=await p.evaluate(id=>drive(id,false),id);
        await p.locator('#watch').tap();
        const slow=await p.evaluate(id=>drive(id,true),id);
        assert.equal(play.events,slow.events);assert.equal(play.route,slow.route);
        stats.passes++;stats.replays++;stats.frames+=play.frames+slow.frames;
        stats.cues+=play.events+slow.events;stats.peakLag=slow.peakLag;
        const g=stats.perGame[id]??={};g[play.route]=(g[play.route]||0)+1;
        await p.locator('#next').tap();
      }
      assert.deepEqual(await p.evaluate(()=>[main.dataset.game,main.dataset.state]),['01','ready']);
      assert.deepEqual(p.failures,[]);
      stats.elapsed=(Date.now()-began)/1000;save('load.json',stats);
      if(round%10===9)console.log(round+1,stats.elapsed);
    }
    console.log('PASS',stats.passes,stats.replays,stats.frames);
  } finally {await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
