'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {S,L,Replay}=new Function(['games/11-long-shot/shot-physics','games/11-long-shot/long-shot','replay'].map(n=>
  fs.readFileSync(__dirname+'/'+n+'.js','utf8')).join('\n')+'\nreturn {S:ShotPhysics,L:LongShot,Replay}')();
const {dt,g,k,R,I,m}=S;
const near=(a,b,tol=1e-6)=>assert(Math.abs(a-b)<tol,a+' != '+b);
function verify(s){
  const {shot,delta,best,raw}=s;
  assert(Math.abs(delta.vx/raw.vx)<=.10001&&Math.abs(delta.vy/raw.vy)<=.05001&&delta.w===0);
  const {frames,hits,goal,route,initial}=shot;
  assert(shot.success);
  assert.deepEqual(initial,best.initial);
  assert.equal(shot.bounces,{A:0,B:2,C:1}[route]);
  if(route==='B')assert.deepEqual(hits.filter(h=>h.e>0).map(h=>h.kind),['deck1','deck2']);
  if(route==='C')assert(shot.edgeSpeed>0&&shot.edgeSpeed<22);
  const end=frames.at(-1);
  near(end.y,424);assert(Math.abs(end.x-goal)<=18.00001);near(end.kinetic,0,.001);
  let index=0,prev=frames[0],tick=0;
  for(const f of frames){
    // Distance to actual solid half-planes, including the mouth corners.
    for(const sign of [-1,1]){
      const d=Math.hypot(Math.max(0,30-sign*(f.x-goal)),Math.max(0,400-f.y));
      assert(d>=R-1e-5,'penetration '+d);
    }
    assert(f.y<=424.00001);
    if(route==='B')for(const {a,b,y} of S.decks)
      assert(Math.hypot(Math.max(0,a-f.x,f.x-b),Math.max(0,y-f.y))>=R-1e-5,'deck penetration');
    if(f.t===0)continue;
    const sample=Replay.sample({frames,channels:['x','y','angle']},f.t*2*.5);
    near(sample.x,f.x);near(sample.y,f.y);near(sample.angle,f.angle);
    if(Math.abs(f.t/dt-Math.round(f.t/dt))>1e-8)continue;
    near(++tick*dt,f.t);
    near(f.ax,-k*prev.vx);near(f.ay,g-k*prev.vy);
    assert(f.ax*prev.vx+(f.ay-g)*prev.vy<=1e-6);
    let vx=prev.vx+dt*f.ax,vy=prev.vy+dt*f.ay,w=prev.w*(1-dt*k);
    let x=prev.x,y=prev.y,angle=prev.angle,t=prev.t,friction=prev.friction;
    function advance(to){
      x+=vx*(to-t);y+=vy*(to-t);angle+=w*(to-t);t=to;
    }
    while(index<hits.length&&hits[index].step===tick){
      const h=hits[index++];
      if(h.t<=prev.t+1e-10&&Math.abs(h.uy-vy)>.00001)throw Error('event order');
      advance(h.t);
      near(x,h.x+R*h.nx);near(y,h.y+R*h.ny);
      near(vx,h.ux);near(vy,h.uy);near(w,h.spin);
      near(Math.hypot(h.nx,h.ny),1);
      const vn=vx*h.nx+vy*h.ny;
      near(h.j,-(1+h.e)*m*vn);
      const jt=h.jt+h.traction;
      vx+=(h.j*h.nx-jt*h.ny)/m;vy+=(h.j*h.ny+jt*h.nx)/m;
      w+=(h.torque-jt*R)/I;
      near(vx*h.nx+vy*h.ny,-vn*h.e);
      if(h.torque)near(vx-R*w,0);
      assert(h.friction>=-1e-5);
      near(h.before-h.after,h.friction+.5*m*vn*vn*(1-h.e*h.e));
      friction+=h.friction;
    }
    advance(f.t);
    near(x,f.x);near(y,f.y);near(angle,f.angle);near(friction,f.friction);
    near(vx,f.vx);near(vy,f.vy);near(w,f.w);
    prev=f;
  }
  assert.equal(index,hits.length);
}
// Travel 75 units in one step, exceeding the disc diameter and deck thickness.
for(const [x,y,vx,vy,kind] of [[600,322,0,9000,'deck1'],[1200,322,0,9000,'deck2'],
  [200,322,0,9000,'floor'],[1690,410,9000,0,'wall'],[1700,400,0,9000,'base']]){
  const h=S.simulate('B',{x,y,vx,vy,w:0},1700,true).hits[0];
  assert.equal(h.kind,kind);
  assert(h.t>0&&h.t<dt&&h.j>0);
}
const N=Number(process.argv[2]||1024);
for(const route of 'ABC'){
  let seed=1600,ok=0,n=0,wins=0,probes=0,search=0,physics=0,ds=0,da=0,ms=0,ma=0,old=0;
  const stages=[0,0,0,0,0],times=[],costs=[];
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<N;i++){
    const a=i<32?i*Math.PI/4:random()*Math.PI*2;
    const d=i===0?0:i<32?[5,32,70,1e6][Math.floor(i/8)]:random()*100;
    const p=L.pull(d*Math.cos(a),d*Math.sin(a)),s=S.search(route,p);
    old+=L.launch(route,p).length;
    n+=s.trials.length;wins+=s.trials.filter(v=>v.success).length;probes+=s.probes;
    search+=s.searchMs;physics+=s.physicsMs;costs.push(s.searchMs+s.physicsMs);
    if(i<32){
      const again=S.search(route,p);
      assert.deepEqual(again.trials,s.trials);assert.deepEqual(again.shot,s.shot);
    }
    if(!s.best)continue;
    if(s.best.stage===4){
      assert.equal(route,'B');
      near(Math.abs(s.delta.vx/s.raw.vx),.1);
      assert(!s.trials.some(t=>t.stage<4&&t.success));
    }
    try{verify(s);}catch(e){console.error(route,i,p);throw e;}
    ok++;stages[s.best.stage]++;times.push(s.shot.length);
    const speed=Math.abs(s.delta.speed)*100,angle=Math.abs(s.delta.degrees);
    ds+=speed;da+=angle;ms=Math.max(ms,speed);ma=Math.max(ma,angle);
  }
  assert(ok>0);
  if(route==='B'&&N===1024){
    assert.equal(ok,1024);
    assert.equal(stages[4],34);
  }
  console.log(JSON.stringify({route,N,seed:1600,ok,n,wins,probes,stages,search:search/N,physics:physics/ok,
    p95:costs.sort((a,b)=>a-b)[Math.floor(N*.95)],old:old/N,mean:times.reduce((a,b)=>a+b)/ok,
    min:Math.min(...times),max:Math.max(...times),speed:ds/ok,angle:da/ok,ms,ma}));
}
assert.equal(S.search('A',L.start,[4000]).shot,null);
assert.equal(S.search('B',L.start,[4000]).shot,null);
