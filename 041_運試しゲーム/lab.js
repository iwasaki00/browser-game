'use strict';
(()=>{
  const el=id=>document.getElementById(id);
  const names=['ピタッとブロック','ゴミ箱シュート','コイン投入口','ボトルフリップ','奇跡のバスケット',
    '奇跡のビリヤード','ピタッとパズル','USB一発挿し','奇跡のダーツ','スルスルほどけるケーブル'];
  const labels=['操作感','動きの自然さ','成功した瞬間の爽快感','もう一度遊びたい度'];
  const versions=['v1.0.0','v1.1.0','v1.2.0'];
  const modes=['BALANCED','SURPRISE','QUICK'];
  const mode=el('mode'),link=el('link');
  mode.onchange=()=>el('play').href='index.html?mode='+mode.value;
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
  names.forEach((name,i)=>game.add(new Option(ids[i]+' '+name,ids[i])));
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
        if(version!==versions[2]||!validPlay(play))throw Error();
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
    for(const start of [1,0]) {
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
      }).filter(r=>r.count).sort((a,b)=>b.score-a.score);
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
    el('linkLabel').hidden=el('version').value!==versions[2];
  }
  game.onchange=()=>{clearInputs();render();};
  el('version').onchange=clearInputs;
  form.onsubmit=e=>{
    e.preventDefault();
    const values=new FormData(form);
    const record={id:crypto.randomUUID?.()??Date.now()+'-'+Math.random(),
      game:game.value,version:el('version').value,time:new Date().toISOString(),
      scores:labels.map((_,i)=>Number(values.get('q'+i))),comment:el('comment').value};
    if(record.version===versions[2]&&link.value)record.play=JSON.parse(link.value);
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
})();
