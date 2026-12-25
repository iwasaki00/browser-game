import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=f=>readFileSync(new URL(f,import.meta.url),'utf8');
let tick;
const {Cable,Replay}=new Function('requestAnimationFrame',
  src('games/10-cable/cable.js')+'\n'+src('replay.js')+'\nreturn {Cable,Replay}')(fn=>tick=fn);
const {count:N,total,n}=Cable;
const counts={slide:0,chain:0,tight:0,ring:0};
const X=Array.from({length:N+1},(_,i)=>'x'+i),Y=X.map((_,i)=>'y'+i);
let seed=1000,steps=0,maxSpeed=0,minLength=Infinity,maxLength=0,replays=0;
const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
const distance=(p,i,j)=>Math.hypot(p[X[i]]-p[X[j]],p[Y[i]]-p[Y[j]]);
// Opposite sides of each projected loop reverse their order along the axis.
// The second strand is drawn over the first, in increasing cable index.
function crossing(p,m) {
  const mid=1+n*m+n/2;
  const projection=j=>(p[Y[mid+j]]-p[Y[mid-j]])*Math.cos(p.tilt)-
    (p[X[mid+j]]-p[X[mid-j]])*Math.sin(p.tilt);
  if(projection(1)>=0)return false;
  for(let j=2;j<=n/2;j++) if(projection(j)>=0) {
    const a=mid-j,b=mid+j;
    assert(Math.abs((p[X[b]]-p[X[a]])*Math.cos(p.tilt)+
      (p[Y[b]]-p[Y[a]])*Math.sin(p.tilt))<1e-6);
    return true;
  }
  assert.fail('missing crossing');
}
function replay(m) {
  const tape=Replay.record(m),saved=JSON.stringify(tape);
  m.pose=()=>assert.fail('recalculation');
  function play(rate) {
    let done=false,ms=0;
    const frames=[],events=[];
    Replay.play(tape,rate,p=>frames.push(p),s=>events.push([s,ms]),()=>done=true);
    for(;ms<7500&&!done;ms+=10) tick(ms/rate);
    assert(done);
    const cues=[...m.cues,{name:'tidy',time:m.impact}];
    assert.equal(cues.length,events.length);
    cues.forEach(({name,time},i)=>{
      assert.equal(name,events[i][0]);
      assert(Math.abs(time*1000-events[i][1])<=10.001);
    });
    return {frames,events};
  }
  assert.deepEqual(play(1),play(.5));
  assert.equal(saved,JSON.stringify(tape));
  replays++;
}
for(const speed of [0,.001,50,350,600,900,1400,2000,1e8]) {
  for(let degree=0;degree<(speed?360:1);degree++) {
    const a=degree*Math.PI/180,dx=Math.cos(a),dy=Math.sin(a);
    const drag=degree%3===1?{x:44*dx,y:44*dy}:{};
    const m=Cable.launch(speed*dx,speed*dy,drag,random);
    const {route,pose,release,impact,length}=m;
    const label=[route,speed,degree].join('/');
    counts[route]++;
    assert(length>=3 && length<=7,label);
    const first=pose(0),last=pose(length),at=pose(impact);
    const start=Cable.rest(drag.x,drag.y);
    for(let i=0;i<=N;i++) assert(distanceBetween(first,start,i)<1e-7);
    if(speed) {
      const p=pose(.001);
      assert((p[X[N]]-first[X[N]])*dx+(p[Y[N]]-first[Y[N]])*dy>0,label);
    }
    if(route==='tight') {
      const peak=pose(.67);
      assert(distance(peak,0,N)<distance(first,0,N)-25,label);
      assert(distance(pose(1.26),0,N)>distance(peak,0,N)+25,label);
    }
    if(route==='slide') assert(Math.max(...release)-Math.min(...release)<.42);
    else assert(release[2]+.32<release[1] && release[1]+.32<release[0]);
    const slips=m.cues.filter(c=>c.name==='slip').map(c=>c.time);
    assert.deepEqual(slips,route==='slide'?[release[1]]:[...release].reverse());
    for(let j=0;j<3;j++) {
      assert(crossing(pose(release[j]-.01),j),label);
      assert(!crossing(pose(release[j]+.01),j),label);
      assert.equal(last['k'+j],0);
    }
    if(route==='ring') {
      assert(at.arc===Cable.turn && pose(impact+.33).glow>.99);
      const r=total/Cable.turn,cx=170+r*(1+Math.cos(Cable.turn/2))/2;
      for(let i=0;i<=N;i++)assert(Math.abs(Math.hypot(at[X[i]]-cx,at[Y[i]]-250)-r)<1e-6);
    } else {
      assert(Math.abs(distance(last,0,N)-total)<1e-6);
      for(let j=0;j<=N;j++)assert.equal(last[X[j]],170);
    }
    let prev=first;
    for(let frame=1;frame<=Math.ceil(length*30);frame++) {
      const p=pose(frame/30);
      let len=0;
      for(let i=0;i<=N;i++) {
        const step=distanceBetween(prev,p,i);
        assert(step<14,label+' jump '+step);
        maxSpeed=Math.max(maxSpeed,step*30);
        assert(p[X[i]]>4 && p[X[i]]<336 && p[Y[i]]>4 && p[Y[i]]<496,label);
        if(i) {
          const d=distance(p,i,i-1);
          assert(d<25 && d>0,label);
          len+=d;
        }
      }
      const px=p[X[N]]-39*Math.sin(p.tilt-p.arc/2),py=p[Y[N]]+39*Math.cos(p.tilt-p.arc/2);
      assert(px>5 && px<335 && py>5 && py<495,label+' plug '+px+' '+py);
      minLength=Math.min(len,minLength);maxLength=Math.max(len,maxLength);
      assert(Math.abs(len/total-1)<.08,label+' length '+len);
      prev=p;steps++;
    }
    if(degree%45===0 || counts[route]===1) replay(m);
  }
}
function distanceBetween(a,b,i) {return Math.hypot(a[X[i]]-b[X[i]],a[Y[i]]-b[Y[i]]);}
const cases=Object.values(counts).reduce((a,b)=>a+b);
assert(Object.values(counts).every(Boolean));
console.log({counts,cases,rate:counts.ring/cases,steps,minLength,maxLength,maxSpeed,replays});
