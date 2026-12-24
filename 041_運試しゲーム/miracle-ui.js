'use strict';
const LabShot=(()=>{
  const $=id=>document.getElementById(id),canvas=document.querySelector('canvas');
  const sound=createSound($('sound')),dt=ShotPhysics.dt;
  const fmt=v=>v.toFixed(2),route=()=>$('stage').value,mode=()=>$('camera').value;
  let dx=-48,dy=32,t=0,rate=1,s,view,cues=[],request=null,last,start,frames,drag,fps=0;
  $('sound').addEventListener('click',()=>$('sound').textContent=$('sound').ariaPressed==='true'?'音 ON':'消音');
  function pause(){
    cancelAnimationFrame(request);request=null;$('play').textContent='PLAY';sound.stop();
  }
  function paint(){
    if(!s)return;
    MiracleView.render(canvas,s,view,t);
    $('guide').hidden=t>0||request!==null;
    $('time').value=fmt(t)+' / '+fmt(s.length)+'s';$('seek').value=t;
    if(!$('debug').hidden){
      const f=s.frames[Math.min(s.frames.length-1,Math.round(t/dt))],r=s.result;
      $('debug').textContent=[
        route()+'  X '+fmt(dx)+' Y '+fmt(dy)+'  '+fmt(fps)+' fps',
        'V '+fmt(f.vx)+' / '+fmt(f.vy)+'  ω '+fmt(f.w),
        'Δv '+fmt(100*r.delta.speed)+'%  Δθ '+fmt(r.delta.degrees)+'°',
        'E '+fmt(f.ke+f.pe)+'  目標 '+s.goal,
        '探索 '+r.trials.length+'件  '+fmt(r.searchMs+r.physicsMs)+' ms',
        cues.filter(q=>q.t<=t).map(q=>q.name+' '+fmt(q.t)).join(' ')
      ].join('\n');
    }
  }
  function camera(){if(s){view=MiracleView.camera(s,mode());paint();}}
  function load(){
    pause();t=0;fps=0;drag=null;
    const id=route(),p=LongShot.pull(dx,dy),r=id.startsWith('M')?Miracle.search(id,p):ShotPhysics.search(id,p);
    s=r.shot?MiracleView.read(id,r):null;
    $('error').hidden=!!s;canvas.style.visibility=s?'visible':'hidden';
    for(const name of ['reset','play','replay','next','back','seek','rate'])$(name).disabled=!s;
    if(!s){
      $('time').value='—';$('guide').hidden=true;$('debug').hidden=true;$('inspect').ariaPressed='false';
      $('error').textContent='探索失敗　入力を変更してください。';
      try{
        const key='luck.miracle.failures',rows=JSON.parse(localStorage.getItem(key)??'[]');
        rows.push({id,dx,dy,trials:r.trials,at:Date.now()});localStorage.setItem(key,JSON.stringify(rows));
      }catch{$('error').textContent+=' 記録を保存できません。';}
      return;
    }
    $('seek').max=s.length;cues=MiracleView.cues(s);camera();
  }
  function seek(time){pause();t=Math.min(s.length,Math.max(0,time));paint();}
  function tick(now){
    const before=t;t=Math.min(s.length,t+Math.max(0,now-last)*rate/1000);last=now;
    for(const q of cues)if(q.t>before&&q.t<=t){
      if(q.name==='ground')sound.cable('tap');else sound.darts(q.name);
    }
    if(now>start)fps=++frames*1000/(now-start);
    paint();
    if(t<s.length)request=requestAnimationFrame(tick);
    else{request=null;$('play').textContent='PLAY';}
  }
  function play(){
    if(!s||drag||request!==null)return;
    if(t>=s.length)t=0;
    sound.unlock();if(t===0)sound.darts('throw');
    frames=0;last=start=performance.now();$('play').textContent='一時停止';
    request=requestAnimationFrame(tick);
  }
  $('play').onclick=()=>request===null?play():pause();
  $('replay').onclick=()=>{seek(0);play();};
  $('reset').onclick=()=>seek(0);$('back').onclick=()=>seek(t-dt);$('next').onclick=()=>seek(t+dt);
  $('seek').oninput=()=>seek(Number($('seek').value));
  $('slow').onclick=()=>{rate=rate===1?.5:1;$('slow').ariaPressed=String(rate===.5);};
  $('inspect').onclick=()=>{$('debug').hidden=!$('debug').hidden;$('inspect').ariaPressed=String(!$('debug').hidden);paint();};
  $('stage').onchange=load;$('camera').onchange=camera;
  const setup=$('setup'),inputs=setup.querySelector('form').elements;
  $('input').onclick=()=>{pause();inputs.dx.value=dx;inputs.dy.value=dy;setup.returnValue='';setup.showModal();};
  setup.onclose=()=>{if(setup.returnValue==='apply'){dx=+inputs.dx.value;dy=+inputs.dy.value;load();}};
  function pull(e){
    const scale=340/canvas.clientWidth;
    return [e.clientX-drag.x,e.clientY-drag.y].map(v=>Math.round(Math.max(-500,Math.min(500,v*scale))));
  }
  canvas.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||drag||request!==null)return;
    e.preventDefault();seek(0);drag={id:e.pointerId,x:e.clientX,y:e.clientY};
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    const [a,b]=pull(e),p=LongShot.pull(a,b);
    // Keep the current projection through the pull. Ease the launch anchor
    // toward the new starting view as the hand moves.
    const original=s.frames[0],eye={...view.frames[0]};
    const blend=Math.min(1,Math.hypot(a,b)/78);
    eye.x+=blend*(p.x-original.x);eye.y+=blend*(p.y-original.y);
    const still={...s,tape:{frames:[{...p,t:0},{...p,t:1}],channels:['x','y','angle']},frames:[{...p,t:0}]};
    CinemaView.render(canvas,still,{frames:[eye,{...eye,t:1}],channels:['x','y','z']},0);
    const c=canvas.getContext('2d');
    c.strokeStyle='#7e3c35';c.lineWidth=4;c.beginPath();
    for(const [x,y] of [[81,321],[p.x,p.y],[127,321]])c.lineTo(170+(x-eye.x)*eye.z,canvas.height/4+(y-eye.y)*eye.z);
    c.stroke();
  };
  canvas.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return;
    [dx,dy]=pull(e);drag=null;load();play();
  };
  canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(drag?.id===e.pointerId){drag=null;paint();}};
  canvas.oncontextmenu=e=>e.preventDefault();
  new ResizeObserver(()=>{
    canvas.height=Math.round(680*canvas.clientHeight/canvas.clientWidth);paint();
  }).observe(canvas.parentElement);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  const key='luck.miracle.v1',drafts=new Map(),notes=document.querySelector('textarea'),dialog=$('rating');
  const fields=['物理的な自然さ','大ジャンプの迫力','反射の意外性','転がりの気持ちよさ','ゴール前の期待感','成功時の爽快感','もう一度見たい度'].map(name=>{
    const label=document.createElement('label'),input=document.createElement('select');
    input.required=true;input.add(new Option('未評価',''));
    for(let i=1;i<=5;i++)input.add(new Option(String(i)));
    label.append(name,input);$('fields').append(label);return input;
  });
  const config=()=>({stage:route(),camera:mode(),dx,dy});
  const identity=()=>JSON.stringify(config());
  function read(){
    const rows=JSON.parse(localStorage.getItem(key)??'[]');
    if(!Array.isArray(rows)||!rows.every(r=>r.scores?.length===7&&r.scores.every(n=>Number.isInteger(n)&&n>=1&&n<=5)))throw Error();
    return rows;
  }
  function means(){
    const area=document.querySelector('article');area.replaceChildren();
    try{
      const rows=read();
      for(const id of ['M1','M2','M3','A','B','C']){
        const group=rows.filter(r=>r.stage===id&&r.camera===mode()&&r.dx===dx&&r.dy===dy);
        if(!group.length)continue;
        const line=document.createElement('p');
        line.textContent=id+'　'+group.length+'件　'+fields.map((_,i)=>(group.reduce((n,r)=>n+r.scores[i],0)/group.length).toFixed(1)).join(' / ');
        area.append(line);
        for(const r of group.filter(r=>r.comment)){const p=document.createElement('p');p.textContent=id+'　'+r.comment;area.append(p);}
      }
    }catch{$('message').textContent='保存データを読み込めません。上書きしません。';}
  }
  $('rate').onclick=()=>{
    pause();$('condition').textContent=route()+'　カメラ '+mode()+'　X '+dx+'　Y '+dy;
    [...fields,notes].forEach((f,i)=>f.value=drafts.get(identity())?.[i]??'');
    $('message').textContent='1〜5で評価。同じ入力・カメラの平均を項目順に表示します。';means();dialog.showModal();
  };
  $('scores').onsubmit=e=>{
    e.preventDefault();
    try{
      const rows=read();rows.push({...config(),at:Date.now(),scores:fields.map(f=>+f.value),comment:notes.value});
      localStorage.setItem(key,JSON.stringify(rows));[...fields,notes].forEach(f=>f.value='');
      $('message').textContent='人手評価を保存しました。';means();
    }catch{$('message').textContent='保存できません。入力を保持しています。';}
  };
  dialog.onclose=()=>drafts.set(identity(),[...fields,notes].map(f=>f.value));$('close').onclick=()=>dialog.close();
  load();
  return {get track(){return s;},get time(){return t;},get fps(){return fps;},seek};
})();
