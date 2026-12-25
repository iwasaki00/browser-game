'use strict';
(()=>{
  const el=id=>document.getElementById(id);
  const names=['ピタッとブロック','ゴミ箱シュート','コイン投入口','ボトルフリップ','奇跡のバスケット',
    '奇跡のビリヤード','ピタッとパズル','USB一発挿し','奇跡のダーツ','スルスルほどけるケーブル'];
  const labels=['操作感','動きの自然さ','成功した瞬間の爽快感','もう一度遊びたい度'];
  const versions=['v1.0.0','v1.1.0','v1.2.0','v1.3.0','v1.4.0','v1.5.0','v1.6.0'];
  versions.push('v1.7.0');
  const archived=new URLSearchParams(location.search).get('legacy')==='1';
  const active=id=>archived||!['07','08','10'].includes(id);
  const edition=archived?'v1.6.0':'v1.7.0';
  if(archived){
    el('version').options[0].remove();
    el('deviceEdition').textContent='旧10作品の実機記録 · v1.6.0';
    document.querySelector('h1').textContent='SATISFACTION LAB · 旧10作品';
  }
  const supportsPlay=version=>versions.indexOf(version)>=2&&version!=='v1.7.0';
  el('linkLabel').hidden=!supportsPlay(edition);
  const modes=['BALANCED','SURPRISE','QUICK'];
  const mode=el('mode'),link=el('link');
  mode.onchange=()=>el('legacyPlay').href='index.html?legacy=1&mode='+mode.value;
  const validPlay=p=>p&&modes.includes(p.mode)&&typeof p.route==='string'&&
    /^[a-z]{1,20}$/.test(p.route)&&typeof p.time==='string'&&Number.isFinite(Date.parse(p.time));
  const key='luck.satisfaction.v1';
  const game=el('game'),form=el('rating');
  const ids=names.map((_,i)=>String(i+1).padStart(2,'0'));
  function node(parent,tag,text) {
    const n=document.createElement(tag);
    if(text!==undefined)n.textContent=text;
    parent.append(n);
    return n;
  }
  names.forEach((name,i)=>{if(active(ids[i]))game.add(new Option(ids[i]+' '+name,ids[i]));});
  labels.forEach((name,i)=>{
    const group=node(el('scores'),'fieldset');
    node(group,'legend',name);
    for(let value=1;value<=5;value++) {
      const label=node(group,'label');
      Object.assign(node(label,'input'),{type:'radio',name:'q'+i,value,required:true});
      node(label,'span',value);
    }
  });

  function decode(raw) {
    const data=JSON.parse(raw),seen=new Set();
    if(data?.schema!==key||!Array.isArray(data.ratings))throw Error();
    return data.ratings.map(({id,game,version,time,scores,comment,play})=>{
      if(typeof id!=='string'||!id.length||id.length>128||seen.has(id)||
        !ids.includes(game)||!versions.includes(version)||typeof time!=='string'||
        new Date(time).toISOString()!==time||typeof comment!=='string'||comment.length>1500||
        !Array.isArray(scores)||scores.length!==4||
        !scores.every(s=>Number.isInteger(s)&&s>=1&&s<=5))throw Error();
      seen.add(id);
      const row={id,game,version,time,scores,comment};
      if(play!==undefined) {
        if(!supportsPlay(version)||!validPlay(play))throw Error();
        row.play={mode:play.mode,route:play.route,time:play.time};
      }
      return row;
    });
  }
  const encode=ratings=>JSON.stringify({schema:key,ratings});
  function downloadLink(link,raw,name) {
    if(link.href)URL.revokeObjectURL(link.href);
    link.href=URL.createObjectURL(new Blob([raw],{type:'application/json'}));
    link.download=name;
  }
  let rows=[],original=null,damaged=false;
  const notice=el('notice');
  try {
    original=localStorage.getItem(key);
    if(original!==null)rows=decode(original);
  } catch {
    if(original===null)notice.textContent='端末の保存領域を利用できません。ブラウザの設定をご確認ください。';
    else {
      damaged=true;
      downloadLink(el('rescue'),original,'lab-recovery.json');
      el('rescue').hidden=false;
      notice.textContent='保存データに破損があります。データ管理から退避できます。次回保存時に原本を別キーへ保管します。';
      try {
        rows=decode(localStorage.getItem(key+'.previous'));
        notice.textContent+=' 前回保存前の履歴を復元しました。';
      } catch { /* No readable backup. Keep original until a new save. */ }
    }
  }
  function store(incoming) {
    try {
      const next=encode(incoming);
      if(localStorage.getItem(key)!==original) {
        notice.textContent='別タブで保存内容が変わりました。再読み込みしてください。';
        return false;
      }
      if(original!==null)localStorage.setItem(damaged?key+'.damaged.'+Date.now():key+'.previous',original);
      localStorage.setItem(key,next);
      original=next;
      damaged=false;
      rows=incoming;
      render();
      return true;
    } catch {
      notice.textContent='保存できません。空き容量や保存設定を確認してください。元の評価は保持しています。';
      return false;
    }
  }
  const average=(list,i=4)=>list.length?list.reduce((sum,r)=>sum+
    (i===4?r.scores.reduce((a,b)=>a+b)/4:r.scores[i]),0)/list.length:null;
  const fmt=n=>n===null?'—':n.toFixed(2);
  function showPlays() {
    let plays=[];
    try {
      const data=JSON.parse(localStorage.getItem('luck.variety.v1.'+game.value));
      if(Array.isArray(data))plays=data.filter(p=>validPlay(p)&&Number.isFinite(p.seconds)&&
        Number.isSafeInteger(p.streak)&&typeof p.natural==='string').slice(-1000);
    } catch { /* Human ratings remain available without telemetry. */ }
    const area=el('distribution'),recent=el('plays'),value=link.value;
    area.replaceChildren();recent.replaceChildren();
    link.replaceChildren(new Option('関連付けなし',''));
    const repeats=(a,key)=>a.length<2?'—':
      (100*a.slice(1).filter((p,i)=>a[i][key]===p[key]).length/(a.length-1)).toFixed(1)+'%';
    if(!plays.length)node(area,'p','この端末には成功記録がありません。');
    else node(area,'strong','直近の連続プレイ '+plays.at(-1).streak+' 回');
    for(const name of modes) {
      const group=plays.filter(p=>p.mode===name);
      node(area,'h3',name+'　'+group.length+' 回');
      if(!group.length)continue;
      node(area,'p','同じ入力での旧方式の連続率 '+repeats(group,'natural')+' → 実測 '+repeats(group,'route'));
      const counts=new Map();
      for(const p of group)counts.set(p.route,(counts.get(p.route)||0)+1);
      for(const [route,n] of counts) {
        node(area,'p',route+'　'+n+' 回（'+(100*n/group.length).toFixed(1)+'%）');
        const bar=node(area,'progress');
        bar.max=group.length;bar.value=n;bar.setAttribute('aria-label',route);
      }
    }
    for(const {time,mode,route,seconds,streak} of plays.reverse()) {
      const name=new Date(time).toLocaleString('ja-JP')+'　'+mode+' / '+route;
      link.add(new Option(name,JSON.stringify({mode,route,time})));
      node(recent,'p',name+'　'+seconds+' 秒　連続 '+streak+' 回');
    }
    if(value)link.value=value;
  }
  window.addEventListener('storage',e=>{
    if(e.key==='luck.variety.v1.'+game.value)showPlays();
  });
  function render() {
    showPlays();
    const list=rows.filter(r=>r.game===game.value);
    const sets=versions.map(v=>list.filter(r=>r.version===v));
    const compare=el('comparison'),history=el('history'),ranking=el('ranking');
    for(const n of [compare,history,ranking])n.replaceChildren();
    for(let start=versions.length-2;start>=0;start--) {
      const table=node(compare,'table'),pair=sets.slice(start,start+2);
      const header=node(table,'tr');
      for(const text of ['項目',...pair.map((s,i)=>versions[start+i]+' ('+s.length+')'),'差'])node(header,'th',text);
      [...labels,'総合'].forEach((name,i)=>{
        const [a,b]=pair.map(s=>average(s,i));
        const tr=node(table,'tr');
        node(tr,'th',name);
        for(const text of [fmt(a),fmt(b),a===null||b===null?'—':(b>a?'+':'')+fmt(b-a)])node(tr,'td',text);
      });
    }
    const linked=el('linked'),groups=new Map();
    linked.replaceChildren();
    for(const row of list)if(row.play) {
      const label=row.play.mode+' / '+row.play.route;
      if(!groups.has(label))groups.set(label,[]);
      groups.get(label).push(row);
    }
    if(!groups.size)node(linked,'p','関連付けた評価はまだありません。');
    for(const [label,set] of groups)node(linked,'p',label+'　'+fmt(average(set))+'（'+set.length+'件）');
    if(!list.length)node(history,'p','このゲームの評価はまだありません。');
    for(const r of list.sort((a,b)=>b.time.localeCompare(a.time))) {
      const item=node(history,'article');
      node(item,'strong',r.version+'　'+new Date(r.time).toLocaleString('ja-JP'));
      if(r.play)node(item,'p',r.play.mode+' / '+r.play.route+'　'+new Date(r.play.time).toLocaleString('ja-JP'));
      node(item,'p',labels.map((l,i)=>l+' '+r.scores[i]).join('　'));
      if(r.comment)node(item,'p',r.comment);
    }
    for(const version of [...versions].reverse()) {
      node(ranking,'h3',version);
      const ranked=ids.map((id,i)=>{
        const records=rows.filter(r=>r.version===version&&r.game===id);
        return {score:average(records),name:names[i],count:records.length};
      }).filter((r,i)=>active(ids[i])&&r.count).sort((a,b)=>b.score-a.score);
      if(!ranked.length)node(ranking,'p','未評価');
      let rank=0;
      ranked.forEach(({score,name,count},i)=>{
        if(!i||score!==ranked[i-1].score)rank=i+1;
        node(ranking,'p',rank+'位　'+name+'　'+fmt(score)+'（'+count+'件）');
      });
    }
  }
  function clearInputs() {
    for(const r of form.querySelectorAll('input'))r.checked=false;
    el('comment').value='';
    link.value='';
    el('linkLabel').hidden=!supportsPlay(el('version').value);
  }
  game.onchange=()=>{clearInputs();render();};
  el('version').onchange=clearInputs;
  form.onsubmit=e=>{
    e.preventDefault();
    const values=new FormData(form);
    const record={id:crypto.randomUUID?.()??Date.now()+'-'+Math.random(),
      game:game.value,version:el('version').value,time:new Date().toISOString(),
      scores:labels.map((_,i)=>Number(values.get('q'+i))),comment:el('comment').value};
    if(supportsPlay(record.version)&&link.value)record.play=JSON.parse(link.value);
    if(store([...rows,record])) {
      clearInputs();
      notice.textContent=record.game+' の評価を保存しました。';
    }
  };
  el('export').onclick=()=>{
    const a=document.createElement('a');
    downloadLink(a,encode(rows),'satisfaction.json');
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
  el('import').onchange=async e=>{
    const file=e.target.files[0];
    if(!file)return;
    const status=el('result');
    try {
      const incoming=decode(await file.text());
      const known=new Map(rows.map(r=>[r.id,r]));
      const fresh=incoming.filter(r=>{
        if(!known.has(r.id))return true;
        if(JSON.stringify(known.get(r.id))!==JSON.stringify(r))throw Error();
        return false;
      });
      if(!fresh.length||store([...rows,...fresh]))status.textContent=fresh.length+'件を追加しました。';
      else status.textContent=notice.textContent;
    } catch {status.textContent='形式・値・IDを確認してください。履歴は変更されていません。';}
    e.target.value='';
  };
  render();

  // Device observations never enter the four-score ratings or their backups.
  const schema='luck.satisfaction.iphone.v1';
  const status=el('deviceStatus'),device=el('deviceName'),memo=el('deviceMemo');
  const target=el('deviceGame'),history=el('deviceHistory');
  names.forEach((name,i)=>{if(active(ids[i]))target.add(new Option(ids[i]+' '+name,ids[i]));});
  const fields={
    display:'表示',flick:'フリックの感触',smooth:'滑らかさ',volume:'効果音の音量',
    timing:'発音タイミング',thrill:'成功時の爽快感',replay:'0.5倍リプレイ',again:'もう一度遊びたい度',
    bar:'アドレスバー伸縮',safe:'セーフエリア',rotate:'画面回転',scroll:'タッチとスクロール',
    audio:'初回の音声再生',resume:'バックグラウンド復帰',tabs:'タブ切り替え',
    memory:'メモリ負荷',stability:'長時間の安定性'
  };
  const keys=Object.keys(fields),controls={};
  for(const k of keys){
    if(k==='bar')node(el('checks'),'h3','Safari 固有の確認');
    const scored=['flick','smooth','thrill','again'].includes(k);
    const label=node(el('checks'),'label',fields[k]+(scored?'（1 低い〜5 高い）':''));
    const select=controls[k]=node(label,'select');
    select.name=k;
    select.add(new Option('未確認',''));
    for(const value of scored?['1','2','3','4','5']:['正常','要修正'])select.add(new Option(value,value));
  }
  function decodeDevice(raw){
    const data=JSON.parse(raw);
    if(data?.schema!==schema||!Array.isArray(data.records))throw Error();
    const seen=new Set();
    return data.records.map(({id,game,version,time,model,notes,checks})=>{
      if(typeof id!=='string'||!id||id.length>100||seen.has(id)||!ids.includes(game)||
        !['v1.4.0','v1.5.0','v1.6.0','v1.7.0'].includes(version)||typeof time!=='string'||!Number.isFinite(Date.parse(time))||
        typeof model!=='string'||!model.trim()||model.length>100||typeof notes!=='string'||notes.length>1500||
        Object.keys(checks).length!==keys.length||
        !keys.every(k=>Array.from(controls[k].options).some(o=>o.value===checks[k])))throw Error();
      seen.add(id);
      return {id,game,version,time,model,notes,checks:Object.fromEntries(keys.map(k=>[k,checks[k]]))};
    });
  }
  const pack=records=>JSON.stringify({schema,records},null,2);
  function readDevice(){
    const raw=localStorage.getItem(schema);
    return raw===null?[]:decodeDevice(raw);
  }
  function showDevice(rows){
    rows=rows.filter(r=>active(r.game));
    history.replaceChildren();
    for(const r of rows.slice().sort((a,b)=>Date.parse(b.time)-Date.parse(a.time))){
      const item=node(history,'details');
      item.style.overflowWrap='anywhere';
      node(item,'summary',r.game+' '+names[ids.indexOf(r.game)]+' · '+r.version+' · '+r.model+' · '+
        new Date(r.time).toLocaleString('ja-JP')+' · 未確認 '+keys.filter(k=>!r.checks[k]).length+'件');
      for(const k of keys)node(item,'div',fields[k]+'　'+(r.checks[k]||'未確認'));
      node(item,'p',r.notes);
    }
    if(!rows.length)history.textContent='記録なし';
  }
  const failure='実機記録を処理できません。形式・保存容量・ブラウザ設定を確認してください。';
  function appendDevice(raw){
    const rows=readDevice(),known=new Map(rows.map(r=>[r.id,r]));
    const fresh=decodeDevice(raw).filter(r=>{
      if(!known.has(r.id))return true;
      if(JSON.stringify(known.get(r.id))!==JSON.stringify(r))throw Error();
      return false;
    });
    rows.push(...fresh);
    if(fresh.length)localStorage.setItem(schema,pack(rows));
    showDevice(rows);
    status.textContent=fresh.length+'件追加 · 実機記録 '+rows.length+'件';
  }
  function resetChecks(){
    for(const k of keys)controls[k].value='';
    memo.value='';
  }
  el('deviceForm').onsubmit=e=>{
    e.preventDefault();
    try{
      appendDevice(pack([{id:Date.now()+'-'+crypto.getRandomValues(new Uint32Array(2)).join('-'),
        game:target.value,version:edition,time:new Date().toISOString(),model:device.value.trim(),
        notes:memo.value,checks:Object.fromEntries(keys.map(k=>[k,controls[k].value]))}]));
      resetChecks();
    }catch{status.textContent=failure;}
  };
  target.onchange=resetChecks;
  el('deviceImport').onchange=async e=>{
    try{appendDevice(await e.target.files[0].text());}
    catch{status.textContent=failure;}
    e.target.value='';
  };
  el('deviceExport').onclick=()=>{
    try{
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([pack(readDevice())],{type:'application/json'}));
      a.download='iphone-'+edition+'-'+Date.now()+'.json';
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    }catch{status.textContent=failure;}
  };
  try{showDevice(readDevice());}catch{status.textContent=failure;}

  const axes=['爽快感','驚き','余韻','不自然さ','もう一度遊びたい度'];
  const routes=['A','B','C'],longKey='luck.long.ratings.v1',message=el('longStatus');
  const inputs=axes.map(name=>{
    const input=node(node(el('longFields'),'label',name),'select');
    input.required=true;
    input.add(new Option('未評価',''));
    for(let i=1;i<=5;i++)input.add(new Option(i,i));
    return input;
  });
  const drafts=new Map(),routeSelect=el('longRoute');
  const engine=el('longEngine');
  let draftRoute=engine.value+routeSelect.value;
  engine.onchange=routeSelect.onchange=()=>{
    drafts.set(draftRoute,inputs.map(input=>input.value));
    draftRoute=engine.value+routeSelect.value;
    inputs.forEach((input,i)=>input.value=drafts.get(draftRoute)?.[i]??'');
    refreshLong();
    message.textContent='';
  };
  function longRows(){
    const list=JSON.parse(localStorage.getItem(longKey)??'[]');
    if(!Array.isArray(list)||!list.every(r=>routes.includes(r.route)&&Array.isArray(r.scores)&&
      r.scores.length===5&&r.scores.every(n=>Number.isInteger(n)&&n>=1&&n<=5)))throw Error();
    return list;
  }
  function matrix(id,labels,columns){
    el(id).replaceChildren();
    const table=node(el(id),'table');
    ['項目',...labels].forEach((label,i)=>{
      const row=node(table,'tr');
      node(row,'th',label);
      columns.forEach((values,j)=>node(row,i?'td':'th',i?values[i-1]:routes[j]));
    });
  }
  function refreshLong(){
    try{
      const physics=engine.value==='NEW';
      const metrics=['プレイ','平均秒数','再生開始','再生完走'];
      if(physics)metrics.push('探索回数','成功率');
      matrix('longStats',metrics,routes.map(route=>{
        const s=JSON.parse(localStorage.getItem((physics?'luck.physics.':'luck.long.')+route));
        const values=[s?.plays||0,s?.plays?(s.seconds/s.plays).toFixed(2):'—',s?.starts??s?.replays??0,s?.replays||0];
        if(physics){
          const r=JSON.parse(localStorage.getItem('luck.search.'+route));
          values.push(r?.attempts||0,r?.attempts?(100*r.successes/r.attempts).toFixed(1)+'%':'—');
        }
        return values;
      }));
      const all=longRows();
      matrix('longMeans',['評価件数',...axes],routes.map(route=>{
        const list=all.filter(r=>r.route===route&&(r.engine??'OLD')===engine.value);
        return [list.length,...axes.map((_,i)=>list.length?
          (list.reduce((sum,r)=>sum+r.scores[i],0)/list.length).toFixed(2):'—')];
      }));
    }catch{message.textContent='実験データを読み込めません。';}
  }
  el('longRating').onsubmit=e=>{
    e.preventDefault();
    try{
      const list=longRows(),route=el('longRoute').value;
      list.push({engine:engine.value,route,time:new Date().toISOString(),scores:inputs.map(input=>Number(input.value))});
      localStorage.setItem(longKey,JSON.stringify(list));
      drafts.delete(draftRoute);
      inputs.forEach(input=>input.value='');
      message.textContent=engine.value+' '+route+' の評価を保存しました。';
      refreshLong();
    }catch{message.textContent='実験評価を保存できません。';}
  };
  window.addEventListener('storage',refreshLong);
  el('longLab').ontoggle=refreshLong;
  refreshLong();

  // The new scale has different questions. Never reinterpret previous scores.
  const reviewKey='luck.visual.v1',questions=['動きの自然さ','飛距離感','驚き','成功時の爽快感','もう一度見たい度'];
  const vr=el('visualRoute'),vc=el('visualCamera'),ve=el('visualEngine'),vs=el('visualStatus');
  const fieldsVisual=questions.map(q=>{
    const input=node(node(el('visualFields'),'label',q),'select');
    input.required=true;
    input.add(new Option('未評価',''));
    for(let i=1;i<=5;i++)input.add(new Option(i,i));
    return input;
  });
  function readVisual(){
    const rows=JSON.parse(localStorage.getItem(reviewKey)??'[]');
    if(!Array.isArray(rows)||!rows.every(r=>routes.includes(r.route)&&['OLD','NEW'].includes(r.engine)&&
      ['fixed','center','lead'].includes(r.camera)&&Array.isArray(r.scores)&&r.scores.length===5&&
      r.scores.every(n=>Number.isInteger(n)&&n>=1&&n<=5)))throw Error();
    return rows;
  }
  function visualMeans(){
    const area=el('visualMean');
    area.replaceChildren();
    try{
      const rows=readVisual().filter(r=>r.route===vr.value&&r.camera===vc.value);
      const table=node(area,'table'),head=node(table,'tr');
      for(const label of ['項目','OLD','NEW'])node(head,'th',label);
      ['評価件数',...questions].forEach((label,i)=>{
        const tr=node(table,'tr');node(tr,'th',label);
        for(const engine of ['OLD','NEW']){
          const list=rows.filter(r=>r.engine===engine);
          node(tr,'td',!i?list.length:list.length?(list.reduce((n,r)=>n+r.scores[i-1],0)/list.length).toFixed(2):'—');
        }
      });
    }catch{vs.textContent='映像評価を読み込めません。元の記録は保持しています。';}
  }
  const visualDrafts=new Map(),draftKey=()=>vr.value+vc.value+ve.value;
  let selected=draftKey();
  vr.onchange=vc.onchange=ve.onchange=()=>{
    visualDrafts.set(selected,fieldsVisual.map(f=>f.value));
    selected=draftKey();
    fieldsVisual.forEach((f,i)=>f.value=visualDrafts.get(selected)?.[i]??'');
    vs.textContent='';visualMeans();
  };
  el('visualForm').onsubmit=e=>{
    e.preventDefault();
    try{
      const rows=readVisual();
      rows.push({route:vr.value,engine:ve.value,camera:vc.value,time:new Date().toISOString(),
        scores:fieldsVisual.map(f=>Number(f.value))});
      localStorage.setItem(reviewKey,JSON.stringify(rows));
      visualDrafts.delete(selected);fieldsVisual.forEach(f=>f.value='');
      vs.textContent=vr.value+' '+ve.value+' の映像評価を保存しました。';visualMeans();
    }catch{vs.textContent='保存できません。入力と以前の記録は保持しています。';}
  };
  if(location.hash==='#visual')el('visual').open=true;
  el('visual').ontoggle=visualMeans;
  window.addEventListener('storage',visualMeans);
  visualMeans();
  function setupFeel(){
    const key='luck.feel.v1',query=new URLSearchParams(location.search);
    const selectors=['route','preset','camera'].map((name,i)=>{
      const input=el(['feelRoute','feelPreset','feelCamera'][i]);
      if([...input.options].some(o=>o.value===query.get(name)))input.value=query.get(name);
      return input;
    });
    const [route,preset,camera]=selectors,status=el('feelStatus');
    const names=['動きの自然さ','飛距離感','反射の気持ちよさ','成功時の爽快感','もう一度見たい度'];
    const fields=names.map(name=>{
      const label=document.createElement('label'),select=document.createElement('select');
      select.required=true;select.add(new Option('未評価',''));
      for(let i=1;i<=5;i++)select.add(new Option(String(i)));
      label.append(name,select);el('feelFields').append(label);return select;
    });
    function read(){
      const rows=JSON.parse(localStorage.getItem(key)??'[]');
      if(!Array.isArray(rows)||!rows.every(r=>r&&Array.isArray(r.scores)&&r.scores.length===5&&
        r.scores.every(n=>Number.isInteger(n)&&n>=1&&n<=5)))throw Error();
      return rows;
    }
    function means(){
      const out=el('feelMeans');out.replaceChildren();
      try{
        const rows=read().filter(r=>r.route===route.value&&r.camera===camera.value);
        for(const opt of preset.options){
          const group=rows.filter(r=>r.preset===opt.value),p=document.createElement('p');
          p.textContent=opt.text+'　'+group.length+'件';
          if(group.length)p.append('　'+names.map((name,i)=>name+' '+(group.reduce((a,r)=>a+r.scores[i],0)/group.length).toFixed(2)).join(' / '));
          out.append(p);
        }
      }catch{status.textContent='保存データを読み込めません。既存記録は保持しています。';}
    }
    const drafts=new Map(),identity=()=>selectors.map(s=>s.value).join('/');
    let selected=identity();
    for(const input of selectors)input.onchange=()=>{
      drafts.set(selected,fields.map(f=>f.value));selected=identity();
      fields.forEach((f,i)=>f.value=drafts.get(selected)?.[i]??'');status.textContent='';means();
    };
    el('feelForm').onsubmit=e=>{
      e.preventDefault();
      try{
        const rows=read();
        rows.push({route:route.value,preset:preset.value,camera:camera.value,at:Date.now(),scores:fields.map(f=>Number(f.value))});
        localStorage.setItem(key,JSON.stringify(rows));
        fields.forEach(f=>f.value='');drafts.delete(selected);status.textContent='評価を保存しました。';means();
      }catch{status.textContent='保存できません。入力と既存記録を保持しています。';}
    };
    if(location.hash==='#feel')el('feel').open=true;
    window.addEventListener('storage',means);means();
  }
  setupFeel();
})();
