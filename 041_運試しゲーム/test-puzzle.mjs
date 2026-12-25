import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=name=>readFileSync(new URL(name,import.meta.url),'utf8');
let tick;
const {Puzzle,Replay}=runInNewContext(source('games/07-puzzle/puzzle.js')+'\n'+source('replay.js')+
  '\n;({Puzzle,Replay})',{requestAnimationFrame:fn=>{tick=fn;}});
const {pieces,seams,boundaries}=Puzzle;
const eps=1e-6;
assert.equal(new Set(pieces.map(p=>p.color)).size,4);
assert.equal(new Set(pieces.map(p=>JSON.stringify(p.polygon))).size,4);

// Exact pairing of every internal segment and scanline coverage of the frame.
const edges=boundaries.flat();
for (const seam of seams) {
  for(const direction of [seam,seam.slice().reverse()]) {
    assert.equal(edges.filter(path=>JSON.stringify(path)===JSON.stringify(direction)).length,1);
  }
}
const shapes=pieces.map(p=>p.polygon.map(([x,y])=>[x+p.x,y+p.y]));
for(let y=170.125;y<330;y+=.25) {
  const spans=[];
  for(const shape of shapes) {
    const crossings=[];
    for(let i=0;i<shape.length;i++) {
      const [x1,y1]=shape[i],[x2,y2]=shape[(i+1)%shape.length];
      if((y1>y)!==(y2>y)) crossings.push(x1+(x2-x1)*(y-y1)/(y2-y1));
    }
    crossings.sort((a,b)=>a-b);
    assert.equal(crossings.length%2,0);
    for(let k=0;k<crossings.length;k+=2) spans.push(crossings.slice(k,k+2));
  }
  let cursor=90;
  for(const [a,b] of spans.sort((u,v)=>u[0]-v[0])) {
    assert(Math.abs(a-cursor)<eps,'gap or overlap');
    cursor=b;
  }
  assert.equal(cursor,250);
}

