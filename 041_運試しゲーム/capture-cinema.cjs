'use strict';
const {open,launch,url}=require('./qa-browser.cjs'),fs=require('node:fs');
const out=__dirname+'/cinema-1.6.3/';
fs.mkdirSync(out,{recursive:true});
(async()=>{
  const browser=await launch('chromium');
  try{
    const p=await open(browser,[390,844]);
    await p.goto(url+'cinema.html');
    let html='<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>11 演出比較</title><style>body{background:#0c2734;color:white;max-width:1000px;margin:auto;padding:16px;font:16px system-ui}a{color:#ffda78}img{width:100%}div{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}</style><h1>超ロングショット　v1.6.3</h1><a href="../cinema.html">映像と人手評価を開く</a><p>390 × 844、拡大表示。各行は同一時刻。左から先読み、広角発射、ゴール重視。移動距離は横方向のワールド単位。</p>';
    for(const route of 'ABC'){
      html+='<h2>軌道 '+route+'</h2><div>';
      for(const id of ['0','1','2','3']){
        const data=await p.evaluate(({route,id})=>{
          for(const [name,value] of [['route',route],['preset',id]]){
            const menu=document.getElementById(name);menu.value=value;menu.onchange();
          }
          const s=Cinema.track;
          const deck=s.events.filter(h=>h.kind.startsWith('deck'));
          const times=route==='A'?[.1,s.apex,s.impact-1,s.events[0].t-.03,s.impact]:
            route==='B'?[.1,deck[0].t-.15,deck[0].t,deck[0].t+.18,...deck.slice(1).map(h=>h.t),s.impact]:
            [.1,s.events[0].t,s.impact-2,s.impact-.9,s.impact];
          const sheet=document.createElement('canvas'),tile=document.querySelector('canvas');
          const h=Math.round(300*tile.height/tile.width);
          sheet.width=900;sheet.height=44+(h+34)*times.length;
          const ctx=sheet.getContext('2d');
          ctx.fillStyle='#102e39';ctx.fillRect(0,0,sheet.width,sheet.height);
          ctx.font='bold 20px system-ui';ctx.fillStyle='#ffda78';
          ctx.fillText('軌道 '+route+'   /   '+(id==='0'?'NEW 基準':'候補 '+id)+'    X −48   Y 32    390 × 844   拡大',14,28);
          ctx.font='16px system-ui';ctx.fillStyle='white';
          document.querySelectorAll('[data-mode]').forEach((btn,i)=>{
            btn.click();
            times.forEach((t,j)=>{
              const top=44+j*(h+34);
              CinemaView.render(tile,s,Cinema.view,t);
              ctx.fillText(btn.textContent+'   '+t.toFixed(3)+' s',i*300+10,top+23);
              ctx.drawImage(tile,i*300,top+34,300,h);
            });
          });
          return sheet.toDataURL('image/jpeg',.91);
        },{route,id});
        const name=route+id+'.jpg';
        fs.writeFileSync(out+name,Buffer.from(data.split(',')[1],'base64'));
        html+='<a href="'+name+'">'+route+(id==='0'?' 基準':' 候補 '+id)+'<img loading="lazy" src="'+name+'" alt="軌道 '+route+' の連続画像"></a>';
      }
      html+='</div>';
    }
    html+='<h2>通常プレイと比較LABの拡大表示</h2>';
    for(const w of [320,390,430])html+='<h3>'+w+' px</h3><div><img src="'+w+'-game.png"><img src="'+w+'-large.png"></div>';
    fs.writeFileSync(out+'index.html',html+'</html>\n');
  }finally{await browser.close();}
})();
