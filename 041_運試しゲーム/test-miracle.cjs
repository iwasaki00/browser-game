'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {S,L,Replay,F,V}=new Function(['games/11-long-shot/shot-physics','games/11-long-shot/long-shot','replay','games/11-long-shot/feel-physics','games/11-long-shot/review-data','games/11-long-shot/cinema-view','games/11-long-shot/miracle','games/11-long-shot/miracle-view'].map(n=>
  fs.readFileSync(__dirname+'/'+n+'.js','utf8')).join('\n')+'\nreturn {S:ShotPhysics,L:LongShot,Replay,F:Miracle,V:MiracleView}')();
const {dt,g,k,R,I,m}=S;
const near=(a,b,tol=1e-6)=>assert(Math.abs(a-b)<tol,a+' != '+b);
function verify(s,id){
  const {shot,delta,best,raw}=s;
  assert(Math.abs(delta.vx/raw.vx)<=.10001&&Math.abs(delta.vy/raw.vy)<=.05001&&delta.w===0);
  const {frames,hits,goal,route,initial}=shot;
  assert(shot.success);
  assert.deepEqual(initial,best.initial);
  const decks=hits.filter(h=>h.e>0);
  assert.deepEqual(decks.map(h=>h.kind),({M1:['deck1'],M2:['deck1','deck2'],M3:[]})[route]);
  assert(decks.every(h=>h.uy>0&&h.vy<0&&h.t<shot.landing));
  assert(shot.landing<shot.edgeTime&&shot.edgeTime<shot.impact&&shot.edgeSpeed>3&&shot.edgeSpeed<22);
  assert(hits.some(h=>h.kind==='base'&&h.t===shot.impact));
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


const dir=__dirname+'/miracle-1.6.4/';
fs.mkdirSync(dir,{recursive:true});
const result=[],failures=[],N=1024,summary={seed:1640,N,result,failures};
for(const route of ['M1','M2','M3']){
  let seed=summary.seed,success=0,ms=0,peak=0,zoom=0,energy=0;
  const total={};
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<N;i++){
    const a=i<32?i*Math.PI/4:random()*Math.PI*2;
    const d=i===0?0:i<32?[5,32,70,1e6][Math.floor(i/8)]:random()*100;
    const dx=i===0?-48:i===1?0:d*Math.cos(a),dy=i===0?32:i===1?0:d*Math.sin(a);
    const p=L.pull(dx,dy),r=F.search(route,p);
    ms+=r.physicsMs+r.searchMs;
    if(!r.shot){failures.push({route,i,dx,dy,trials:r.trials});continue;}
    try{
      verify(r);
      const m=r.shot,s=V.read(route,r);
      const check=JSON.stringify(m.frames);
      if(i<8)assert.equal(JSON.stringify(F.search(route,p).shot.frames),check);
      const view=V.camera(s);
      if(i<8)for(const mode of 'ABC')V.camera(s,mode);
      assert.equal(JSON.stringify(m.frames),check);
      let camera=0,screen=0,roll=0,ground=0;
      for(let j=1;j<s.frames.length;j++){
        const f=s.frames[j],prev=s.frames[j-1],a=view.frames[j],b=view.frames[j-1],c=view.frames[j-2];
        const travel=Math.hypot(f.x-prev.x,f.y-prev.y);
        if(f.t>=m.landing&&f.t<=m.edgeTime){
          roll+=travel;
          if(f.support)ground+=dt;
        }
        camera+=Math.hypot(a.x-b.x,a.y-b.y);
        const x=(f.x-a.x)*a.z,y=(f.y-a.y)*a.z;
        screen+=Math.hypot(x-(prev.x-b.x)*b.z,y-(prev.y-b.y)*b.z);
        assert(Math.abs(x)+R*a.z<170&&Math.abs(y)+R*a.z<130);
        zoom=Math.max(zoom,Math.abs(a.z-b.z));
        if(c)peak=Math.max(peak,Math.hypot(a.x-2*b.x+c.x,a.y-2*b.y+c.y)/dt);
      }
      assert(ground>1);
      const hits=m.hits.filter(h=>h.e>0);
      for(const h of m.hits)energy=Math.max(energy,h.after-h.before);
      const vals={speedPct:Math.abs(r.delta.speed)*100,angleDeg:Math.abs(r.delta.degrees),physicsMs:r.physicsMs,
        path:s.metrics.path,height:s.metrics.height,air:s.metrics.air,contacts:s.metrics.contacts,bounces:hits.length,
        gap:hits.length===2?hits[1].t-hits[0].t:0,roll,rollTime:m.edgeTime-m.landing,supportedTime:ground,
        max:s.metrics.max,min:s.metrics.min,edge:m.edgeSpeed,before:s.metrics.before,stall:s.metrics.stall,
        arrival:m.impact,camera,screen};
      for(const [k,v] of Object.entries(vals)){assert(Number.isFinite(v));total[k]=(total[k]||0)+v;}
      success++;
    }catch(e){console.log(route,i,dx,dy);throw e;}
  }
  for(const k in total)total[k]/=success;
  const row={route,success,ms:ms/N,peak,zoom,energy,...total};
  console.log(JSON.stringify(row));result.push(row);
  assert(success>0&&peak<=12&&zoom<.005&&energy<=1e-5);
}
fs.writeFileSync(dir+'metrics.json',JSON.stringify(summary,null,2)+'\n');
