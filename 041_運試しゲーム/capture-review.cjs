'use strict';
// Static contact sheets use the live review renderer in a disposable browser.
const {launch,open,url}=require('./qa-browser.cjs');
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'review-1.6.1');
async function capture(){
  const b=await launch('chromium');
  try{
    const page=await open(b,[390,844]);
    await page.goto(url+'review.html');
    const results=[];
    let html='<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>映像比較 1.6.1</title><style>body{background:#f7f4eb;color:#153e48;font:16px/1.5 system-ui;margin:auto;max-width:1100px;padding:14px}div{display:grid;grid-template-columns:1fr 1fr;gap:10px}img{width:100%;border-radius:8px}figure{margin:0}h2{border-bottom:3px solid #318883}a{color:teal}@media(max-width:600px){div{grid-template-columns:1fr}}</style><h1>11　映像比較 v1.6.1</h1><a href="../review.html">同期プレイヤーへ</a>　<a href="metrics.json">計測記録</a><p>代表入力 X −48、Y ＋32。両方式を同じ経過秒で撮影。先読み追従を使用し、最後の2組で同じ頂点を固定・中央追従と比較します。減速は終盤の低速区間を抽出。時刻は発射からの秒数です。</p>';
    for(const route of 'ABC'){
      fs.mkdirSync(path.join(root,route),{recursive:true});
      await page.selectOption('#route',route);
      const info=await page.evaluate(()=>{
        const tracks=Review.tracks;
        const data=tracks.map(s=>{
          const cameras={};
          for(const type of ['fixed','center','lead']){
            const {distance,screen,peak,stops}=ReviewData.camera(s,type);
            cameras[type]={distance,screen,peak,stops};
          }
          const {name,route,initial,delta,degrees,metrics,warnings,events,apex,goal}=s;
          const end=s.frames.find(f=>f.t>=s.impact);
          return {name,route,initial,delta,degrees,metrics,warnings,events,apex,goal,cameras,
            friction:end.friction??null,drag:end.drag};
        });
        const times=[{t:.1,label:'発射直後'}];
        for(const s of tracks){
          const add=(t,label)=>times.push({t,label:s.name+' '+label});
          add(s.apex,'最高点');
          const slow=s.frames.filter(f=>f.t>=s.impact*.65&&f.t<s.impact-.15)
            .reduce((a,b)=>a.speed<b.speed?a:b);
          add(slow.t,'終盤の低速点');
          for(const e of s.events){
            if(e.t>=s.impact)continue;
            add(e.t-.04,e.title+' 接触前');add(e.t+.04,e.title+' 接触後');
          }
          add(s.impact-.1,'ゴール直前');add(s.impact,'到達');add(s.impact+.06,'到達後');
        }
        times.sort((a,b)=>a.t-b.t);
        for(const type of ['fixed','center'])times.push({t:tracks[1].apex,label:'NEW 頂点・'+(type==='fixed'?'固定':'中央追従'),type});
        return {times,data};
      });
      results.push(...info.data);
      html+='<h2>'+route+'　'+({A:'放物線',B:'反射連鎖',C:'減速'})[route]+'</h2>';
      for(const [i,scene] of info.times.entries()){
        const images=await page.evaluate(({t,type})=>Review.tracks.map(s=>{
          const view=ReviewData.camera(s,type||'lead'),c=document.createElement('canvas');
          c.width=1280;c.height=576;
          const time=Math.min(s.length,t);
          Review.stage(c,s,view,time);
          const ctx=c.getContext('2d');
          ctx.fillStyle='#143c45';ctx.fillRect(0,251,200,37);ctx.fillStyle='white';ctx.font='bold 21px monospace';
          ctx.fillText(s.name+'  '+time.toFixed(3)+' s',12,277);
          return c.toDataURL().split(',')[1];
        }),scene);
        html+='<h3>'+scene.label+'　'+scene.t.toFixed(3)+' s</h3><div>';
        images.forEach((png,j)=>{
          const name=j?'NEW':'OLD',file=route+'/'+String(i+1).padStart(2,'0')+'-'+name+'-'+scene.t.toFixed(3)+'.png';
          fs.writeFileSync(path.join(root,file),Buffer.from(png,'base64'));
          html+='<figure><img loading="lazy" alt="'+name+' '+scene.label+'" src="'+file+'"></figure>';
        });
        html+='</div>';
      }
      console.log(route,2*info.times.length,'PNG');
    }
    if(page.failures.length)throw Error(page.failures.join());
    fs.writeFileSync(path.join(root,'metrics.json'),JSON.stringify({input:[-48,32],results},null,2)+'\n');
    fs.writeFileSync(path.join(root,'index.html'),html.replaceAll('<h3>','\n<h3>')+'</html>\n');
  }finally{await b.close();}
}
capture().catch(e=>{console.error(e);process.exitCode=1;});
