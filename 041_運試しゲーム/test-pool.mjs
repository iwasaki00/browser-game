import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source = name => readFileSync(new URL(name,import.meta.url),'utf8');
let tick;
const {Pool,Replay}=runInNewContext(source('games/06-pool/pool.js')+'\n'+source('replay.js')+
  '\n;({Pool,Replay})',{requestAnimationFrame:fn=>{tick=fn;}});
const {rack,r,pockets}=Pool;
let seed=606;
function random() {
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return seed/4294967296;
}
const stats=Object.fromEntries(['direct','bank','combo','long'].map(k=>[k,{count:0,banks:{},chains:{}}]));
const pos=(p,i)=>[p['x'+i],p['y'+i]];
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const start=Pool.start;
let shortest=Infinity,longest=0,maxStep=0,maxDelta=0;
const eps=1e-6;
for(const speed of [0,.001,50,500,800,1000,1250,1800,1e8]) {
  for(let deg=0;deg<(speed?360:1);deg++) {
    const a=deg*Math.PI/180,vx=speed*Math.cos(a),vy=speed*Math.sin(a);
    const m=Pool.launch(vx,vy,random);
    const {pose,route,events,last,pocket,length,duration}=m;
    const label=[route,speed,deg].join('/');
    const tape=Replay.record(m);
    const s=stats[route];
    s.count++;
    shortest=Math.min(shortest,length);
    longest=Math.max(longest,length);
    assert(length>=3 && length<=7,label+' duration');
    const first=pose(.00001);
    if(speed) assert((first.x0-start.x0)*vx+(first.y0-start.y0)*vy>0,label+' initial');
    const activated=[0,Infinity,Infinity,Infinity];
    let chain=0, banks=0, previous=0;
    const expectedSounds=['cue'];
    for(const e of events) {
      assert(e.time>previous && e.time<duration,label+' event order');
      previous=e.time;
      const b=e.ball,t=e.time;
      const prev=pos(pose(t-.001),b), at=pos(pose(t),b), next=pos(pose(t+.001),b);
      assert(dist(at,e.point)<eps && tape.frames.some(f=>f.t===t),label+' missed contact');
      if(e.type==='rail') {
        assert(chain===0 && b===0,label);
        const axis=at[1]===463?1:0;
        if(axis) assert(at[0]>=55 && at[0]<=285,label+' corner');
        else assert((at[0]===37||at[0]===303) && ((at[1]>=65 && at[1]<=229) ||
          (at[1]>=271 && at[1]<=435)),label+' not cushion '+at);
        const vx=at[0]-prev[0],vy=at[1]-prev[1];
        const ux=next[0]-at[0],uy=next[1]-at[1];
        assert((at[axis]-prev[axis])*(next[axis]-at[axis])<0,label+' no reflection');
        assert(Math.abs(vx*uy+vy*ux)<.005,label+' reflection angle');
        banks++;
        expectedSounds.push('rail');
      } else {
        assert.equal(b,chain,label);
        const other=e.other;
        assert.equal(activated[other],Infinity);
        activated[other]=t;
        const centre=pos(pose(t),other);
        assert(dist(at,centre)-2*r<eps && dist(prev,centre)>2*r,label+' ball contact');
        const out=pos(pose(t+.001),other);
        assert(dist(out,centre)>.01,label+' no transfer');
        assert(Math.abs(dist(out,at)-2*r-dist(out,centre))<eps,label+' wrong normal');
        expectedSounds.push(chain===0?'clack':'click');
        chain=other;
      }
    }
    assert.equal(chain,last,label);
    const path=events.filter(e=>e.type==='ball').map(e=>e.other).join('-');
    assert(path==='1'||path==='2-3',label);
    assert(route==='bank'?banks===2||banks===3:route==='long'?banks===5:banks===0,label);
    if(route==='combo') assert.equal(path,'2-3');
    if(route==='direct') assert.equal(path,'1');
    s.banks[banks]=(s.banks[banks]||0)+1;
    s.chains[path]=(s.chains[path]||0)+1;
    let prev=start,vel=null,prevT=0,prevDt=0;
    for(const p of tape.frames) {
      const dt=p.t-prevT, velocity=[];
      for(let b=0;b<4;b++) {
        const x=p['x'+b],y=p['y'+b],spin=p['a'+b],sink=p['sink'+b];
        const here=[x,y];
        if(p.t<=activated[b]) assert(dist(here,rack[b])<eps && Math.abs(spin)<eps,label+' premature');
        if(b!==last||p.t<duration) assert.equal(sink,0);
        const entering=b===last && dist(here,pocket)<42;
        if(!entering) assert(Math.min(x-22,318-x,y-22,478-y)>=r-eps,label+' cushion '+here);
        else assert(y>=22-eps && x>=22-eps && x<=318+eps,label);
        // Distance to the ends of the two rails bordering each corner.
        if(y<90) {
          for(const jaw of [[22,65],[55,22],[285,22],[318,65]]) assert(dist(here,jaw)>=r-eps,label+' jaw');
        }
        for(const hole of pockets) if(b!==last||hole!==pocket) assert(dist(here,hole)>20,label+' scratch');
        for(let j=0;j<b;j++) assert(dist(here,pos(p,j))>=2*r-eps,label+' overlap');
        const step=dist(here,pos(prev,b));
        maxStep=Math.max(maxStep,step);
        assert(step<4.1 && Math.abs(spin-prev['a'+b])<.28,label+' jump');
        if(dt>1e-7) {
          const v=[(x-prev['x'+b])/dt,(y-prev['y'+b])/dt];
          velocity.push(v);
          if(vel && prevDt>1e-7 && Math.abs(prevT-duration)>eps &&
            !events.some(e=>Math.abs(e.time-prevT)<eps)) {
            const delta=dist(v,vel[b]);
            maxDelta=Math.max(maxDelta,delta);
            assert(delta<42,label+' velocity '+delta+' at '+prevT);
          }
        }
      }
      prev=p;prevT=p.t;prevDt=dt;vel=velocity;
    }
    assert(dist(pos(pose(duration),last),pocket)<eps,label+' pocket');
    assert.equal(pose(length)['sink'+last],1);
    assert(dist(pos(pose(duration-.1),last),pocket)<=dist(pos(pose(duration-.2),last),pocket)/2+eps,label+' surge');
    // Verify every component on the replay timeline. For representative
    // full shots, also drive both playback rates with the same virtual clock.
    for (const frame of tape.frames) {
      const sample=Replay.sample(tape,frame.t);
      for (const key of tape.channels) assert(Math.abs(sample[key]-frame[key])<eps,label);
    }
    if(deg%45 && s.count>1) continue;
    const saved=JSON.stringify(tape);
    m.pose=()=>assert.fail('recomputed pool');
    expectedSounds.push('pocket');
    function render(rate) {
      const frames=[],sounds=[];
      let done=false,ms=0;
      Replay.play(tape,rate,(p,t)=>frames.push([p,t]),name=>sounds.push([ms,name]),()=>done=true);
      for(;ms<=7000 && !done;ms+=10) tick(ms/rate);
      assert(done);
      assert.deepEqual(sounds.map(e=>e[1]),expectedSounds);
      const times=[0,...events.map(e=>e.time),m.impact];
      sounds.forEach(([ms],i)=>assert(Math.abs(ms-times[i]*1000)<=10.001,label+' sound'));
      return {frames,sounds};
    }
    assert.deepEqual(render(1),render(.5));
    assert.equal(JSON.stringify(tape),saved);
  }
}
assert(Object.values(stats).every(s=>s.count>0));
const total=Object.values(stats).reduce((n,s)=>n+s.count,0);
console.log(JSON.stringify({stats,total,longPercent:100*stats.long.count/total,shortest,longest,maxStep,maxDelta}));

// Measure only the route draw here, separately from the full trajectory suite.
seed=606;
const draws=100000;
let longShots=0;
for (let i=0;i<draws;i++) {
  if (Pool.launch(0,-500,random).route==='long') longShots++;
}
assert(Math.abs(longShots/draws-Pool.chance)<.005);
console.log({draws,longShots,longPercent:100*longShots/draws});
