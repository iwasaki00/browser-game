// node analyze.mjs [--baseline]   (stdout is Markdown)
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const cwd=fileURLToPath(new URL('.',import.meta.url));
const old=process.argv.includes('--baseline');
const names=['block','paper','coin','bottle','hoops','pool','puzzle','usb','darts','cable'];
function sourcePath(name) {
  const id=names.indexOf(name)+1;
  return id ? 'games/'+String(id).padStart(2,'0')+'-'+name+'/'+name+'.js' : name+'.js';
}
const source=f=>old?execFileSync('git',['show','bd7f0a0:./'+f+'.js'],{cwd,encoding:'utf8'}):
  readFileSync(new URL(sourcePath(f),import.meta.url),'utf8');
let tick;
const {models,Replay,decorate}=new Function('requestAnimationFrame',
  [...names,'replay','sound'].map(source).join('\n')+
  '\nreturn {models:[Block,Paper,Coin,Bottle,Hoops,Pool,Puzzle,USB,Darts,Cable],Replay,decorate:typeof withContacts==="function"?withContacts:(_,m)=>m}')(f=>tick=f);
// Per 120 Hz frame: displacement, delta velocity, delta angular velocity,
// extra travel vs chord over the last 150 ms, minimum input/launch cosine.
// Higher limits for gravity, cushion impulses, rolling and end-on rotation.
const limits=[
  [4,18,.18,1,.97],[7,30,.3,3,.97],[4,20,.35,2,.97],[7,55,1,5,.9],
  [7,35,.3,4,.92],[6,35,2,2,.95],[5,25,.4,3,.95],[4,20,.4,2,.97],
  [7,45,.35,2,.97],[4,30,.4,3,.92]
];
const hypot=Math.hypot;
const dist=(a,b)=>hypot(a[0]-b[0],a[1]-b[1]);
function bodies(g,p,m) {
  if(g===6||g===7)return [0,1,2,3].map(i=>[p['x'+i],p['y'+i],p['a'+i]]);
  if(g===9)return m.tracks.map((_,i)=>[p['x'+i],p['y'+i],p['angle'+i]+p['wobble'+i]]);
  if(g===10)return Array.from({length:75},(_,i)=>[p['x'+i],p['y'+i],p.tilt+p.arc*(.5-i/74)]);
  return [[p.x,p.y-(g===8?p.depth:0),p.angle]];
}
function penetration(g,M,p,b) {
  switch(g) {
    case 1:return Math.max(0,10+20*(Math.abs(Math.sin(p.angle))+Math.abs(Math.cos(p.angle)))-Math.min(p.x,340-p.x,p.y,500-p.y));
    case 2:return Math.max(0,30*(1-.31*p.depth)-Math.min(p.x,340-p.x,p.y,500-p.y));
    case 3:return p.depth>0?Math.max(0,M.width(p.angle)-M.slot.width):Math.max(0,p.y+M.radius-500);
    case 4:return Math.max(0,p.y+M.support(p.angle,p.scale)-M.floor);
    case 5:return Math.max(0,M.boardZ+p.r-p.z);
    case 6:return Math.max(0,...b.flatMap((a,i)=>b.slice(i+1).map(c=>2*M.r-dist(a,c))));
    case 7:return Math.max(0,...b.map(([x,y])=>M.radius-Math.min(x,340-x,y,500-y)));
    case 8:return Math.max(0,M.port.y-p.y,p.depth>0&&M.fit(p.x,p.angle)!=='fits'?p.depth:0);
    case 9:return Math.max(0,...b.map(([x],i)=>Math.max(M.wall-Math.min(x,340-x),p['gap'+i]>0?p['depth'+i]:0)));
    case 10:return Math.max(0,...b.map(([x,y])=>4-Math.min(x,340-x,y,500-y)));
  }
}
function contacts(g,m) {
  if(g===6)return [...m.events.map(e=>e.time),m.impact];
  if(g===7)return [...(m.hit?[m.hit]:[]),...m.tracks.map(t=>t.finish)];
  if(g===8)return [...(m.route==='wall'?[m.hit]:[]),...m.contacts,m.impact];
  if(g===9)return [...(m.hit?[m.hit]:[]),...m.tracks.map(t=>t.strike)];
  if(g===10)return [...(m.route==='slide'?[m.release[1]]:m.release),m.impact];
  return [...(m.hit&&m.route!=='buzzer'?[m.hit]:[]),m.impact];
}
function measure(g,M,m,x,y,row,hash) {
  const tape=Replay.record(decorate(String(g).padStart(2,'0'),m)),hits=contacts(g,m);
  const audio=[];
  let frame=0,done=false;
  const emit=()=>audio.push(frame/60);
  Replay.play(tape,1,()=>{},emit,()=>done=true,emit);
  for(;!done&&frame<600;frame++)tick(frame*1000/60);
  for(const t of hits) {
    const lag=Math.min(...audio.map(s=>Math.abs(t-s)));
    if(lag>.05)row.missing++;else row.lag=Math.max(row.lag,lag*1000);
  }
  const point=t=>{
    const p=m.pose(t);
    if(g===9)return [p.x0-M.point*p.scale0*Math.sin(p.angle0),p.y0+M.point*p.scale0*Math.cos(p.angle0)];
    const b=bodies(g,p,m);
    return b[g===10?74:0];
  };
  if(x||y) {
    const a=point(0),b=point(.01);
    row.cos=Math.min(row.cos,((b[0]-a[0])*x+(b[1]-a[1])*y)/(dist(a,b)*hypot(x,y)));
  }
  const stop=[1,2,3,8].includes(g)?m.duration:m.impact;
  const start=stop-.15;
  let last=bodies(g,m.pose(start),m);
  const chord=last,travel=last.map(()=>0);
  for(let j=1;j<=18;j++) {
    const next=bodies(g,m.pose(start+j/120),m);
    next.forEach((p,i)=>travel[i]+=dist(last[i],p));
    last=next;
  }
  row.extra=Math.max(row.extra,...travel.map((v,i)=>v-dist(chord[i],last[i])));
  let prev,velocity;
  for(let j=0;j/120<=m.length;j++) {
    const t=j/120,p=m.pose(t),b=bodies(g,p,m);
    if(j%12===0)hash.update(JSON.stringify(p));
    row.over=Math.max(row.over,penetration(g,M,p,b));
    if(prev) {
      const v=b.map((a,i)=>a.map((z,k)=>(z-prev[i][k])*120));
      const free=!hits.some(h=>Math.abs(h-(t-1/120))<=.017);
      v.forEach((a,i)=>{
        row.step=Math.max(row.step,hypot(a[0],a[1])/120);
        if(velocity&&free) {
          row.dv=Math.max(row.dv,dist(a,velocity[i]));
          row.dw=Math.max(row.dw,Math.abs(a[2]-velocity[i][2]));
        }
      });
      velocity=v;
    }
    prev=b;
  }
  row.times.push(m.length);
}
console.log('# '+(old?'v1.0.0 bd7f0a0':'v1.1.0')+'\n\n|作品・経路|件数|秒 (最短–最長)|移動|Δv|Δω|終盤余分距離|侵入|音差ms|音なし|方向cos|候補|\n|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---|');
const signatures=[];
for(const [i,M] of models.entries()) {
  const g=i+1,rows={},hash=createHash('sha256');
  for(const speed of [0,140,750,2200]) for(let d=0;d<(speed?16:1);d++) {
    const x=speed*Math.cos(d*Math.PI/8),y=speed*Math.sin(d*Math.PI/8);
    for(const r of g>3?[.9,0]:[.9]) {
      const args=g===7?[0]:g===10?[{}]:[];
      const m=M.launch(x,y,...args,()=>r);
      const row=rows[m.route]??={times:[],step:0,dv:0,dw:0,extra:0,over:0,lag:0,missing:0,cos:1};
      measure(g,M,m,x,y,row,hash);
    }
  }
  for(const [name,row] of Object.entries(rows)) {
    const {times,step,dv,dw,extra,over,lag,missing,cos}=row;
    const flags=['移動','Δv','Δω','終盤','入力'].filter((_,k)=>k===4?cos<limits[i][k]:[step,dv,dw,extra][k]>limits[i][k]);
    if(over>.01)flags.push('侵入');
    if(missing||lag>17)flags.push('音');
    console.log('|'+[g+' '+name,times.length,Math.min(...times).toFixed(2)+'–'+Math.max(...times).toFixed(2),
      ...[step,dv,dw,extra,over,lag,missing,cos].map(v=>+v.toFixed(3)),flags.join(' ')||'—'].join('|')+'|');
  }
  signatures.push(names[i]+' '+hash.digest('hex').slice(0,16));
}
console.log('\n100 msごとの姿勢 SHA-256 先頭16桁\n\n    '+signatures.join('\n    '));
