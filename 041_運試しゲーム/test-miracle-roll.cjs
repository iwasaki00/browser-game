'use strict';
// Independent pass over sustained rolling, excluding free hops over the crest.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {M,L}=new Function(['games/11-long-shot/shot-physics','games/11-long-shot/long-shot','games/11-long-shot/miracle'].map(n=>
  fs.readFileSync(__dirname+'/'+n+'.js','utf8')).join('\n')+'\nreturn {M:Miracle,L:LongShot}')();
const rows=[];
for(const route of ['M1','M2','M3']){
  let seed=1640,success=0,supported=0,rolling=0,seconds=0,slip=0;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<1024;i++){
    const a=i<32?i*Math.PI/4:random()*Math.PI*2;
    const d=i===0?0:i<32?[5,32,70,1e6][Math.floor(i/8)]:random()*100;
    const dx=i===0?-48:i===1?0:d*Math.cos(a),dy=i===0?32:i===1?0:d*Math.sin(a);
    const {shot:s}=M.search(route,L.pull(dx,dy));
    if(!s)continue;
    success++;
    const decks=s.hits.filter(h=>h.e);
    if(decks.length)assert(decks.at(-1).t<s.landing);
    if(decks.length===2)assert(decks[1].t-decks[0].t>.6&&decks[1].t-decks[0].t<3);
    const ground=s.hits.find(h=>h.kind==='ramp');
    assert(ground.t===s.landing&&ground.x>s.geometry.terrain[3][0]&&ground.x<s.geometry.terrain.at(-1)[0]);
    const contacts=new Map(s.hits.filter(h=>h.kind==='ramp').map(h=>[h.step,h]));
    for(let j=1;j<s.frames.length;j++){
      const f=s.frames[j],p=s.frames[j-1];
      if(p.t<s.landing||f.t>s.edgeTime)continue;
      const h=contacts.get(Math.round(f.t*120));
      if(!h)continue;
      const distance=Math.hypot(f.x-p.x,f.y-p.y);
      supported+=distance;
      if(!h.torque)continue;
      const err=Math.abs(12*(f.angle-p.angle)-distance);
      slip=Math.max(slip,err);
      assert(err<1e-5);
      rolling+=distance;seconds+=f.t-p.t;
    }
  }
  rows.push({route,success,supportedDistance:supported/success,rollingDistance:rolling/success,seconds:seconds/success,maxSlip:slip});
}
console.log(rows);
fs.writeFileSync(__dirname+'/miracle-1.6.4/rolling.json',JSON.stringify(rows,null,2)+'\n');
