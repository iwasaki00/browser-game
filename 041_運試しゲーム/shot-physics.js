'use strict';
// World coordinates: +y down, clockwise positive. One rigid disc, fixed scenery.
const ShotPhysics=(()=>{
  const R=12,m=1,I=m*R*R/2,g=90,k=.025,dt=1/120;
  const decks=[{a:540,b:1080,y:388},{a:1120,b:1550,y:380}];
  const kinetic=(vx,vy,w)=>(m*(vx*vx+vy*vy)+I*w*w)/2;
  const clamp=(x,max)=>Math.max(-max,Math.min(max,x));
  function input(route,p){
    // Preloaded launcher. The pull modulates the preset for each experiment.
    const dx=(104-p.x)/78,dy=(p.y-322)/78,power=Math.hypot(dx,dy);
    const [speed,lift,spin]={A:[268,282,.44],B:[222,158,.78],C:[268,190,.55]}[route];
    const vx=speed*(.965+.06*power+.044*dx-.02*dy);
    return {x:p.x,y:p.y,vx,vy:-lift*(.978+.04*power+.064*dy),w:vx*(spin+.08*dy)/R};
  }

  // Swept disc vs two floor half-lines, their rounded ends, cup walls and base.
  // The open-floor probe measures range only and never supplies playback frames.
  function simulate(route,initial,goal,record=false,probe=false){
    let {x,y,vx,vy,w}=initial,angle=0,time=0,loss=0,friction=0;
    const left=goal-30,right=goal+30,frames=[],hits=[];
    let bounces=0,impact=0,edgeSpeed=null,range=NaN,stalled=false,lipHit=false;
    const bank=route==='B',roll=route==='C';
    let deckMask=0;
    function save(t,ax,ay){
      if(record)frames.push({t,x,y,vx,vy,w,angle,ax,ay,friction,loss,
        kinetic:kinetic(vx,vy,w),potential:m*g*(424-y),distance:Math.hypot(goal-x,424-y)});
    }
    function collide(nx,ny,kind,t){
      const vn=vx*nx+vy*ny;
      const deck=kind==='deck1'||kind==='deck2';
      const floor=kind==='floor'||deck,base=kind==='base';
      if(deck&&vn<-5)deckMask|=kind==='deck1'?1:2;
      if(kind==='lip')lipHit=true;
      const e=deck&&vn<-5?.72:0;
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
        const rr=base?.9:roll?.54:.025;
        torque=-clamp(w*(I+m*R*R),rr*j*R);
        traction=torque*m*R/(I+m*R*R);
        vx+=traction/m;w+=(torque-traction*R)/I;
      }
      const after=kinetic(vx,vy,w),dissipation=before-after-normalLoss;
      friction+=dissipation;loss+=before-after;
      if(record)hits.push({t,step:Math.round(time/dt)+1,kind,x:x-nx*R,y:y-ny*R,nx,ny,j,jt,torque,traction,e,
        ux,uy,spin,vx,vy,w,before,after,friction:dissipation});
      if(floor&&vn<-5)bounces++;
      if(base&&!impact)impact=t;
    }
    save(0,-k*vx,g-k*vy);
    for(let tick=0;tick<12*120;tick++){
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
        if(vy>0){
          const f=(388-y)/vy,at=x+vx*f;
          if(probe||at<=left||at>=right)hit(f,0,-1,'floor');
          if(!probe)hit((424-y)/vy,0,-1,'base');
        }
        if(bank&&y+Math.abs(vy)*h>=368-1e-7){
          for(const deck of decks){
            const {a,b,y:top}=deck;
            if(x+Math.abs(vx)*h<a-R||x-Math.abs(vx)*h>b+R)continue;
            const f=(top-R-y)/vy,at=x+f*vx;
            if(at>=a&&at<=b)hit(f,0,-1,deck===decks[0]?'deck1':'deck2');
            for(const edge of [a,b]){
              const sign=edge===a?-1:1;
              const wall=(edge+sign*R-x)/vx;
              if(y+wall*vy>=top)hit(wall,sign,0,'side');
              const dx=x-edge,dy=y-top,d=dx*vx+dy*vy,v2=vx*vx+vy*vy;
              const disc=d*d-v2*(dx*dx+dy*dy-R*R);
              if(disc>=0&&v2>0){
                const q=(-d-Math.sqrt(disc))/v2;
                if((dx+vx*q)*sign>=0&&dy+vy*q<=0)hit(q,(dx+vx*q)/R,(dy+vy*q)/R,'corner');
              }
            }
          }
        }
        if(!probe&&x+Math.abs(vx)*h>=left-R&&y+Math.abs(vy)*h>=388-1e-7){
          for(const edge of [left,right]){
            const sign=edge===left?1:-1;
            const wall=(edge+sign*R-x)/vx;
            if(y+wall*vy>=400)hit(wall,sign,0,'wall');
            const a=x-edge,b=y-400,d=a*vx+b*vy,v2=vx*vx+vy*vy;
            const disc=d*d-v2*(a*a+b*b-R*R);
            if(disc>=0&&v2>0){
              const f=(-d-Math.sqrt(disc))/v2;
              if((a+vx*f)*sign>=0&&b+vy*f<=0)hit(f,(a+vx*f)/R,(b+vy*f)/R,'lip');
            }
          }
        }
        if(x<=left&&x+vx*h>left&&edgeSpeed===null)edgeSpeed=vx;
        x+=vx*h;y+=vy*h;angle+=w*h;remaining-=h;
        if(!kind)break;
        const contactTime=tick*dt+dt-remaining;
        if(remaining>1e-10&&h>1e-10)save(contactTime,ax,ay);
        collide(nx,ny,kind,contactTime);
        if(probe&&!roll&&bounces===(bank?3:1)){range=x;break;}
      }
      time=(tick+1)*dt;
      save(time,ax,ay);
      if(probe&&Number.isFinite(range))break;
      if(remaining>1e-10){stalled=true;break;}
      if(Math.abs(vx)<.001&&Math.abs(vy)<.001&&Math.abs(w)<.001){
        if(!impact){range=x;break;}
        if(time>=impact+.45)break;
      }
      if(!probe&&x>right+R)break;
    }
    const success=!stalled&&impact>0&&Math.abs(x-goal)<=18.00001&&Math.abs(y-424)<1e-6&&
      Math.hypot(vx,vy,w*R)<.01&&time>=(route==='A'?6:7)&&time<=(route==='A'?10:12)&&
      (roll?bounces===1&&edgeSpeed>0&&edgeSpeed<22:bank?bounces===2&&deckMask===3:bounces===0&&!lipHit);
    return {success,range,frames,hits,bounces,edgeSpeed,impact,length:time,goal,initial,route};
  }
  function search(route,p,layouts=[1700,1600,1800]){
    const begin=performance.now(),raw=input(route,p),trials=[];
    let best=null,probes=0;
    function evaluate(goal,vyScale,vx,stage){
      const initial={...raw,vx,vy:raw.vy*vyScale};
      if(trials.some(t=>t.goal===goal&&t.vx===vx&&t.vy===initial.vy))return;
      const result=simulate(route,initial,goal);
      const cost=Math.hypot(vx/raw.vx-1,vyScale-1)+Math.abs(result.length-(route==='A'?7.5:9.5))*.001;
      trials.push({stage,goal,vx,vy:initial.vy,success:result.success,cost,length:result.length});
      if(result.success&&(!best||cost<best.cost))best={initial,goal,cost,stage};
    }
    const boundaries=[];
    function attempt(goal,vyScale,limit,stage){
      // Estimate the needed range on a solid track. Refine only the launch
      // setting; every candidate then has to pass the real cup simulation.
      const seed={...raw,vy:raw.vy*vyScale};
      const target=goal-(route==='C'?29:route==='B'?25:15);
      let vx=seed.vx;
      for(let n=0;n<4;n++){
        probes++;
        const probe=simulate(route,{...seed,vx},goal,false,true);
        if(!Number.isFinite(probe.range))return;
        const error=target-probe.range;
        if(Math.abs(error)<.1)break;
        vx+=error/(probe.length*(route==='B'?.84:.91));
      }
      const dv=vx/raw.vx-1;
      if(Math.abs(dv)<=limit)evaluate(goal,vyScale,vx,stage);
      else if(route==='B'&&limit===.1){
        // The range probe aims at one point. A legal boundary launch can
        // still clear the finite mouth even if that point is out of range.
        boundaries.push({goal,vyScale,vx:raw.vx*(1+clamp(dv,limit))});
      }
    }
    for(const [i,goal] of layouts.entries()){
      if(!i){
        const exact=simulate(route,raw,goal);
        trials.push({stage:0,goal,vx:raw.vx,vy:raw.vy,success:exact.success,cost:0,length:exact.length});
        if(exact.success)best={initial:raw,goal,cost:0,stage:0};
      }
      for(const factor of [1,.985,1.015])attempt(goal,factor,i?.1:.045,i?3:1);
      if(!best)for(const factor of [1,.97,1.03,.95,1.05])attempt(goal,factor,.1,i?3:2);
      if(best)break;
    }
    if(!best)for(const b of boundaries)evaluate(b.goal,b.vyScale,b.vx,4);
    const t=performance.now();
    const shot=best?simulate(route,best.initial,best.goal,true):null;
    const delta=best&&{vx:best.initial.vx-raw.vx,vy:best.initial.vy-raw.vy,w:best.initial.w-raw.w,
      speed:Math.hypot(best.initial.vx,best.initial.vy)/Math.hypot(raw.vx,raw.vy)-1,
      degrees:(Math.atan2(best.initial.vy,best.initial.vx)-Math.atan2(raw.vy,raw.vx))*180/Math.PI};
    return {raw,route,trials,probes,best,delta,shot,searchMs:t-begin,physicsMs:performance.now()-t};
  }
  return {search,simulate,input,R,m,I,g,k,dt,decks};
})();