let seed=707;
function random() {
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return seed/4294967296;
}
const counts={single:0,bounce:0,chain:0,together:0};
const choices=[0,0,0,0];
let minTime=Infinity,maxTime=0,maxStep=0,maxSpinDelta=0;
const tau=Math.PI*2;
const angleOK=a=>Math.abs(a-Math.round(a/tau)*tau)<eps;
const selectedRoutes=new Set();
for(let selected=0;selected<4;selected++) {
  for(const speed of [0,.001,50,500,800,1800,1e8]) {
    for(let degree=0;degree<(speed?360:1);degree+=3) {
      const a=degree*Math.PI/180, vx=speed*Math.cos(a),vy=speed*Math.sin(a);
      const m=Puzzle.launch(vx,vy,selected,random);
      const {route,tracks,length,hit,pose,impact}=m;
      const tape=Replay.record(m);
      const label=[selected,speed,degree,route].join('/');
      counts[route]++;
      choices[selected]++;
      minTime=Math.min(minTime,length);maxTime=Math.max(maxTime,length);
      assert(length>=3 && length<=7,label);
      assert.equal(tracks[0].id,selected);
      const first=pose(.0001), [x,y]=pieces[selected].from;
      if(speed) assert((first['x'+selected]-x)*vx+(first['y'+selected]-y)*vy>0,label);
      const fits=tracks.map(t=>t.finish);
      assert.equal(impact,Math.max(...fits));
      assert(pose(impact+.275).flash>.99 && pose(length).flash===0,label);
      if(route==='together') {
        assert.equal(new Set(fits).size,1);
        assert.equal(new Set(tracks.map(t=>t.begin)).size,4);
        assert(tracks.every(t=>t.begin<1 && t.align>2));
      } else {
        assert(tracks[1].begin>=fits[0] && tracks[1].begin-fits[0]<.06,label);
        for(let j=1;j<4;j++) {
          assert(fits[j]>fits[j-1],label);
          if(j>=2) assert(Math.abs(fits[j]-fits[j-1]-(route==='chain'?.33:.79))<eps,label);
        }
      }
      if(route==='bounce') {
        const {axis}=tracks[0], key=(axis?'y':'x')+selected;
        const at=pose(hit), before=pose(hit-.001),after=pose(hit+.001);
        const dist=Math.min(at[key],(axis?500:340)-at[key]);
        assert(Math.abs(dist-Puzzle.radius-2)<eps,label+' wall');
        assert((at[key]-before[key])*(after[key]-at[key])<0,label+' rebound');
        assert(Math.abs(Math.cos(at['a'+selected]*2))<eps,label+' corner');
        assert(tape.frames.some(f=>f.t===hit));
      } else assert.equal(hit,0);
      for(const track of tracks) {
        const {id:i,begin,finish,align}=track;
        const p=pieces[i], start=pose(begin), end=pose(finish);
        assert(Math.abs(start['x'+i]-p.from[0])<eps && Math.abs(start['y'+i]-p.from[1])<eps);
        assert(Math.abs(end['a'+i]-start['a'+i])>5,label+' rotation');
        assert(angleOK(pose(align)['a'+i]),label);
        assert(pose(finish-.08)['fit'+i]>.49 && pose(finish-.08)['fit'+i]<.51,label);
        assert(Math.abs(end['x'+i]-p.x)<eps && Math.abs(end['y'+i]-p.y)<eps,label);
        assert(angleOK(end['a'+i]) && end['fit'+i]===1 && end['z'+i]===0,label+' fit');
        assert(pose(finish+.13)['light'+i]>.99,label);
      }
      let prev=Puzzle.start;
      const omega=[],velocity=[];
      let dt0=0,lastT=0;
      for(const f of tape.frames) {
        const dt=f.t-lastT;
        for(const track of tracks) {
          const i=track.id,p=pieces[i],x=f['x'+i],y=f['y'+i],angle=f['a'+i];
          const dx=x-prev['x'+i],dy=y-prev['y'+i],da=angle-prev['a'+i];
          const step=Math.hypot(dx,dy);
          maxStep=Math.max(maxStep,step);
          assert(step<4 && Math.abs(da)<.2,label+' jump');
          if (f.t<=track.begin) assert(step<eps && Math.abs(da)<eps,label+' premature');
          if (f.t>=track.finish) {
            assert(Math.hypot(x-p.x,y-p.y)<eps && angleOK(angle) && f['fit'+i]===1,label);
          }
          if(dt>1e-7) {
            const w=da/dt;
            if(dt0>1e-7) {
              const change=Math.abs(w-omega[i]);
              maxSpinDelta=Math.max(maxSpinDelta,change);
              assert(change<1,label+' angular discontinuity '+change);
              if(!hit || Math.abs(lastT-hit)>eps) {
                const dv=Math.hypot(dx/dt-velocity[i][0],dy/dt-velocity[i][1]);
                assert(dv<35,label+' velocity '+dv);
              }
            }
            omega[i]=w;velocity[i]=[dx/dt,dy/dt];
          }
          if(f.t<track.align) {
            const cos=Math.cos(angle),sin=Math.sin(angle);
            for(const [u,v] of p.polygon) {
              const X=x+u*cos-v*sin,Y=y+u*sin+v*cos;
              assert(Math.min(X,Y,340-X,500-Y)>=2-eps,label+' wall crossing');
              // Each spinning piece has its own quadrant. Only aligned
              // pieces are allowed to approach a common seam.
              assert((X-170)*p.sx>=-eps && (Y-250)*p.sy>=-eps,label+' spinning overlap');
            }
          } else if(!f['fit'+i]) {
            assert(angleOK(angle) && f['z'+i]>=12,label+' not lifted');
          }
        }
        prev=f;dt0=dt;lastT=f.t;
      }
      const key=selected+route;
      if(degree%45 && selectedRoutes.has(key)) continue;
      selectedRoutes.add(key);
      const saved=JSON.stringify(tape);
      m.pose=()=>assert.fail('trajectory recalculation');
      function playback(rate) {
        const frames=[],sounds=[];
        let done=false,ms=0;
        Replay.play(tape,rate,(p,t)=>frames.push([p,t]),name=>sounds.push([name,ms]),()=>done=true);
        for(;ms<=7000&&!done;ms+=10) tick(ms/rate);
        assert(done);
        const expected=route==='together' ? [['complete',impact]] :
          fits.map((t,i)=>[i===3?'complete':'snap',t]);
        if(hit) expected.unshift(['bounce',hit]);
        assert.equal(sounds.length,expected.length);
        expected.forEach(([name,t],i)=>{
          assert.equal(sounds[i][0],name);
          assert(Math.abs(sounds[i][1]-1000*t)<=10.001);
        });
        return {frames,sounds};
      }
      assert.deepEqual(playback(1),playback(.5));
      assert.equal(JSON.stringify(tape),saved);
    }
  }
}
assert.equal(selectedRoutes.size,16);
const total=choices.reduce((a,b)=>a+b,0);
console.log({counts,choices,total,togetherPercent:100*counts.together/total,minTime,maxTime,maxStep,maxSpinDelta});
