import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=name=>readFileSync(new URL(name,import.meta.url),'utf8');
let tick;
const {Darts,Replay}=runInNewContext(source('games/09-darts/darts.js')+'\n'+source('replay.js')+
  '\n;({Darts,Replay})',{requestAnimationFrame:fn=>{tick=fn;}});
const {board,point,length:shaft,wall}=Darts;
const counts={direct:0,spin:0,wall:0,triple:0};
const eps=1e-6;
let seed=909,shortest=Infinity,longest=0,longTriple=0,maxMove=0,maxOmegaChange=0;
function random() {
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return seed/4294967296;
}
function center(p) {
  return [p.x-point*p.scale*Math.sin(p.angle),p.y+point*p.scale*Math.cos(p.angle)];
}
function body(p) {
  const a=p.angle+p.wobble, s=Math.sin(a),c=Math.cos(a);
  return [[0,1],[28,5],[35,9],[45,9],[55,9],[65,9],[77,5],[87,4],[96,6],
    [106,15],[115,22],[127,21],[140,19]].map(([along,r])=>{
    const d=Math.max(0,along-p.depth)*p.scale;
    return [p.x-s*d,p.y+c*d,r*p.scale];
  });
}
const separation=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const paths=new Set();
for(const speed of [0,.001,50,500,800,1000,1250,1800,1e8]) {
  for(let degree=0;degree<(speed?360:1);degree++) {
    const a=degree*Math.PI/180,vx=speed*Math.cos(a),vy=speed*Math.sin(a);
    const m=Darts.launch(vx,vy,random);
    const {tracks,hit,route,impact,length}=m;
    const label=[route,speed,degree].join('/');
    counts[route]++;
    const tape=Replay.record(m);
    const triple=route==='triple';
    assert.equal(tracks.length,triple?3:1);
    assert.equal(impact,tracks.at(-1).strike);
    if(!triple) {
      shortest=Math.min(shortest,length);longest=Math.max(longest,length);
      assert(length>=3 && length<=6,label);
    } else {
      longTriple=Math.max(longTriple,length);
      assert(m.pose(impact+.31).glow>.99 && m.pose(impact).glow===0,label);
    }
    const [x0,y0]=center(tracks[0].sample(0)),[x1,y1]=center(tracks[0].sample(.0001));
    if(speed) assert((x1-x0)*vx+(y1-y0)*vy>0,label+' direction');
    if(route==='wall') {
      const sample=tracks[0].sample;
      const before=sample(hit-.001),p=sample(hit),after=sample(hit+.001);
      assert(Math.abs(Math.min(p.x,340-p.x)-wall)<eps,label+' contact');
      assert(Math.abs(Math.cos(p.angle))<eps && Math.sign(p.angle)===Math.sign(vx),label);
      assert((p.x-before.x)*(after.x-p.x)<0 && before.y>p.y && p.y>after.y,label);
      assert(p.gap>0 && tape.frames.some(f=>f.t===hit),label);
      assert(Math.sign(p.angle)!==Math.sign(sample(impact).angle),label);
    } else assert.equal(hit,0);
    for(const [i,track] of tracks.entries()) {
      const {sample,begin,strike,aligned,targetX,targetY}=track;
      const at=sample(strike);
      assert(Math.hypot(at.x-board.x,at.y-board.y)<(triple?board.bull-1:eps),label);
      assert(at.gap===0 && at.depth===0 && sample(strike-.0001).gap>0,label);
      assert(sample(strike+.05).depth>0 && sample(strike+.11).depth===8,label);
      assert(tape.frames.some(f=>f.t===strike),label);
      // The last approach is parallel to the tip, with zero planar spin.
      const approach=sample(strike-.1);
      const dx=at.x-approach.x,dy=at.y-approach.y;
      assert(Math.abs(dx*Math.cos(at.angle)+dy*Math.sin(at.angle))<eps,label+' incidence');
      assert(dx*Math.sin(at.angle)-dy*Math.cos(at.angle)>0,label);
      assert(Math.abs(at.angle-sample(aligned).angle)<eps,label);
      if(route==='spin') {
        assert(Math.abs(at.angle)>4*Math.PI,label);
        const rate=t=>Math.abs((sample(t).angle-sample(t-.001).angle)*1000);
        assert(rate(aligned-.5)>rate(aligned-.1) && rate(aligned)<.02,label);
      }
      // Opposite peaks, decaying amplitudes, and no residual jitter.
      const waves=[1,3,5,7].map(k=>sample(strike+k*Math.PI/112).wobble);
      assert(Math.abs(waves[0])>.08 && sample(length).wobble===0,label);
      for(let j=1;j<waves.length;j++) {
        assert(waves[j]*waves[j-1]<0 && Math.abs(waves[j])<Math.abs(waves[j-1]),label);
      }
      if(i) {
        assert(begin>tracks[i-1].begin && strike>tracks[i-1].strike,label);
        assert(separation(center(sample(begin+.8)),center(tracks[i-1].sample(tracks[i-1].begin+.8)))>20,label);
      }
      let prev=sample(begin),omega;
      for(let j=1;j/120<=length-begin;j++) {
        const t=begin+j/120,p=sample(t);
        const move=Math.hypot(p.x-prev.x,p.y-prev.y);
        maxMove=Math.max(maxMove,move);
        assert(move<8 && Math.abs(p.roll-prev.roll)<.11,label+' jump '+move);
        const w=(p.angle-prev.angle)*120;
        const change=Math.abs(w-(omega??w));
        maxOmegaChange=Math.max(maxOmegaChange,change);
        assert(change<.27,label+' angular discontinuity '+change);
        if(t>=strike) {
          assert(Math.hypot(p.x-targetX,p.y-targetY)<eps && p.depth>=prev.depth,label+' fixed tip');
          assert(p.gap===0 && p.depth<=8 && p.depth<28,label+' buried barrel');
        } else {
          assert(p.gap>0 && p.depth===0 && p.wobble===0,label+' premature');
        }
        // The fletching is at least 93 units behind the tip, the barrel 28.
        const sn=Math.sin(p.angle+p.wobble),cs=Math.cos(p.angle+p.wobble);
        for(const d of [0,35,115,shaft]) {
          const span=d===0?0:d===35?9:22;
          const x=p.x-sn*Math.max(0,d-p.depth)*p.scale;
          const y=p.y+cs*Math.max(0,d-p.depth)*p.scale;
          assert(Math.min(x,340-x)>=wall-eps+Math.abs(cs)*span*p.scale,label+' side');
          assert(Math.min(y,500-y)>=wall-eps+Math.abs(sn)*span*p.scale,label+' bounds');
        }
        prev=p;omega=w;
      }
    }
    if(triple) {
      // Conservative projected envelopes at tip, barrel, shaft and fins.
      for(const f of tape.frames) {
        const bodies=[];
        for(const [i,d] of tracks.entries()) {
          if(d.begin>=f.t) continue;
          const pts=body(d.sample(f.t));
          for(const older of bodies) {
            for(const p of pts) for(const q of older) {
              assert(separation(p,q)>p[2]+q[2],label+' overlap '+f.t);
            }
          }
          bodies.push(pts);
        }
      }
    }
    if(degree%45 && paths.has(route)) continue;
    paths.add(route);
    const saved=JSON.stringify(tape);
    m.pose=()=>assert.fail('dart replay recalculation');
    function render(rate) {
      const frames=[],sounds=[];
      let ms=0,done=false;
      Replay.play(tape,rate,(p,t)=>frames.push([p,t]),name=>sounds.push([name,ms]),()=>done=true);
      for(;ms<=9000&&!done;ms+=10) tick(ms/rate);
      assert(done);
      const events=[];
      tracks.forEach(({begin,strike},i)=>{
        events.push(['throw',begin],[triple?'bull'+i:'thud',strike],['quiver',strike+.066]);
      });
      if(hit) events.push(['rail',hit]);
      events.sort((a,b)=>a[1]-b[1]);
      assert.equal(sounds.length,events.length);
      events.forEach(([name,t],i)=>{
        assert.equal(sounds[i][0],name);
        assert(Math.abs(sounds[i][1]-t*1000)<=10.001,label+' sound timing');
      });
      return {frames,sounds};
    }
    assert.deepEqual(render(1),render(.5));
    assert.equal(JSON.stringify(tape),saved);
  }
}
assert.equal(paths.size,4);
const total=Object.values(counts).reduce((a,b)=>a+b,0);
console.log({counts,total,triplePercent:100*counts.triple/total,shortest,longest,longTriple,maxMove,maxOmegaChange});
