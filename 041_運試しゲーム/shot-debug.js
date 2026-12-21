'use strict';
const ShotDebug=(()=>{
  const $=id=>document.getElementById(id);
  const active=new URLSearchParams(location.search).get('physics')==='1';
  const scrub=$('scrub'),dialog=$('physicsLab');
  let result,lastTime,frameCount,started;
  function resetClock(){started=null;frameCount=0;lastTime=-1;}
  function capture(data){
    result=data;
    data.constants={dt:ShotPhysics.dt,g:ShotPhysics.g,drag:ShotPhysics.k,mass:ShotPhysics.m,
      radius:ShotPhysics.R,inertia:ShotPhysics.I,decks:ShotPhysics.decks};
    resetClock();
    if(!active)return;
    $('inspectShot').hidden=false;
    scrub.max=Math.max(0,(data.shot?.frames.length||0)-1);
    scrub.value=0;
    data.renderRuns=[];
  }
  function overlay(c,shot,x,y,elapsed){
    if(!active||shot!==result?.shot)return;
    const now=performance.now(),t=elapsed+shot.impact;
    if(t<lastTime)resetClock();
    if(started===null){
      started=now;
      result.renderRuns.push({rate:main.dataset.state==='slow'?.5:1,frames:0,fps:0});
    }
    const run=result.renderRuns.at(-1);
    run.frames=++frameCount;
    if(now>started)run.fps=1000*(frameCount-1)/(now-started);
    lastTime=t;
    if(!$('vectors').checked)return;
    c.beginPath();c.strokeStyle='#23506c99';c.lineWidth=2;
    for(const f of shot.frames)c.lineTo(f.x,f.y);
    c.stroke();
    for(const h of shot.hits)if(h.j>1){
      c.beginPath();c.arc(h.x,h.y,4,0,Math.PI*2);c.fillStyle='#fc4252';c.fill();
    }
    const v=Replay.sample({frames:shot.frames,channels:['vx','vy']},t);
    const dir=Math.atan2(v.vy,v.vx),endX=x+v.vx*.28,endY=y+v.vy*.28;
    c.strokeStyle='#95296e';c.lineWidth=3;c.beginPath();c.moveTo(x,y);c.lineTo(endX,endY);
    for(const a of [-.5,.5]){
      c.moveTo(endX,endY);c.lineTo(endX-9*Math.cos(dir+a),endY-9*Math.sin(dir+a));
    }
    c.stroke();
  }
  const fmt=n=>n.toFixed(3);
  function inspect(){
    const {shot}=result;
    if(!shot){$('bodyInfo').textContent='探索失敗。採用条件なし';return;}
    const f=shot.frames[Number(scrub.value)];
    const h=shot.hits.findLast(hit=>hit.t<=f.t+1e-9);
    $('bodyInfo').textContent=[
      't '+fmt(f.t)+' s   底の中心まで '+fmt(f.distance),
      'X / Y   '+fmt(f.x)+' / '+fmt(f.y),
      'VX / VY '+fmt(f.vx)+' / '+fmt(f.vy),
      '速さ '+fmt(Math.hypot(f.vx,f.vy)),
      '外力 AX / AY '+fmt(f.ax)+' / '+fmt(f.ay),
      '角度 / ω '+fmt(f.angle)+' / '+fmt(f.w),
      '運動 / 位置 E '+fmt(f.kinetic)+' / '+fmt(f.potential),
      '累積摩擦損失 '+fmt(f.friction),
      h?'直近接触 '+h.kind+' '+fmt(h.t)+' s  法線 ('+fmt(h.nx)+', '+fmt(h.ny)+') J '+fmt(h.j):'接触なし'
    ].join('\n');
  }
  $('inspectShot').onclick=()=>{
    const {raw,shot,trials,delta,searchMs,physicsMs,probes,route,renderRuns}=result;
    const vec=p=>[p.vx,p.vy,p.w].map(fmt).join(' / ');
    $('shotInfo').textContent=[
      'NEW '+route+'　候補成功 '+trials.filter(v=>v.success).length+' / '+trials.length+'　予測 '+probes,
      shot?'ゴール X '+shot.goal+'　探索段階 '+result.best.stage:'採用候補なし',
      '探索累計 '+result.rate,
      '探索 '+fmt(searchMs)+' ms　計算 '+fmt(physicsMs)+' ms',
      '発射 VX / VY / ω '+vec(raw),
      shot?'採用 '+vec(shot.initial)+'　Δ速さ '+fmt(100*delta.speed)+'%　Δ角度 '+fmt(delta.degrees)+'°':'',
      ...renderRuns.map(r=>r.rate+'倍 '+fmt(r.fps)+' FPS')
    ].join('\n');
    if(shot)scrub.value=String(Math.max(0,shot.frames.findLastIndex(f=>f.t<=lastTime)));
    inspect();dialog.showModal();
  };
  scrub.oninput=inspect;
  $('saveShot').onclick=()=>{
    const a=document.createElement('a');
    a.download='physics-'+result.route+'-'+Date.now()+'.json';
    a.href=URL.createObjectURL(new Blob([JSON.stringify(result)],{type:'application/json'}));
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  };
  return {capture,overlay,resetClock};
})();
