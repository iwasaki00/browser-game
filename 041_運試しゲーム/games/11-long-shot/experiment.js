'use strict';
(()=>{
  if(!legacy)return;
  const canvas=document.querySelector('#launch'),tabs=[...document.querySelectorAll('#variants button')];
  let route='A',pointer,origin;
  const engines=[...document.querySelectorAll('#engines [data-engine]')];
  const repeat=document.querySelector('#samePull'),hint=document.querySelector('#hint span');
  let engine=new URLSearchParams(location.search).get('engine')==='OLD'?'OLD':'NEW';
  let lastPull,world;
  function lock(busy){
    for(const b of [...tabs,...engines])b.disabled=busy;
    for(const b of engines)b.setAttribute('aria-pressed',String(b.dataset.engine===engine));
    repeat.disabled=busy||!lastPull;
  }
  lock(false);
  function updateStats(record,event){
    try{
      const key=(record.engine==='NEW'?'luck.physics.':'luck.long.')+record.route;
      const stats=JSON.parse(localStorage.getItem(key)??'{"plays":0,"seconds":0,"replays":0}');
      const count=n=>Number.isSafeInteger(n)&&n>=0;
      if(!stats||!count(stats.plays)||!count(stats.replays)||
        !Number.isFinite(stats.seconds)||stats.seconds<0)return;
      // Older records only counted completed replays.
      stats.starts??=stats.replays;
      if(!count(stats.starts))return;
      if(event==='start')stats.starts++;
      else if(event==='finish'){
        stats.replays++;
        stats.starts=Math.max(stats.starts,stats.replays);
      }else {stats.plays++;stats.seconds+=record.length;}
      localStorage.setItem(key,JSON.stringify(stats));
    }catch{/* Storage may be disabled. Keep the game playable. */}
  }
  const experiment={
    id:'11',name:'実験ラボ：超ロングショット',hint:'ボールを引っ張って離そう',
    model:LongShot,target:canvas,effect:sound.darts,
    draw(frame,elapsed){drawLong(frame,elapsed,elapsed===undefined?null:world);},
    cancel(){
      const id=pointer;
      pointer=undefined;
      if(id!=null&&canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
      lock(false);
    },
    replayStarted(record){
      lock(true);
      ShotDebug.resetClock();
      updateStats(record,'start');
    },
    complete(record,slow){
      lock(false);
      updateStats(record,slow?'finish':'play');
    }
  };
  const entry=document.createElement('a');
  entry.id='experiment';entry.href='#experiment';
  entry.innerHTML='<img alt="" src="games/11-long-shot/long.svg"><span><small>11</small><strong>実験ラボ：超ロングショット</strong><b>PLAY ▸</b></span>';
  entry.onclick=e=>{e.preventDefault();select(experiment);};
  document.querySelector('#cards').append(entry);
  for(const b of engines)b.onclick=()=>{
    if(!['ready','done'].includes(main.dataset.state))return;
    engine=b.dataset.engine;
    hint.textContent=experiment.hint;
    lock(false);tape=null;reset();
  };
  for(const b of tabs)b.onclick=()=>{
    if(!['ready','done'].includes(main.dataset.state))return;
    route=b.dataset.route;
    hint.textContent=experiment.hint;
    tabs.forEach(tab=>tab.setAttribute('aria-pressed',String(tab===b)));
    tape=null;reset();
  };
  function point(e){
    const r=canvas.getBoundingClientRect();
    return [(e.clientX-r.left)*340/r.width,(e.clientY-r.top)*500/r.height];
  }
  function position(e){
    const [x,y]=point(e);
    return LongShot.pull(x-origin[0],y-origin[1]);
  }
  canvas.oncontextmenu=e=>e.preventDefault();
  canvas.onpointerdown=e=>{
    if(current!==experiment||main.dataset.state!=='ready'||!e.isPrimary||e.button!==0)return;
    const [x,y]=point(e);
    if(Math.hypot(x-104,y-322)>36)return;
    e.preventDefault();sound.unlock();
    pointer=e.pointerId;origin=[x,y];
    canvas.setPointerCapture(pointer);
    main.dataset.state='held';
    lock(true);
    drawLong(LongShot.start);
  };
  canvas.onpointermove=e=>{if(pointer===e.pointerId)drawLong(position(e));};
  canvas.onpointercancel=canvas.onlostpointercapture=e=>{
    if(e.pointerId===pointer){experiment.cancel();reset();}
  };
  canvas.onpointerup=e=>{
    if(e.pointerId!==pointer)return;
    pointer=undefined;
    fire(position(e));
  };
  repeat.onclick=()=>{
    if(lastPull&&['ready','done'].includes(main.dataset.state))fire(lastPull);
  };
  function fire(from){
    lastPull=from;
    hint.textContent=experiment.hint;
    world=null;
    lock(true);
    sound.unlock();
    if(engine==='OLD')tape=Replay.record(LongShot.launch(route,from));
    else{
      const data=ShotPhysics.search(route,from);
      world=data.shot;
      data.rate='保存不可';
      try{
        const key='luck.search.'+route;
        const r=JSON.parse(localStorage.getItem(key)??'{"attempts":0,"successes":0}');
        r.attempts++;if(world)r.successes++;
        localStorage.setItem(key,JSON.stringify(r));
        data.rate=r.successes+' / '+r.attempts+' ('+(100*r.successes/r.attempts).toFixed(1)+'%)';
      }catch{/* The full trial remains available in DEBUG LAB. */}
      ShotDebug.capture(data);
      if(!world){
        tape=null;lock(false);reset();
        hint.textContent='探索失敗。引き方を変えてみよう';
        return;
      }
      const {frames,impact,length,hits}=world;
      const cues=[{name:'throw',time:0}];
      for(const h of hits)if(h.j>6&&h.t<impact-.035&&h.t-cues.at(-1).time>.055)
        cues.push({name:'rail',time:h.t});
      tape={frames,channels:['x','y','angle'],impact,length,cues,finish:'bull1'};
    }
    tape.route=route;tape.engine=engine;
    run(false);
  }
})();
