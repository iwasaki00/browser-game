'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const out=__dirname+'/cinema-1.6.3/';
fs.mkdirSync(out,{recursive:true});
const {D,V,C,R}=new Function(['games/11-long-shot/shot-physics','games/11-long-shot/long-shot','replay','games/11-long-shot/review-data','games/11-long-shot/feel-physics','games/11-long-shot/feel-view','games/11-long-shot/cinema-view'].map(n=>
  fs.readFileSync(__dirname+'/'+n+'.js','utf8')).join('\n')+'\nreturn {D:ReviewData,V:FeelView,C:CinemaView,R:Replay}')();
const hash=s=>crypto.createHash('sha256').update(JSON.stringify([s.tape,s.events,s.frames])).digest('hex');
const rows=[],misses=[];
for(const route of 'ABC')for(const [dx,dy] of [[-48,32],[0,0],[0,-70],[-36,12],[70,25],[-500,500]]){
  const [old,base]=D.pair(route,dx,dy);
  for(const preset of ['OLD',0,1,2,3]){
    let s;
    try{s=preset==='OLD'?old:preset===0?base:V.compare(route,dx,dy,preset)[1];}
    catch(e){if(!e.message.includes('探索失敗'))throw e;misses.push({route,dx,dy,preset});continue;}
    const before=hash(s);
    for(const mode of 'ABC'){
      const v=C.camera(s,mode);
      if(mode==='A')assert.deepEqual(v.frames,D.camera(s,'lead').frames.map(({x,y,t})=>({x,y,t,z:1})));
      let dv=0,dz=0,ddz=0,margin=Infinity,visible=0;
      for(const [i,a] of v.frames.entries()){
        const b=v.frames[i-1],c=v.frames[i-2],f=s.frames[i];
        const x=Math.abs(a.x-f.x)*a.z,y=(f.y-a.y)*a.z;
        // Smallest expanded viewport is 320 x 391 in CSS pixels.
        margin=Math.min(margin,170-x-12*a.z,207+y-58-12*a.z,207-y-71-12*a.z);
        // Conservative common bounds excluding the distance and history overlays.
        if(a.t<=s.impact&&Math.abs(a.x-s.goal)*a.z+s.width*a.z<170&&
           (436-a.y)*a.z<136&&(400-a.y)*a.z> -149)visible+=1/120;
        if(b)dz=Math.max(dz,Math.abs(a.z-b.z));
        if(c&&a.t-b.t>1/120-1e-7){
          dv=Math.max(dv,120*Math.hypot(a.x-2*b.x+c.x,a.y-2*b.y+c.y));
          ddz=Math.max(ddz,120*Math.abs(a.z-2*b.z+c.z));
        }
        if(i%4===0)assert.deepEqual(R.sample(s.tape,a.t),R.sample(s.tape,(a.t*2)*.5));
      }
      assert.equal(hash(s),before);
      rows.push({route,preset,dx,dy,mode,dv,dz,ddz,margin,visible,hash:before});
    }
  }
}
for(const mode of 'ABC'){
  const list=rows.filter(r=>r.mode===mode);
  for(const field of ['dv','dz','ddz','margin']){
    const a=list.slice().sort((a,b)=>(field==='margin'?1:-1)*(a[field]-b[field]))[0];
    console.log(mode,field,a[field],a.route,a.preset,a.dx,a.dy);
  }
}
console.log(rows.length,misses.length);
fs.writeFileSync(out+'checks.json',JSON.stringify({rows,misses},null,2)+'\n');
// A is the unmodified reference. Keep its measured flags visible.
console.log('camera change flags',rows.filter(r=>r.dv>12).map(r=>r.mode+'/'+r.route+r.preset));
assert(rows.every(r=>r.margin>0&&r.dz<.005&&r.ddz<.03));
assert(rows.filter(r=>r.mode!=='A').every(r=>r.dv<=12));
