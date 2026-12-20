'use strict';
(()=>{
  const canvas=document.querySelector('#launch'),tabs=[...document.querySelectorAll('#variants button')];
  let route='A',pointer,origin;
  function updateStats(record,event){
    try{
      const key='luck.long.'+record.route;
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
    model:LongShot,target:canvas,draw:drawLong,effect:sound.darts,
    cancel(){
      const id=pointer;
      pointer=undefined;
      if(id!=null&&canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
      tabs.forEach(b=>b.disabled=false);
    },
    replayStarted(record){
      tabs.forEach(b=>b.disabled=true);
      updateStats(record,'start');
    },
    complete(record,slow){
      tabs.forEach(b=>b.disabled=false);
      updateStats(record,slow?'finish':'play');
    }
  };
  const entry=document.createElement('a');
  entry.id='experiment';entry.href='#experiment';
  entry.innerHTML='<img alt="" src="long.svg"><span><small>11</small><strong>実験ラボ：超ロングショット</strong><b>PLAY ▸</b></span>';
  entry.onclick=e=>{e.preventDefault();select(experiment);};
  document.querySelector('#cards').append(entry);
  for(const b of tabs)b.onclick=()=>{
    if(!['ready','done'].includes(main.dataset.state))return;
    route=b.dataset.route;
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
    tabs.forEach(b=>b.disabled=true);
    drawLong(LongShot.start);
  };
  canvas.onpointermove=e=>{if(pointer===e.pointerId)drawLong(position(e));};
  canvas.onpointercancel=canvas.onlostpointercapture=e=>{
    if(e.pointerId===pointer){experiment.cancel();reset();}
  };
  canvas.onpointerup=e=>{
    if(e.pointerId!==pointer)return;
    pointer=undefined;
    tape=Replay.record(LongShot.launch(route,position(e)));
    tape.route=route;
    run(false);
  };
})();
