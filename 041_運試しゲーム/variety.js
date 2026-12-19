'use strict';
const Variety=(()=>{
  const modes=['BALANCED','SURPRISE','QUICK'];
  // Normal candidates, surprise targets, independently drawn special.
  const rules={
    '01':[['direct','bounce','return'],['return','bounce']],
    '02':[['direct','wall','rim'],['rim']],
    '03':[['flip','roll','return'],['return']],
    '04':[['clean','rock','bounce'],['rock','bounce'],'cap'],
    '05':[['swish','bank','rim'],['rim'],'buzzer'],
    '06':[['direct','combo','bank'],['combo','bank'],'long'],
    '07':[['single','chain','bounce','duet'],['duet','bounce'],'together'],
    '08':[['straight','flip','retry'],['retry'],'wall'],
    '09':[['direct','spin','wall'],['wall','spin'],'triple'],
    '10':[['slide','chain','tight'],['tight'],'ring']
  };
  // Never change the incoming vector. Exclude branches that require a
  // particular rail, starting quadrant, target ball or approach angle.
  function allowed(id,name,x,y,base) {
    if(name===base)return true;
    switch(id) {
      case '01':return name==='direct'||(base!=='bounce'&&name==='return');
      case '02':return name==='rim'||(name==='direct'&&base!=='wall')||
        (name==='wall'&&base==='rim'&&y>-.99*Math.hypot(x,y));
      case '03':return name!=='roll';
      case '05':return name!=='swish';
      case '06':return name==='bank'||name===(x<0?'combo':'direct');
      case '07':return name!=='bounce';
      case '09':return name==='direct'||(base!=='wall'&&name==='spin')||
        (name==='wall'&&Math.abs(x)>.5*Math.hypot(x,y));
      default:return true;
    }
  }
  function candidates({id,model},x,y,selected,random) {
    const args=[x,y];
    if(id==='07'||id==='10')args.push(selected);
    args.push(random);
    const base=model.launch(...args);
    const [routes,,special]=rules[id];
    if(base.route===special)return [base];
    return [base,...routes.filter(r=>r!==base.route&&allowed(id,r,x,y,base.route))
      .map(r=>model.launch(...args,r))];
  }
  function choose(game,x,y,pick,mode,history=[],rare=Math.random,random=Math.random) {
    const options=candidates(game,x,y,pick,rare);
    const natural=options[0].route;
    const surprise=rules[game.id][1];
    const fastest=Math.min(...options.map(o=>o.length));
    const weights=options.map(({route,length},i)=>{
      let w=i===0?(mode==='BALANCED'?9:2):1;
      if(mode==='SURPRISE'&&surprise.includes(route))w*=5;
      if(mode==='QUICK')w*=Math.exp(-4*(length-fastest));
      if(history.at(-1)===route)w*=history.at(-2)===route?0:.24;
      else if(history.at(-2)===route)w*=.75;
      return w;
    });
    let choice=0;
    if(options.length>1) {
      let r=random()*weights.reduce((a,b)=>a+b);
      choice=weights.findIndex(w=>(r-=w)<0);
    }
    const m=options[Math.max(0,choice)];
    m.natural=natural;
    return m;
  }
  const key=id=>'luck.variety.v1.'+id;
  const memory=new Map();
  function read(id) {
    if(memory.has(id))return memory.get(id);
    try {
      const stored=JSON.parse(localStorage.getItem(key(id)));
      const routes=rules[id][0].concat(rules[id][2]||[]);
      if(Array.isArray(stored))return stored.filter(r=>r&&modes.includes(r.mode)&&
        routes.includes(r.route)&&routes.includes(r.natural)&&typeof r.time==='string'&&
        Number.isFinite(r.seconds)&&Number.isSafeInteger(r.streak)).slice(-1000);
    } catch {}
    return [];
  }
  function history(id,mode) {
    return read(id).filter(r=>r.mode===mode).slice(-2).map(r=>r.route);
  }
  let previous='',streak=0;
  function complete(id,mode,m) {
    streak=previous===id?streak+1:1;
    previous=id;
    const rows=read(id).slice(-999);
    rows.push({mode,route:m.route,natural:m.natural,seconds:+m.length.toFixed(3),
      time:new Date().toISOString(),streak});
    try { localStorage.setItem(key(id),JSON.stringify(rows)); }
    catch { memory.set(id,rows); }
  }
  return {choose,candidates,modes,rules,history,complete,read};
})();
