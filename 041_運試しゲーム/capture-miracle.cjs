'use strict';
const {open,launch,url}=require('./qa-browser.cjs'),fs=require('node:fs');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const out=__dirname+'/miracle-1.6.4/';
fs.mkdirSync(out,{recursive:true});
(async()=>{
  const b=await launch('chromium');
  try{
    const p=await open(b,[390,844]);
    await p.goto(url+'miracle.html');
    let html='<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>11 MIRACLE LONG SHOT</title><style>body{max-width:1120px;margin:auto;padding:16px;background:#102e39;color:white;font:16px system-ui}main{display:flex;flex-wrap:wrap;gap:16px}section{flex:1;min-width:255px}video{width:100%;border-radius:12px}a{color:#ffda78}button{padding:10px;margin:2px;border:0;border-radius:8px;background:#ffda78}</style><h1>MIRACLE LONG SHOT</h1><p>共通入力 X −48 / Y 32　シード1640・先頭入力　自動追従 M　390 × 844　重力90　120 Hz</p><p>30 fps 無音。ボタンで各場面に移動できます。</p><a href="../miracle.html">音付きの研究モードで評価</a><main>';
    for(const stage of ['M1','M2','M3']){
      await p.selectOption('#stage',stage);
      const info=await p.evaluate(()=>{
        const s=LabShot.track;
        const steps=[['発射',.1],['最高点',s.apex],...s.events.filter(h=>h.e>0).map((h,i)=>['反射'+(i+1),h.t]),
          ['着地',s.land],['転がり',(s.land+s.edge)/2],['縁',s.edge],['成功',s.impact]];
        const tile=document.createElement('canvas');tile.width=540;tile.height=924;
        const sheet=document.createElement('canvas');sheet.width=540;sheet.height=1000;
        const c=sheet.getContext('2d'),v=MiracleView.camera(s);
        window.batch=(i,n)=>Array.from({length:n},(_,j)=>{
          const t=(i+j)/30;
          MiracleView.render(tile,s,v,t);c.fillStyle='#102e39';c.fillRect(0,0,540,1000);
          c.drawImage(tile,0,76);c.fillStyle='#ffda78';c.font='bold 24px sans-serif';
          c.fillText(s.route+'    MIRACLE LONG SHOT     '+t.toFixed(2)+' s',15,32);
          c.fillStyle='white';c.font='18px sans-serif';
          c.fillText('CAM M    X -48   Y 32    SEED 1640    120 Hz',15,60);
          return sheet.toDataURL('image/jpeg',.93).split(',')[1];
        });
        return {steps,n:Math.ceil(s.length*30),layout:s.result.best.layout,initial:s.result.best.initial};
      });
      const proc=spawn('ffmpeg',['-loglevel','error','-y','-f','image2pipe','-framerate','30','-vcodec','mjpeg','-i','pipe:0','-c:v','libx264','-threads','2','-preset','veryfast','-crf','19','-pix_fmt','yuv420p','-movflags','+faststart',out+stage+'.mp4'],{windowsHide:true,stdio:['pipe','ignore','inherit']});
      const exited=once(proc,'exit');
      for(let i=0;i<info.n;i+=20){
        for(const data of await p.evaluate(([i,n])=>batch(i,n),[i,Math.min(20,info.n-i)]))
          if(!proc.stdin.write(Buffer.from(data,'base64')))await once(proc.stdin,'drain');
      }
      proc.stdin.end();if((await exited)[0])throw Error('ffmpeg');
      fs.writeFileSync(out+stage+'.json',JSON.stringify(info,null,2)+'\n');
      html+='<section><h2>'+stage+'</h2><video id="'+stage+'" controls playsinline preload="metadata" src="'+stage+'.mp4"></video><p>反発 '+(info.layout.decks.map(d=>d.e).join(' / ')||'なし')+'　抵抗 '+info.layout.rolling+'</p>';
      for(const [name,t] of info.steps)html+='<button data-id="'+stage+'" data-t="'+t+'">'+name+' '+t.toFixed(2)+'s</button>';
      html+='</section>';console.log(stage,info.n);
    }
    fs.writeFileSync(out+'index.html',html+'</main><script>for(const b of document.querySelectorAll("button"))b.onclick=()=>{const v=document.getElementById(b.dataset.id);v.pause();v.currentTime=+b.dataset.t}</script></html>\n');
  }finally{await b.close();}
})();
