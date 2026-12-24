'use strict';
// Independent research fork of the swept-disc solver in feel-physics.js.
const Miracle=(()=>{
  const {R,m,I,g,k,dt}=ShotPhysics,width=30;
  const kinetic=(vx,vy,w)=>(m*(vx*vx+vy*vy)+I*w*w)/2;
  const clamp=(x,max)=>Math.max(-max,Math.min(max,x));
  // Swept disc vs two floor half-lines, their rounded ends, cup walls and base.
  // The open-floor probe measures range only and never supplies playback frames.
  function simulate(route,initial,layout,record=false,probe=false){
    const {decks,terrain,rolling,goal}=layout;
    let {x,y,vx,vy,w}=initial,angle=0,time=0,loss=0,friction=0;
    const left=goal-width,right=goal+width,frames=[],hits=[];
    let bounces=0,impact=0,edgeSpeed=null,range=NaN,stalled=false,lipHit=false;
    const geometry={width,left,right,terrain,decks};
    let landing=0,fail='',edgeTime=0;
    function save(t,ax,ay){
      if(record)frames.push({t,x,y,vx,vy,w,angle,ax,ay,friction,loss,
        kinetic:kinetic(vx,vy,w),potential:m*g*(424-y),distance:Math.hypot(goal-x,424-y)});
    }
    function collide(nx,ny,kind,t){
      const vn=vx*nx+vy*ny;
      const deck=kind.startsWith('deck');
      const floor=kind==='floor'||kind==='ramp'||deck,base=kind==='base';
      if(kind==='side'||(kind==='lip'&&x<left-R))fail='deck edge';
      if(kind==='ramp'&&!landing)landing=t;
      const e=vn>=-5?0:deck?decks[Number(kind.at(-1))-1].e:0;
      const j=-(1+e)*m*vn;
      const before=kinetic(vx,vy,w),ux=vx,uy=vy,spin=w;
      vx+=nx*j/m;vy+=ny*j/m;
      // Tangent (-ny,nx). A positive spin moves the lower contact left.
      const slip=-ny*vx+nx*vy-w*R;
      const stick=-slip/(1/m+R*R/I);
      const mu=base?.95:floor?.44:.22;
      const jt=Math.abs(stick)<=mu*j?stick:-Math.sign(slip)*.76*mu*j;
      vx-=ny*jt/m;vy+=nx*jt/m;w-=jt*R/I;
      const normalLoss=.5*m*vn*vn*(1-e*e);
      // Rolling couple plus static traction, capped at rest. No rolling
      // resistance impulse on the initial hard impact or in free flight.
      let torque=0,traction=0;
      if((floor||base)&&vn>=-1&&jt===stick){
        const rr=base?.9:rolling;
        torque=-clamp(w*(I+m*R*R),rr*j*R);
        traction=torque*m*R/(I+m*R*R);
        vx-=ny*traction/m;vy+=nx*traction/m;w+=(torque-traction*R)/I;
      }
      const after=kinetic(vx,vy,w),dissipation=before-after-normalLoss;
      friction+=dissipation;loss+=before-after;
      if(record)hits.push({t,step:Math.round(time/dt)+1,kind,x:x-nx*R,y:y-ny*R,nx,ny,j,jt,torque,traction,e,
        ux,uy,spin,vx,vy,w,before,after,friction:dissipation});
      if(floor&&vn<-5)bounces++;
      if(base&&!impact)impact=t;
    }
    save(0,-k*vx,g-k*vy);
    for(let tick=0;tick<20*120;tick++){
      const ax=-k*vx,ay=g-k*vy;
      vx+=ax*dt;vy+=ay*dt;w-=k*w*dt;
      let remaining=dt;
      for(let n=0;remaining>1e-11&&n<6;n++){
        let h=remaining,kind='',nx=0,ny=0;
        function hit(t,a,b,label){
          if(t>=-1e-9&&t<=h&&vx*a+vy*b<-1e-8){
            h=Math.max(0,t);kind=label;nx=a;ny=b;
          }
        }
        // Continuous contact along a sloped segment in world coordinates.
        function face(a,b,top,slope,label){
          const norm=Math.hypot(1,slope),approach=vy-slope*vx;
          if(approach<=0)return;
          const f=(top+slope*(x-a)-R*norm-y)/approach;
          const foot=x+f*vx-R*slope/norm;
          if(foot>=a&&foot<=b)hit(f,slope/norm,-1/norm,label);
        }
        function corner(edge,top,minX,maxX){
          const dx=x-edge,dy=y-top,d=dx*vx+dy*vy,v2=vx*vx+vy*vy;
          const disc=d*d-v2*(dx*dx+dy*dy-R*R);
          if(disc<0||!v2)return;
          const q=(-d-Math.sqrt(disc))/v2,cx=(dx+vx*q)/R,cy=(dy+vy*q)/R;
          if(cx>=minX&&cx<=maxX&&cy<=0)hit(q,cx,cy,'lip');
        }
        for(let i=0;i<terrain.length;i++){
          const [a,top]=terrain[i],[b,end]=terrain[i+1]||[probe?3600:left,400];
          if(x+Math.abs(vx)*h<a-R||x-Math.abs(vx)*h>b+R)continue;
          const slope=(end-top)/(b-a);
          face(a,b,top,slope,'ramp');
          if(i&&Math.abs(x-a)<R+Math.abs(vx)*h){
            const [prev,py]=terrain[i-1],prior=(top-py)/(a-prev);
            if(prior<slope)corner(a,top,prior/Math.hypot(1,prior),slope/Math.hypot(1,slope));
          }
        }
        if(!probe){
          face(right,3600,400,0,'floor');
          if(vy>0)hit((424-y)/vy,0,-1,'base');
        }
        if(y+Math.abs(vy)*h>=288-1e-7){
          for(const {a,b,y:top,s,kind:name} of decks){
            if(x+Math.abs(vx)*h<a-R||x-Math.abs(vx)*h>b+R)continue;
            face(a,b,top,s,name);
            for(const edge of [a,b]){
              const sign=edge===a?-1:1,tip=top+(edge-a)*s;
              const wall=(edge+sign*R-x)/vx;
              if(y+wall*vy>=tip)hit(wall,sign,0,'side');
              const sn=s/Math.hypot(1,s);
              corner(edge,tip,sign<0?-1:sn,sign<0?sn:1);
            }
          }
        }
        if(!probe&&x+Math.abs(vx)*h>=left-R&&y+Math.abs(vy)*h>=388-1e-7){
          for(const edge of [left,right]){
            const sign=edge===left?1:-1;
            const wall=(edge+sign*R-x)/vx;
            if(y+wall*vy>=400)hit(wall,sign,0,'wall');
            corner(edge,400,sign>0?0:-1,sign>0?1:0);
          }
        }
        if(x<=left&&x+vx*h>left&&edgeSpeed===null){edgeSpeed=vx;edgeTime=tick*dt+dt-remaining+(left-x)/vx;}
        x+=vx*h;y+=vy*h;angle+=w*h;remaining-=h;
        if(!kind)break;
        const contactTime=tick*dt+dt-remaining;
        if(remaining>1e-10&&h>1e-10)save(contactTime,ax,ay);
        collide(nx,ny,kind,contactTime);
      }
      time=(tick+1)*dt;
      save(time,ax,ay);
      if(fail)break;
      if(remaining>1e-10){stalled=true;break;}
      if(Math.abs(vx)<.001&&Math.abs(vy)<.001&&Math.abs(w)<.001){
        if(!impact){range=x;break;}
        if(time>=impact+.45)break;
      }
      if(x>right+R||vx<-.01)break;
    }

    const success=!fail&&!stalled&&impact>edgeTime&&edgeTime>landing&&landing>0&&
      edgeSpeed>3&&edgeSpeed<22&&Math.abs(x-goal)<=width-R+.00001&&Math.abs(y-424)<1e-6&&
      Math.hypot(vx,vy,w*R)<.01;
    return {geometry,route,initial,frames,hits,goal,landing,edgeTime,edgeSpeed,impact,length:time,range,success,
      reason:fail||(stalled?'contact limit':!landing?'missed ramp':!edgeTime?'short of cup':!impact?'missed cup':'edge speed or rest')};
  }
  // Estimate the first ground intersection using the same fixed-step drag.
  function plan(route,initial,variant){
    let {x,y,vx,vy}=initial;
    const long=route==='M3',double=route==='M2',level=long?334:288;
    for(let i=0;i<1000;i++){
      vx*=1-k*dt;vy+=(g-k*vy)*dt;x+=vx*dt;y+=vy*dt;
      if(vy>0&&y>=level)break;
    }
    const decks=[],shift=variant*16;
    function deck(mid,e,kind){
      decks.push({a:mid-86,b:mid+86,y:300,s:0,e,kind});
    }
    if(!long)deck(x+shift,double?.48:.42,'deck1');
    if(double){
      const rollingV=(2*vx+initial.w*R*vx/initial.vx)/3;
      deck(x+rollingV*vy*.96/g*.96-shift,.61,'deck2');
    }
    const a=decks.length?decks.at(-1).b+18:x-115;
    const rise=variant*4;
    const terrain=long?[[-500,400],[240,400],[690,346],[a,346],[a+265,385+rise],[a+390,373],[a+540,400]]:
      [[-500,400],[240,400],[690,343],[a+110,343],[a+(double?490:590),400]];
    return {decks,terrain,goal:3400,rolling:long?.36:.53};
  }
  function search(route,p){
    const start=performance.now(),raw=ShotPhysics.input('C',p);
    const trials=[];
    for(const [sx,sy,variant] of [[1,1,0],[1,1,1],[.985,1,-1],[1.03,.985,0],[.955,1.015,1],[1.07,1.03,-1],[.91,.96,0]]){
      const initial={...raw,vx:raw.vx*sx,vy:raw.vy*sy};
      const layout=plan(route,initial,variant);
      const probe=simulate(route,initial,layout,false,true);
      const trial={sx,sy,variant,reason:probe.reason};
      trials.push(trial);
      const flat=layout.terrain.at(-1)[0];
      if(!Number.isFinite(probe.range)||probe.range<flat+8||probe.range>3100){
        trial.reason=Number.isFinite(probe.range)?'stopped before final flat':'probe did not settle';continue;
      }
      // A two-unit grid of allowed openings on the last flat. Lock it before launch.
      const reserve=route==='M3'?1.5:2.5;
      layout.goal=2*Math.round((probe.range-reserve)/2)+width;
      trial.goal=layout.goal;
      const check=simulate(route,initial,layout);
      if(!check.success){trial.reason=check.reason;continue;}
      const now=performance.now(),shot=simulate(route,initial,layout,true);
      const order=shot.hits.filter(h=>h.e>0).map(h=>h.kind);
      const touch=shot.hits.find(h=>h.kind==='ramp');
      if(!touch||touch.x<=layout.terrain[3][0]||touch.x>=layout.terrain.at(-1)[0]){
        trial.reason='first landing outside slope';continue;
      }
      if(order.join()!==layout.decks.map(d=>d.kind).join()||shot.edgeTime-shot.landing<1){
        trial.reason='contact order or roll length';continue;
      }
      trial.reason='success';
      const delta={vx:initial.vx-raw.vx,vy:initial.vy-raw.vy,w:0,
        speed:Math.hypot(initial.vx,initial.vy)/Math.hypot(raw.vx,raw.vy)-1,
        degrees:(Math.atan2(initial.vy,initial.vx)-Math.atan2(raw.vy,raw.vx))*180/Math.PI};
      return {shot,trials,raw,delta,best:{initial,layout},searchMs:now-start,physicsMs:performance.now()-now};
    }
    return {shot:null,trials,raw,searchMs:performance.now()-start,physicsMs:0};
  }
// Signed clearance of the disc from the solids, independent of contact detection.
function clearance(f,geometry){
  const {left,right,terrain,decks}=geometry;

  let distance=436-f.y;
  function surface(a,b,y,s){
    const u=Math.max(0,Math.min(b-a,((f.x-a)+s*(f.y-y))/(1+s*s)));
    const gap=Math.hypot(f.x-a-u,f.y-y-s*u);
    distance=Math.min(distance,gap);
    if(f.y>=y+s*(Math.max(a,Math.min(b,f.x))-a))
      distance=Math.min(distance,Math.max(0,a-f.x,f.x-b));
  }
  for(let i=0;i<terrain.length;i++){
    const [a,y]=terrain[i],[b,end]=terrain[i+1]||[left,400];
    surface(a,b,y,(end-y)/(b-a));
  }
  surface(right,3600,400,0);
  for(const d of decks)surface(d.a,d.b,d.y,d.s);
  return distance-ShotPhysics.R;
}
return {search,simulate,clearance};
})();
