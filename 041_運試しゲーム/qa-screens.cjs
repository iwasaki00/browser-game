// Deterministic checkpoints on the real playback path. No modifications to game files.
const {launch,open,point,out,save,sizes}=require('./qa-browser.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const trial=process.argv.includes('--before');
const folder=trial?'before-screens':'screens';
const phases=['ready','moving','approach','done'];
const rows=[];
async function scan(p,name,dir) {
  const state=await p.evaluate(()=>{
    const failures=[];
    const visible=n=>n.getClientRects().length>0;
    const items=sel=>[...document.querySelectorAll(sel)].filter(visible);
    const home=main.dataset.state==='home';
    const buttons=items('button');
    const rect=n=>n.getBoundingClientRect();
    if(document.documentElement.scrollWidth>innerWidth||scrollX||scrollY)failures.push('scroll');
    if(home&&buttons.length!==11)failures.push('cards');
    const within=r=>r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1;
    for(const n of items('h1,header button,footer button,#field,#cards,#hint')) {
      if(!within(rect(n)))failures.push('overflow '+(n.id||n.tagName));
    }
    const min=Math.min(...buttons.map(n=>Math.min(rect(n).width,rect(n).height)));
    if(min<43.99)failures.push('hit '+min);
    if(buttons.some(n=>n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+1))failures.push('label');
    const r=rect(field),h=rect(title);
    if(!home){
      if(Math.abs(r.width/r.height-.68)>.001)failures.push('aspect');
      if(h.top<rect(document.querySelector('header')).top-1||h.bottom>rect(document.querySelector('header')).bottom+1)failures.push('title');
      if(h.right>rect(document.querySelector('#sound')).left+.5)failures.push('overlap');
      if(!title.textContent.includes(current.name))failures.push('wrong title');
    }
    const canvases=items('canvas');
    if(canvases.length!==(!home&&Number(current.id)>=3?1:0))failures.push('canvas count');
    for(const n of canvases){
      const b=rect(n);
      if(!within(b)||Math.abs(b.width/b.height-n.width/n.height)>.002)failures.push('canvas clip');
      if(n.id!=='coin'&&Math.max(Math.abs(b.left-r.left),Math.abs(b.bottom-r.bottom))>1)failures.push('canvas edge');
    }
    return {id:main.dataset.game,state:main.dataset.state,route:tape?.route,title:title.textContent,
      canvases:canvases.map(c=>c.id),min,field:[r.width,r.height],failures};
  });
  rows.push({dir,name,...state});
  await p.screenshot({path:path.join(out,dir,name+'.png')});
}
async function run(engine,size,b){
  const p=await open(b,size);
  const dir=folder+'/'+engine+'/'+size[0];
  fs.mkdirSync(path.join(out,dir),{recursive:true});
  await p.evaluate(async()=>{
    await Promise.all([...document.images].map(i=>i.decode()));
    await document.fonts.ready;
  });
  await scan(p,'00-home',dir);
  await p.evaluate(()=>{const cards=document.querySelector('#cards');cards.scrollTop=cards.scrollHeight;});
  await scan(p,'00-more',dir);
  await p.locator('#sound').tap();
  await p.locator('#cards button').first().tap();
  await p.evaluate(()=>{
    const queue=new Map();let serial=0;
    window.requestAnimationFrame=f=>{queue.set(++serial,f);return serial;};
    window.cancelAnimationFrame=i=>queue.delete(i);
    window.frame=ms=>{
      const work=[...queue.values()];queue.clear();
      if(work.length!==1)throw Error('Unexpected RAF '+work.length);
      work[0](ms);
    };
    // Same tap and random streams at every size. Include the new pair finish.
    const choose=Variety.choose;
    Variety.choose=(g,x,y,s,m,h)=>choose(g,x,y,s,m,h,()=>g.id==='09'?.01:.8,()=>g.id==='07'?.999:.12);
  });
  for(let i=1;i<=10;i++){
    const id=String(i).padStart(2,'0');
    await scan(p,id+'-ready',dir);
    await p.touchscreen.tap(...await point(p));
    await p.evaluate(()=>{frame(0);frame(tape.impact*430);});
    await scan(p,id+'-moving',dir);
    await p.evaluate(()=>frame((tape.impact-.12)*1000));
    await scan(p,id+'-approach',dir);
    await p.evaluate(()=>frame(tape.length*1000+1));
    await scan(p,id+'-done',dir);
    await p.locator('#next').tap();
  }
  assert.equal(await p.evaluate(()=>main.dataset.game),'01');
  assert.deepEqual(p.failures,[]);
  await p.close();
  const errors=rows.filter(r=>r.dir===dir&&r.failures.length);
  console.log(dir,errors.length,[...new Set(errors.flatMap(e=>e.failures))]);
}
function gallery(){
  const titles=['待機','動作中','成功120ms前','成功後'];
  let html='<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>運試しゲーム v1.3.0 画面比較</title><style>body{font:16px system-ui;background:#f6f3ec;color:#183d43;max-width:1500px;margin:auto;padding:1em}nav{position:sticky;top:0;padding:1em;background:#153c41;display:flex;flex-wrap:wrap;gap:12px}a{color:white}section{scroll-margin-top:100px}article{display:grid;grid-template-columns:repeat(4,1fr);gap:1em}figure{margin:0}img{width:100%;border:1px solid #ddd}figcaption{font-size:14px;padding:.5em 0}@media(max-width:780px){article{grid-template-columns:repeat(2,1fr)}}</style><h1>運試しゲーム　画面比較</h1><nav>';
  for(let i=0;i<=10;i++)html+='<a href="#g'+i+'">'+(i||'ホーム')+'</a>';
  html+='</nav>';
  for(let i=0;i<=10;i++) {
    const id=String(i).padStart(2,'0');
    const set=rows.filter(r=>r.name.startsWith(id+'-'));
    html+='<section id="g'+i+'"><h2>'+set[0].title+'</h2>';
    for(const dir of new Set(set.map(r=>r.dir))){
      html+='<h3>'+dir.split('/').slice(1).join('　')+'px</h3><article>';
      for(const r of set.filter(r=>r.dir===dir)){
        const file=r.dir+'/'+r.name+'.png',phase=r.name.split('-')[1];
        const label=titles[phases.indexOf(phase)]||(phase==='home'?'先頭':'末尾');
        html+='<figure><figcaption>'+label+'</figcaption><a href="'+file+'"><img loading="lazy" alt="'+r.name+'" src="'+file+'"></a></figure>';
      }
      html+='</article>';
    }
    html+='</section>';
  }
  save(folder+'.html',html+'</html>\n');
}
(async()=>{
  for(const engine of ['chromium','webkit']){
    const b=await launch(engine);
    try {for(const s of trial?[sizes[0],sizes[3]]:sizes)await run(engine,s,b);}
    finally {await b.close();save(folder+'.json',rows);}
  }
  gallery();
  if(rows.some(r=>r.failures.length))process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
