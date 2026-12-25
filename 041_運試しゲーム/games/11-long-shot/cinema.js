'use strict';
const Cinema=(()=>{
  const get=id=>document.getElementById(id),canvas=document.querySelector('canvas');
  const buttons=[...document.querySelectorAll('[data-mode]')],seek=get('seek');
  let track,view,mode='A',large=true,dx=-48,dy=32,t=0,rate=1,request=null,last=0;
  function paint(){
    if(!track)return;
    CinemaView.render(canvas,track,view,t);
    seek.value=t;get('time').value=t.toFixed(2)+' / '+track.length.toFixed(2)+'s';
  }
  function size(){
    const host=canvas.parentElement;
    // Match #field's 34em × 50em, including header, action bar and gaps.
    const scale=Math.min(.027*Math.min(innerWidth-24,420),
      .0186*(Math.min(innerHeight-20,820)-116-2*Math.max(6,Math.min(18,innerHeight*.02))),
      host.clientHeight/50);
    canvas.style.width=large?'100%':34*scale+'px';
    canvas.style.height=large?'100%':50*scale+'px';
    const rect=canvas.getBoundingClientRect();
    canvas.width=680;canvas.height=Math.round(680*rect.height/rect.width);
    paint();
  }
  function choose(next){
    mode=next;
    buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
    if(track)view=CinemaView.camera(track,mode);
    paint();
  }
  function pause(){
    cancelAnimationFrame(request);request=null;get('play').textContent='再生';
  }
  function load(){
    pause();t=0;
    const route=get('route').value,id=get('preset').value;
    try{
      track=id==='old'||id==='0'?ReviewData.pair(route,dx,dy)[Number(id==='0')]:FeelView.compare(route,dx,dy,Number(id))[1];
      seek.max=track.length;
      choose(mode);
    }catch(e){track=null;get('error').textContent=e.message;get('time').value='—';seek.value=0;}
    get('error').hidden=!!track;canvas.style.visibility=track?'visible':'hidden';
    for(const id of ['rate','seek','play','reset'])get(id).disabled=!track;
  }
  function tick(now){
    t=Math.min(track.length,t+Math.max(0,now-last)*rate/1000);last=now;paint();
    if(t>=track.length)pause();else request=requestAnimationFrame(tick);
  }
  get('play').onclick=()=>{
    if(request!==null)return pause();
    if(t>=track.length)t=0;
    last=performance.now();request=requestAnimationFrame(tick);get('play').textContent='一時停止';
  };
  seek.oninput=()=>{pause();t=Number(seek.value);paint();};
  get('reset').onclick=()=>{pause();t=0;paint();};
  get('slow').onclick=()=>{rate=rate===1?.5:1;get('slow').setAttribute('aria-pressed',String(rate===.5));};
  get('expand').onclick=()=>{large=!large;get('expand').setAttribute('aria-pressed',String(large));size();};
  buttons.forEach(b=>b.onclick=()=>choose(b.dataset.mode));
  get('preset').onchange=get('route').onchange=load;
  const setup=get('setup'),inputs=setup.querySelector('form').elements;
  get('input').onclick=()=>{
    pause();inputs.dx.value=dx;inputs.dy.value=dy;setup.returnValue='';setup.showModal();
  };
  setup.onclose=()=>{
    if(setup.returnValue!=='apply')return;
    dx=Number(inputs.dx.value);dy=Number(inputs.dy.value);load();
  };
  const key='luck.cinema.v1',form=get('scores'),drafts=new Map(),dialog=get('rating');
  const fields=['遠くまで飛んでいる感覚','ボールの追いやすさ','反射・接触の分かりやすさ','ゴールへの期待感','成功時の爽快感','もう一度見たい度'].map(name=>{
    const label=document.createElement('label'),select=document.createElement('select');
    select.required=true;select.add(new Option('未評価',''));
    for(let i=1;i<=5;i++)select.add(new Option(String(i),String(i)));
    label.append(name,select);form.append(label);return select;
  });
  const save=document.createElement('button');save.textContent='この端末に保存';form.append(save);
  const config=()=>({route:track.route,preset:get('preset').value,dx,dy,large,mode});
  function read(){
    const rows=JSON.parse(localStorage.getItem(key)??'[]');
    if(!Array.isArray(rows)||!rows.every(r=>Array.isArray(r.scores)&&r.scores.length===6&&
      r.scores.every(n=>Number.isInteger(n)&&n>=1&&n<=5)))throw Error();
    return rows;
  }
  function means(){
    const article=dialog.querySelector('article');article.textContent='';
    try{
      const rows=read();
      for(const large of [false,true])for(const mode of 'ABC'){
        const condition={...config(),large,mode};
        const group=rows.filter(r=>Object.keys(condition).every(k=>r[k]===condition[k]));
        if(!group.length)continue;
        const p=document.createElement('p');
        p.textContent=(large?'拡大':'現行寸法')+' '+mode+'　'+group.length+'件　'+fields.map((_,i)=>
          (group.reduce((n,r)=>n+r.scores[i],0)/group.length).toFixed(1)).join(' / ');
        article.append(p);
      }
    }catch{get('message').textContent='以前の保存記録を読み込めません。上書きは行いません。';}
  }
  get('rate').onclick=()=>{
    pause();
    get('condition').textContent=track.route+' ・ '+get('preset').selectedOptions[0].text+' ・ カメラ '+mode+' ・ '+(large?'拡大':'現行寸法')+' ・ X '+dx+' Y '+dy;
    fields.forEach((f,i)=>f.value=drafts.get(JSON.stringify(config()))?.[i]??'');
    get('message').textContent='1〜5で評価。平均は上記の項目順です。';means();dialog.showModal();
  };
  get('close').onclick=()=>dialog.close();
  dialog.onclose=()=>drafts.set(JSON.stringify(config()),fields.map(f=>f.value));
  form.onsubmit=e=>{
    e.preventDefault();
    try{
      const rows=read();
      rows.push({...config(),scores:fields.map(f=>Number(f.value)),at:Date.now()});
      localStorage.setItem(key,JSON.stringify(rows));
      fields.forEach(f=>f.value='');get('message').textContent='人手評価を保存しました。';means();
    }catch{get('message').textContent='保存できません。記録と入力を保持しています。';}
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  new ResizeObserver(size).observe(canvas.parentElement);size();load();
  return {get track(){return track;},get view(){return view;},get time(){return t;}};
})();
