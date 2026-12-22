'use strict';
const {open,launch,url}=require('./qa-browser.cjs');
const fs=require('node:fs'),assert=require('node:assert/strict');
const out=__dirname+'/cinema-1.6.3/';
fs.mkdirSync(out,{recursive:true});
const results=[];
async function test(b,engine,size){
  const [w,h]=size,p=await open(b,size);
  await p.tap('#experiment');
  const old=await p.locator('#launch').boundingBox();
  if(engine==='chromium')await p.screenshot({path:out+w+'-game.png'});
  await p.goto(url+'cinema.html');
  await p.waitForFunction(()=>window.document.querySelector('#seek').max!=='');
  const large=await p.locator('canvas').boundingBox();
  if(engine==='chromium')await p.screenshot({path:out+w+'-large.png'});
  await p.tap('#expand');
  const small=await p.locator('canvas').boundingBox();
  assert(Math.abs(old.width-small.width)<1&&Math.abs(old.height-small.height)<1,JSON.stringify({old,small}));
  assert(large.width>old.width&&large.height>old.height);
  await p.tap('#expand');
  const rows=await p.evaluate(()=>{
    const $=id=>document.getElementById(id),canvas=document.querySelector('canvas'),rows=[];
    if(document.documentElement.scrollWidth>innerWidth||document.querySelector('footer').getBoundingClientRect().bottom>innerHeight+1)throw Error('overflow');
    const press=id=>$(id).click();
    const choose=(id,value)=>{$(id).value=value;$(id).onchange();};
    let now=0,next;
    performance.now=()=>now;
    window.requestAnimationFrame=fn=>{next=fn;return 1;};
    window.cancelAnimationFrame=()=>{};
    const picture=ms=>{press('reset');press('play');now+=ms;next(now);press('play');return canvas.toDataURL();};
    for(const route of 'ABC'){
      choose('route',route);
      for(const id of ['old','0','1','2','3']){
        choose('preset',id);
        const s=Cinema.track,before=JSON.stringify(s);
        if(!s)throw Error($('error').textContent);
        for(const button of document.querySelectorAll('[data-mode]')){
          button.click();
          if(Cinema.track!==s||JSON.stringify(s)!==before)throw Error('track changed');
          const first=picture(2480);
          press('slow');const second=picture(4960);press('slow');
          if(first!==second||Math.abs(Cinema.time-2.48)>.0001)throw Error('half speed');
          rows.push(route+id+button.dataset.mode);
        }
      }
    }
    localStorage.setItem('luck.feel.v1','[{"legacy":1}]');
    const prior=JSON.stringify(Object.entries(localStorage));
    press('rate');
    document.querySelectorAll('#scores select').forEach((f,i)=>f.value=i%5+1);
    $('scores').requestSubmit();
    const saved=JSON.parse(localStorage.getItem('luck.cinema.v1'));
    if(saved[0].mode!=='C'||saved[0].preset!=='3'||saved[0].scores.length!==6||
       JSON.stringify(Object.entries(localStorage).filter(([k])=>k!=='luck.cinema.v1'))!==prior)throw Error('rating');
    return rows;
  });
  assert.equal(rows.length,45);
  assert.deepEqual(p.failures,[]);
  const item={engine,w,h,old,bottom:h-old.y-old.height,large,small,count:rows.length};
  console.log(engine,w,item.bottom,large.width,large.height,rows.length);
  results.push(item);await p.close();
}
(async()=>{
  for(const engine of ['chromium','webkit']){
    const b=await launch(engine);
    try{for(const size of [[320,568],[390,844],[430,932]])await test(b,engine,size);}
    finally{await b.close();}
  }
  fs.writeFileSync(out+'layout.json',JSON.stringify(results,null,2)+'\n');
})();
