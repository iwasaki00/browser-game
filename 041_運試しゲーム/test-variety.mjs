import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL(f+'.js',import.meta.url),'utf8');
const files=['games/01-block/block','games/02-paper/paper','games/03-coin/coin','games/04-bottle/bottle','games/05-hoops/hoops','games/06-pool/pool','games/07-puzzle/puzzle','games/08-usb/usb','games/09-darts/darts','games/10-cable/cable'];
let tick;
const {models,V,Replay,withContacts}=new Function('requestAnimationFrame',
  [...files,'variety','replay','sound'].map(read).join('\n')+
  ';return {models:[Block,Paper,Coin,Bottle,Hoops,Pool,Puzzle,USB,Darts,Cable],V:Variety,Replay,withContacts}')(fn=>tick=fn);
const failures=new Map(),seen=new Set();
let count=0,duets=0;
const numbers=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
function bodies(g,p,m) {
  if(g===6||g===7)return numbers(4,i=>[p['x'+i],p['y'+i],p['a'+i]]);
  if(g===9)return m.tracks.map((_,i)=>[p['x'+i],p['y'+i],p['angle'+i]]);
  if(g===10)return numbers(75,i=>[p['x'+i],p['y'+i],p.tilt]);
  return [[p.x,p.y-(g===8?p.depth:0),p.angle]];
}
function replay(id,m) {
  const tape=Replay.record(withContacts(id,m)),original=m.pose;
  m.pose=()=>assert.fail('recalculation');
  function play(rate) {
    let t=0,done=false;
    const frames=[],events=[];
    Replay.play(tape,rate,p=>frames.push(p),name=>events.push([name,t]),()=>done=true,()=>events.push(['rim',t]));
    for(;!done&&t<8000;t+=16)tick(t/rate);
    assert(done);
    return {frames,events};
  }
  const a=play(1);
  assert.deepEqual(a,play(.5));
  if(m.route==='duet')assert.deepEqual(a.events.map(e=>e[0]),['snap','complete']);
  m.pose=original;
}
for(const [index,model] of models.entries()) {
  const g=index+1,id=String(g).padStart(2,'0'),game={id,model};
  for(const mode of V.modes) {
    function sequence() {
      let seed=1234;
      const rng=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
      const log=[];
      for(let j=0;j<1000;j++) {
        const m=V.choose(game,0,0,undefined,mode,log,rng,rng);
        if(m.route!==V.rules[id][2])assert(!(log.at(-1)===m.route&&log.at(-2)===m.route));
        log.push(m.route);
      }
      return log;
    }
    assert.deepEqual(sequence(),sequence());
  }
  // Storage disabled, including failures while appending.
  const tap=V.choose(game,0,0,undefined,'BALANCED',[],()=>1,()=>0);
  V.complete(id,'BALANCED',tap);
  assert.deepEqual(V.history(id,'BALANCED'),[tap.route]);
  for(const speed of [0,140,750,2200,1e8]) for(let degree=0;degree<(speed?360:1);degree+=g===10?15:5) {
    const a=degree*Math.PI/180,x=Math.cos(a)*speed,y=Math.sin(a)*speed;
    for(const pick of g===7?[0,1,2,3]:[undefined]) {
      const candidates=V.candidates(game,x,y,pick,()=>.9);
      assert(candidates.length>=2,id);
      if(g>3)candidates.push(...V.candidates(game,x,y,pick,()=>0));
      for(const m of candidates) {
        const name=id+'/'+m.route,tag=name+'/'+speed+'/'+degree+'/'+pick;
        const check=(ok,what,t)=>{if(!ok&&!failures.has(name+what))failures.set(name+what,[tag,what,t]);};
        count++;
        if(!seen.has(name)) {seen.add(name);replay(id,m);}
        if(m.route==='duet') {
          duets++;
          const [a,b,c,d]=m.tracks;
          assert(a.id===pick&&Math.abs(a.id-b.id)===2&&Math.abs(c.id-d.id)===2);
          assert(a.finish===b.finish&&c.finish===d.finish&&c.begin>a.finish);
          for(const track of m.tracks) {
            const p=track.sample(track.finish),goal=model.pieces[track.id];
            assert(Math.hypot(p.point[0]-goal.x,p.point[1]-goal.y)<1e-6&&Math.cos(p.angle)>.999999&&p.fit>.999999);
          }
        }
        let prev=bodies(g,m.pose(0),m),omega;
        for(let j=1;j<=Math.ceil(m.length*120);j++) {
          const t=Math.min(j/120,m.length),p=m.pose(t),pts=bodies(g,p,m);
          const rates=pts.map((b,i)=>{
            const [x,y,a]=b,old=prev[i];
            const displacement=Math.hypot(x-old[0],y-old[1]);
            // Same rolling-ball limits as test-pool.mjs (radius 15).
            if(g===6)check(displacement<4.1&&Math.abs(a-old[2])<.28,'roll',t);
            else check(displacement<8&&Math.abs(a-old[2])<.21,'step',t);
            const w=(a-old[2])*120;
            if(g===6&&omega&&j/120<=m.length&&Math.abs(t-m.duration)>.02&&
              !m.events.some(e=>Math.abs(t-e.time)<.02))
              check(Math.abs(w-omega[i])*model.r<42,'roll velocity',t);
            if(omega&&j/120<=m.length&&g!==6&&Math.abs(t-m.hit)>.02)
              check(Math.abs(w-omega[i])<1.2,'angular',t);
            const r=[0,10+20*(Math.abs(Math.cos(a))+Math.abs(Math.sin(a))),30*(1-.31*p.depth),32,0,p.r,0,model.radius,0,3,4][g];
            check(Math.min(x,340-x,y,500-y)>=r-.001,'bounds',t);
            if(g===6)for(let k=0;k<i;k++)check(Math.hypot(x-pts[k][0],y-pts[k][1])>=30-.001,'collision',t);
            if(g===9)for(const d of [35,115,140]) {
              const angle=a+p['wobble'+i],s=p['scale'+i],sn=Math.sin(angle),cs=Math.cos(angle);
              const bx=x-sn*s*(d-p['depth'+i]),by=y+cs*s*(d-p['depth'+i]),span=s*(d===35?9:22);
              check(Math.min(bx,340-bx)>=3+span*Math.abs(cs)-.001&&Math.min(by,500-by)>=3+span*Math.abs(sn)-.001,'fins',t);
            }
            return w;
          });
          if(g===3&&p.depth>0)check(model.width(p.angle)<=model.slot.width,'slot',t);
          if(g===4)check(p.y+model.support(p.angle,p.scale)<=model.floor+.001,'floor',t);
          if(g===5) {
            const h=model.hoop;
            check(Math.hypot(Math.hypot(p.x-h.x,p.z)-h.r,p.y-h.y-p.z*h.ry/h.r)>=h.tube+p.r-.001&&p.z-p.r>=model.boardZ-.001,'rim',t);
          }
          if(g===8)check(p.y>=model.port.y-.001&&(!p.depth||model.fit(p.x,p.angle)==='fits')&&Math.abs(p.x-170)+model.extent(p.angle)<=168.001,'fit',t);
          prev=pts;omega=rates;
        }
      }
    }
  }
  console.log(id,count,[...failures.values()].filter(f=>f[0].startsWith(id)));
}
assert.equal(seen.size,38);
console.log({count,duets,replays:seen.size});
assert.equal(failures.size,0);
