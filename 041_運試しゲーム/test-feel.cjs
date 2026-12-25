'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {S,L,Replay,F}=new Function(['games/11-long-shot/shot-physics','games/11-long-shot/long-shot','replay','games/11-long-shot/feel-physics'].map(n=>
  fs.readFileSync(__dirname+'/'+n+'.js','utf8')).join('\n')+'\nreturn {S:ShotPhysics,L:LongShot,Replay,F:Feel}')();
const {dt,g,k,R,I,m}=S;
const near=(a,b,tol=1e-6)=>assert(Math.abs(a-b)<tol,a+' != '+b);
function verify(s,id){
  const {shot,delta,best,raw}=s;
  assert(Math.abs(delta.vx/raw.vx)<=.10001&&Math.abs(delta.vy/raw.vy)<=.05001&&delta.w===0);
  const {frames,hits,goal,route,initial}=shot;
  assert(shot.success);
  assert.deepEqual(initial,best.initial);
  assert.equal(shot.bounces,{A:id===1?1:0,B:id===3?3:2,C:1}[route]);
  if(route==='B')assert.deepEqual(hits.filter(h=>h.e>0).map(h=>h.kind),shot.geometry.decks.map(d=>d.kind));
  if(route==='C')assert(shot.edgeSpeed>0&&shot.edgeSpeed<22);
  const end=frames.at(-1);
  near(end.y,424);assert(Math.abs(end.x-goal)<=shot.geometry.width-R+.00001);near(end.kinetic,0,.001);
  let index=0,prev=frames[0],tick=0;
  for(const f of frames){
    assert(F.clearance(f,shot.geometry)>=-1e-5,'penetration at '+f.t);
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
      if(h.torque)near(-h.ny*vx+h.nx*vy-R*w,0);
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

const N=Number(process.argv[2]||1024),rows=[];
for(const route of 'ABC')for(const id of [0,1,2,3]){
  const model=id?F.candidate(route,id):S;
  let seed=1600,ok=0,ms=0,ds=0,da=0,max=0;
  const failed=[];
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<N;i++){
    const a=i<32?i*Math.PI/4:random()*Math.PI*2;
    const d=i===0?0:i<32?[5,32,70,1e6][Math.floor(i/8)]:random()*100;
    const p=L.pull(d*Math.cos(a),d*Math.sin(a)),s=model.search(route,p);
    ms+=s.searchMs+s.physicsMs;
    if(!s.shot){failed.push(i);continue;}
    try{
      if(id)verify(s,id);
      if(i<8)assert.deepEqual(model.search(route,p).shot,s.shot);
    }catch(e){console.error(route,id,i,p,s.best);throw e;}
    ok++;ds+=Math.abs(s.delta.speed)*100;da+=Math.abs(s.delta.degrees);
    max=Math.max(max,Math.abs(s.delta.speed)*100);
  }
  const row={route,id,N,ok,ms:ms/N,ds:ds/ok,da:da/ok,max};
  console.log(JSON.stringify(row));rows.push({...row,failed});
}
if(N===1024)fs.writeFileSync(__dirname+'/feel-1.6.2/search.json',JSON.stringify(rows,null,2)+'\n');
