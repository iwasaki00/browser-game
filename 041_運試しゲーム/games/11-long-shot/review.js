'use strict';
const Review=(()=>{
  const $=id=>document.getElementById(id),fmt=ReviewData.format,dt=ShotPhysics.dt;
  const panels=[...document.querySelectorAll('#views section')],colors=['#ae431c','#086c74'];
  let tracks,times=[0,0],views,running=false,last,request,master=0,started,draws;
  const target=()=>$('target').value;
  function stage(canvas,s,view,t){
    const c=canvas.getContext('2d'),f=Replay.sample(s.tape,t),eye=Replay.sample(view,t);
    const z=eye.z??view.scale,ink='#153e48';
    c.setTransform(2,0,0,2,0,0);
    const sky=c.createLinearGradient(0,0,0,288);
    sky.addColorStop(0,'#aadae9');sky.addColorStop(1,'#fff1c6');
    c.fillStyle=sky;c.fillRect(0,0,640,288);
    function rect(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h);}
    function circle(x,y,r,color){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();}
    function line(x,y,x2,y2,w,color){
      c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.strokeStyle=color;c.lineWidth=w;c.stroke();
    }
    circle(536-eye.x*.025,60-eye.y*.055,27,'#fff7d6');
    for(let i=-1;i<9;i++){
      const x=i*127-eye.x*.12;
      rect(x,60+i%3*24-eye.y*.09,49,4,'#ffffffa6');
    }
    c.save();c.translate(320,144);c.scale(z,z);c.translate(-eye.x,-eye.y);
    for(let i=-4;i<23;i++)circle(157*i+eye.x*.6,467,155+52*Math.sin(i*5),'#80b9ab');
    rect(-500,367,3000,33,'#5f9f98');
    if(s.geometry?.run){
      const {left,run,grade,wedge}=s.geometry,top=400-run*grade;
      FeelView.surface(c,-500,left-run,wedge?400:top,0,ink,1000);
      FeelView.surface(c,left-run,left,top,grade,'#076356',1000);
      FeelView.surface(c,left,2500,400,0,ink,1000);
    }else{
      rect(-500,400,3000,600,'#d9a065');rect(-500,400,3000,9,ink);
    }
    for(let x=0;x<=2000;x+=50){
      line(x,415,x,x%200?422:431,3,ink);
      if(x%200===0){
        c.fillStyle=ink;c.font='bold 18px monospace';c.textAlign='center';c.fillText(x,x,453);
      }
    }
    line(104,398,104,353,10,ink);line(104,353,82,321,9,ink);line(104,353,126,321,9,ink);
    if(s.route==='B'){
      if(s.name==='OLD'){
        rect(s.pad-44,222,88,22,ink);rect(s.pad-42,234,84,8,'#ffda69');
      }else if(s.geometry){
        for(const d of s.geometry.decks)FeelView.surface(c,d.a,d.b,d.y,d.s,'#ffda69');
      }else for(const d of ShotPhysics.decks){
        rect(d.a,d.y,d.b-d.a,400-d.y,ink);rect(d.a,d.y,d.b-d.a,5,'#ffda69');
      }
    }
    const goal=s.goal,pole=goal+s.width+9;
    rect(goal-s.width,400,s.width*2,36,'#0d2632');
    line(pole,400,pole,308,4,ink);
    c.fillStyle='#ec5037';c.beginPath();c.moveTo(pole,306);c.lineTo(pole-44,321);c.lineTo(pole,335);c.fill();
    c.save();c.translate(f.x,f.y);c.rotate(f.angle);
    circle(0,0,12,ink);circle(0,0,10,'#ff582e');line(-10,0,10,0,5,'#fff7df');circle(0,0,4,ink);circle(0,0,2,'#ffda69');
    c.restore();c.restore();
    // World landmarks and tick marks keep the same scale for each model.
    c.font='bold 16px monospace';c.textAlign='left';c.fillStyle=ink;
    c.fillText('X '+fmt(f.x,0)+'   ΔX '+fmt(goal-f.x,0),14,24);
    if(t>=s.impact)c.fillText('IN  '+fmt(s.impact,3)+' s',490,24);
  }
  function grid(id,labels,columns){
    const el=$(id);
    if(!el.children.length){
      const table=document.createElement('table');
      for(const label of ['項目',...labels]){
        const tr=table.insertRow();
        for(const v of [label,...(label==='項目'?['OLD','NEW']:['',''])]){
          const cell=document.createElement(label==='項目'||v?'th':'td');cell.textContent=v;tr.append(cell);
        }
      }
      el.append(table);
    }
    const rows=el.firstChild.rows;
    if(rows[0].cells[1].textContent!==tracks[0].name||rows[0].cells[2].textContent!==tracks[1].name)
      tracks.forEach((s,i)=>rows[0].cells[i+1].textContent=s.name);
    columns.forEach((col,j)=>col.forEach((v,i)=>{
      rows[i+1].cells[j+1].textContent=typeof v==='string'?v:fmt(v);
    }));
  }
  function graphs(){
    const c=$('plots').getContext('2d'),duration=Math.max(...tracks.map(s=>s.length));
    c.setTransform(2,0,0,2,0,0);
    c.fillStyle='#fff';c.fillRect(0,0,640,290);
    const px=t=>55+t*565/duration;
    for(let j=0;j<2;j++){
      const top=32+j*130;
      const value=f=>j?Math.hypot(f.ax,f.ay):f.speed;
      const max=Math.max(...tracks.map(s=>s.frames.reduce((m,f)=>f.collision?m:Math.max(m,value(f)),0)));
      const cap=Math.ceil(max/50)*50;
      c.fillStyle='#153e48';c.font='bold 19px sans-serif';c.textAlign='left';
      c.fillText(j?'加速度の大きさ':'速さ',12,21+130*j);
      for(let l=0;l<=2;l++){
        const y=top+45*l;
        c.textAlign='right';c.font='17px monospace';c.fillText(cap*(1-l/2),49,y+5);
        c.fillStyle='#e8eeea';c.fillRect(55,y,565,1);c.fillStyle='#153e48';
      }
      tracks.forEach((s,i)=>{
        c.strokeStyle=colors[i];c.lineWidth=2.6;c.beginPath();let move=true;
        for(const f of s.frames){
          const x=px(f.t),y=top+90-90*value(f)/cap;
          if(f.collision){move=true;continue;}
          if(move)c.moveTo(x,y);else c.lineTo(x,y);move=false;
        }
        c.stroke();c.setLineDash([4,5]);c.lineWidth=1;c.beginPath();
        for(const e of s.events){c.moveTo(px(e.t),top);c.lineTo(px(e.t),top+90);}
        c.stroke();c.setLineDash([]);c.fillStyle=colors[i];c.fillRect(px(times[i]),top,1.6,90);
      });
    }
    c.fillStyle='#153e48';c.textAlign='center';
    for(let t=0;t<=duration;t+=2)c.fillText(t+'s',px(t),279);
  }
  function render(){
    tracks.forEach((s,i)=>{
      stage(panels[i].querySelector('canvas'),s,views[i],times[i]);
      panels[i].querySelector('time').textContent=fmt(times[i],3)+' s';
    });
    $('seek').value=times[master];
    grid('live',['時間 s','位置 X / Y','速度 VX / VY','加速度 AX / AY','速さ','角度 / 角速度','運動エネルギー','位置エネルギー','摩擦損失','空気抵抗損失 ≈'],tracks.map((s,i)=>{
      const f=s.frames[Math.min(s.frames.length-1,Math.round(times[i]/dt))];
      const pair=(a,b)=>fmt(a,1)+' / '+fmt(b,1);
      return [fmt(times[i],3),pair(f.x,f.y),pair(f.vx,f.vy),f.collision?'衝突':pair(f.ax,f.ay),f.speed,
        pair(f.angle,f.w),f.ke,f.pe,f.friction,f.drag];
    }));
    graphs();
  }
  function changeCamera(){
    if($('preset').value!=='0')
      $('rateLink').href='lab.html?route='+$('route').value+'&preset='+$('preset').value+'&camera='+$('camera').value+'#feel';
    views=tracks.map(s=>FeelView.camera(s,$('camera').value));
    if(tracks[1].id){
      grid('extra',['反射回数','反射間隔 s','最大加速度¹','発射時 運動E','到達前 運動E','計算 ms','平均追従速度','平均ずれ距離','遅れ設定 s','終盤倍率','初動0.4秒 移動'],
        tracks.map((s,i)=>{
          const v=views[i];
          return [String(s.beats.length),s.gaps.map(t=>fmt(t)).join(' / ')||'—',s.peakAcceleration,s.energy,s.beforeEnergy,s.ms,
            v.follow,v.look,v.lag,v.zoom,v.launch];
        }));
    }
    grid('metrics',['総移動距離','空中移動距離','最大高度','水平変位 最大','滞空 s','衝突回数','最高速度','最低速度','停滞 s','到達直前速度','到達 s','カメラ移動','画面移動 px'],tracks.map((s,i)=>{
      const a=s.metrics;
      return [a.path,a.airPath,a.height,a.horizontal,a.air,String(a.contacts),a.max,a.min,a.stall,a.before,
        fmt(a.arrival,3),views[i].distance,views[i].screen];
    }));
    grid('flags',['非接触 急変','角速度 急変','接触なし反射','貫通フレーム','衝突時 E 増加','外力との差 s','終盤の差 s','カメラ急変','追従速度差 最大'],tracks.map((s,i)=>{
      const w=s.warnings;
      return [w.jump,w.spin,w.reflection,w.penetration,w.gain,fmt(w.force*dt,3),fmt(w.terminal*dt,3),views[i].stops,views[i].peak];
    }));
    render();
  }
  function pause(){
    running=false;cancelAnimationFrame(request);$('play').textContent='再生';
  }
  function seek(t){
    times=tracks.map((s,i)=>target()==='both'||i===master?Math.max(0,Math.min(s.length,t)):times[i]);
    render();
  }
  function range(){
    master=target()==='both'?Number(tracks[1].length>tracks[0].length):Number(target()==='NEW');
    $('seek').max=tracks[master].length;
  }
  function tick(now){
    if(!running)return;
    draws++;
    if(now>started)$('fps').textContent=fmt(1000*draws/(now-started),1)+' FPS　¹ 衝突を除く';
    seek(times[master]+(now-last)*Number($('rate').value)/1000);last=now;
    if(times[master]>=tracks[master].length)pause();else request=requestAnimationFrame(tick);
  }
  function load(){
    pause();
    const route=$('route').value,dx=Number($('dx').value),dy=Number($('dy').value);
    const id=Number($('preset').value);
    $('fps').textContent='FPS 未計測　¹ 衝突を除く';
    $('rateLink').href=id?'lab.html?route='+route+'&preset='+id+'#feel':'lab.html#visual';
    for(const [i,config] of Feel.presets[route].entries())
      $('preset').options[i+1].textContent='BASELINE / CANDIDATE '+(i+1)+'　'+config.title;
    try{tracks=id?FeelView.compare(route,dx,dy,id):ReviewData.pair(route,dx,dy);}
    catch(e){
      $('error').textContent=e.message;
      $('results').hidden=true;return;
    }
    $('results').hidden=false;
    $('tuning').hidden=!id;
    tracks.forEach((s,i)=>{
      panels[i].querySelector('b').textContent=s.name;
      $(i?'keyRight':'keyLeft').textContent='● '+s.name;
      const opt=$('target').options[i+1];
      opt.value=i?'NEW':'OLD';opt.textContent=s.name;
    });
    $('error').textContent='';
    $('inputTitle').textContent='引き量 X '+dx+'　Y '+dy+'　｜　入力を変更';
    times=[0,0];range();
    $('events').replaceChildren();
    tracks.forEach((s,i)=>{
      const out=panels[i].querySelector('output');
      out.textContent='初速 '+fmt(s.initial,1)+' → '+fmt(s.initial+s.delta,1)+'　Δ '+fmt(s.delta)+' ('+fmt(100*s.delta/s.initial,1)+'%)';
      const div=document.createElement('div');$('events').append(div);
      const tag=document.createElement('b');tag.textContent=s.name+'　方向補正 '+fmt(s.degrees,3)+'°';if(i)tag.className='new';div.append(tag);
      for(const h of s.events){
        const b=document.createElement('button');
        const vec=(x,y)=>'('+fmt(x,1)+', '+fmt(y,1)+')';
        b.textContent=fmt(h.t,3)+' s　'+h.title+'　ΔE '+fmt(h.after-h.before,1)+'　'+vec(h.ux,h.uy)+' → '+vec(h.vx,h.vy);
        b.onclick=()=>{pause();$('target').value='both';range();seek(h.t);$('views').scrollIntoView();};
        div.append(b);
      }
    });
    changeCamera();
  }
  $('settings').onsubmit=e=>{e.preventDefault();load();};
  $('preset').value=new URLSearchParams(location.search).get('feel')==='1'?'1':'0';
  $('route').onchange=$('preset').onchange=load;$('camera').onchange=()=>{if(!$('results').hidden)changeCamera();};
  $('target').onchange=()=>{pause();const t=times[master];range();seek(target()==='both'?t:times[master]);};
  $('seek').oninput=e=>{pause();seek(Number(e.target.value));};
  $('plots').onclick=e=>{pause();seek((e.offsetX/$('plots').clientWidth*640-55)/565*Math.max(...tracks.map(s=>s.length)));};
  $('zero').onclick=()=>{pause();seek(0);};
  $('back').onclick=()=>{pause();seek(times[master]-dt);};
  $('next').onclick=()=>{pause();seek(times[master]+dt);};
  $('play').onclick=()=>{
    if(running){pause();return;}
    const bounds=$('views').getBoundingClientRect();
    if(bounds.top<0||bounds.bottom>innerHeight)$('views').scrollIntoView({block:'start'});
    if(times[master]>=tracks[master].length)seek(0);
    running=true;draws=0;started=last=performance.now();$('play').textContent='一時停止';request=requestAnimationFrame(tick);
  };
  load();
  return {get tracks(){return tracks;},get times(){return times;},get views(){return views;},stage,seek,pause};
})();
