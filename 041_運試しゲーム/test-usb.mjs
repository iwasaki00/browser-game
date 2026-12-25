import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=name=>readFileSync(new URL(name,import.meta.url),'utf8');
let tick;
const {USB,Replay}=runInNewContext(source('games/08-usb/usb.js')+'\n'+source('replay.js')+
  '\n;({USB,Replay})',{requestAnimationFrame:fn=>{tick=fn;}});
const {plug,port}=USB;
let seed=808;
function random() {
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return seed/4294967296;
}
const counts={straight:0,flip:0,retry:0,wall:0};
const eps=1e-6;
const axial=p=>p.y-p.depth;
let minTime=Infinity,maxTime=0,maxStep=0,maxSpinDelta=0;
assert(plug.width<port.width && plug.thickness<port.thickness);
assert.equal(USB.fit(port.x,0),'fits');
assert.equal(USB.fit(port.x,Math.PI),'inverted');
assert.equal(USB.fit(port.x,Math.PI/2),'tilted');
assert.equal(USB.fit(port.x+5,0),'offset');

for(const speed of [0,.001,50,500,800,1000,1250,1800,1e8]) {
  for(let degree=0;degree<(speed?360:1);degree++) {
    const a=degree*Math.PI/180,vx=speed*Math.cos(a),vy=speed*Math.sin(a);
    const m=USB.launch(vx,vy,random);
    const {pose,route,hit,contacts,entry,impact,length}=m;
    const tape=Replay.record(m);
    const label=[route,speed,degree].join('/');
    counts[route]++;
    minTime=Math.min(minTime,length);maxTime=Math.max(maxTime,length);
    assert(length>=3&&length<=6,label+' duration');
    const initial=pose(.0001);
    if(speed) assert((initial.x-USB.start.x)*vx+(initial.y-USB.start.y)*vy>0,label+' flick');
    const near=pose(entry), end=pose(length);
    assert(Math.abs(near.x-port.x)<eps && Math.abs(near.y-port.y)<eps,label);
    assert(Math.abs(end.depth-plug.length)<eps && end.light===1,label);
    assert(Math.abs(axial(end)+plug.length-port.y)<eps,label+' not flush');
    assert.equal(contacts.length,route==='retry'?3:1);
    const expected=route==='retry'?['inverted','offset','fits']:['fits'];
    contacts.forEach((t,i)=>{
      const p=pose(t);
      assert(Math.abs(p.y-port.y)<eps && p.depth===0,label+' contact');
      assert.equal(USB.fit(p.x,p.angle),expected[i],label);
      assert(tape.frames.some(f=>f.t===t));
      assert(axial(pose(t-.001))>port.y,label+' approach');
      if(t<entry) {
        assert(pose(t+.001).y>port.y && pose(t+.14).y>port.y+10,label+' no rebound');
        assert(pose(t+.09).tap>.99,label);
      } else {
        assert(pose(t+.001).depth>0 && pose(t+.001).tap===0,label);
        const jump=pose(t-.0001).y-port.y-pose(t+.0001).depth;
        assert(Math.abs(jump)<.00001,label+' abrupt entry');
      }
    });
    if(route==='flip') {
      const from=pose(hit),to=pose(entry);
      assert(from.y>port.y+50 && USB.fit(from.x,from.angle)==='inverted',label);
      assert(Math.abs(Math.abs(to.angle-from.angle)-Math.PI)<eps,label+' half turn');
      let last=Math.abs(from.angle);
      for(let i=1;i<=100;i++) {
        const next=Math.abs(pose(hit+(entry-hit)*.88*i/100).angle);
        assert(next>last,label+' paused flip');
        last=next;
      }
    }
    if(route==='wall') {
      const at=pose(hit), before=pose(hit-.001), after=pose(hit+.001);
      assert(Math.abs(Math.min(at.x,340-at.x)-USB.extent(at.angle)-2)<eps,label+' wall gap');
      assert((at.x-before.x)*(after.x-at.x)<0 && after.y<at.y && at.y<before.y,label+' reflection');
    }
    let prev=USB.start,omega,velocity,depthSpeed,lastDt=0;
    for(const p of tape.frames) {
      const dt=p.t-(prev.t||0);
      const halfWidth=USB.extent(p.angle);
      const side=Math.min(p.x,340-p.x)-halfWidth;
      assert(side>=2-eps,label+' side '+side+' at '+p.t);
      assert(axial(p)+plug.tail+7<=498,label+' lower edge '+axial(p));
      if (p.t<=entry) {
        assert(p.depth===0 && p.y>=port.y-eps,label+' early insertion');
      } else {
        assert.equal(USB.fit(p.x,p.angle),'fits',label);
        assert(Math.abs(p.x-port.x)<eps && Math.abs(p.y-port.y)<eps,label+' alignment');
        assert(p.depth>=prev.depth-eps && p.depth<=plug.length+eps,label+' depth');
      }
      const move=Math.hypot(p.x-prev.x,axial(p)-axial(prev));
      maxStep=Math.max(maxStep,move);
      assert(move<3 && Math.abs(p.angle-prev.angle)<.11,label+' jump');
      if(dt>1e-7) {
        const w=(p.angle-prev.angle)/dt;
        const v=[(p.x-prev.x)/dt,(axial(p)-axial(prev))/dt];
        const dz=(p.depth-prev.depth)/dt;
        if(lastDt>1e-7) {
          const delta=Math.abs(w-omega);
          maxSpinDelta=Math.max(maxSpinDelta,delta);
          assert(delta<.5,label+' spin '+delta);
          if(!m.cues.some(e=>e.time===prev.t && ['knock','wall'].includes(e.name))) {
            assert(Math.hypot(v[0]-velocity[0],v[1]-velocity[1])<15,label+' velocity '+prev.t);
          }
          if(prev.t>entry) assert(Math.abs(dz-depthSpeed)<7,label+' depth speed');
        }
        omega=w;velocity=v;depthSpeed=dz;
      }
      prev=p;lastDt=dt;
    }
    if(degree%45 && counts[route]>1) continue;
    const saved=JSON.stringify(tape);
    m.pose=()=>assert.fail('USB replay recalculation');
    function playback(rate) {
      const frames=[],sounds=[];
      let ms=0,done=false;
      Replay.play(tape,rate,(p,t)=>frames.push([p,t]),name=>sounds.push([name,ms]),()=>done=true);
      for(;ms<=6000&&!done;ms+=10) tick(ms/rate);
      assert(done);
      const events=[['air',0]];
      if(route==='wall') events.push(['wall',hit]);
      if(route==='retry') events.push(['knock',contacts[0]],['knock',contacts[1]]);
      events.push(['slide',entry],['click',impact]);
      assert.equal(events.length,sounds.length);
      events.forEach(([name,t],i)=>{
        assert.equal(name,sounds[i][0]);
        assert(Math.abs(t*1000-sounds[i][1])<=10.001,label+' audio');
      });
      return {frames,sounds};
    }
    assert.deepEqual(playback(1),playback(.5));
    assert.equal(JSON.stringify(tape),saved);
  }
}
assert(Object.values(counts).every(n=>n>0));
const total=Object.values(counts).reduce((a,b)=>a+b,0);
console.log({counts,total,wallPercent:100*counts.wall/total,minTime,maxTime,maxStep,maxSpinDelta});
