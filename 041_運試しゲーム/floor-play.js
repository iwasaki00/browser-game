'use strict';
const FloorPlay=(()=>{
  function bottle({dt,velocity,save,run,touch,sound,win,clock,fail}){
    const {outline,start,floor}=Bottle;
    let {vx,vy,speed}=velocity(730,820);
    let x=start.x,y=start.y,angle=0,w=-vy*(vx<0?-1:1)*.0068+vx*.002;
    const inertia=1350,h=dt/4;
    let settled=0,maxTurn=0,landed=false,rest=Infinity,cap=false;
    save(start);if(speed>5)sound('air');
    run(()=>{
      if(!Number.isFinite(rest))for(let n=0;n<4;n++){
        vy+=840*h;x+=vx*h;y+=vy*h;angle+=w*h;
        maxTurn=Math.max(maxTurn,Math.abs(angle));
        const sin=Math.sin(angle),cos=Math.cos(angle);
        // A unit-mass polygon. Resolve the supporting corners against each plane.
        function contact(rx,ry,nx,ny,penetration){
          if(penetration<0)return;
          const arm=rx*ny-ry*nx,vn=vx*nx+vy*ny+w*arm;
          x+=nx*penetration;y+=ny*penetration;
          if(vn>=0)return;
          const impulse=-(vn< -70?1.23:1)*vn/(1+arm*arm/inertia);
          vx+=nx*impulse;vy+=ny*impulse;w+=arm*impulse/inertia;
          const lever=rx*nx+ry*ny;
          const slip=-ny*vx+nx*vy+w*lever;
          const friction=Math.max(-.48*impulse,Math.min(.48*impulse,-slip/(1+lever*lever/inertia)));
          vx-=ny*friction;vy+=nx*friction;w+=lever*friction/inertia;
          if(vn< -55){
            touch(ny?'floor':'side','plastic',{x:x+rx,y:y+ry});
            if(ny)landed=true;
          }
        }
        for(let pass=0;pass<2;pass++)for(const [u,v] of outline){
          const rx=u*cos-v*sin,ry=u*sin+v*cos;
          contact(rx,ry,0,-1,y+ry-floor);
          contact(rx,ry,1,0,-x-rx);
          contact(rx,ry,-1,0,x+rx-340);
        }
      }
      if(!Number.isFinite(rest)){
        const supported=floor-y-Bottle.support(angle)<.05;
        if(supported&&Math.hypot(vx,vy,w*50)<2)settled+=dt;
        else settled=0;
        if(settled>.1){
          rest=clock();
          if(landed&&maxTurn>Math.PI*.75&&Math.abs(Math.sin(angle))<.012){
            cap=Math.cos(angle)<0;
            win('settle');
          }
          else fail('not-standing');
        }
      }
      save({x,y,angle,scale:1,water:Math.tanh(w*.09)*.21,
        star:cap&&clock()>rest?Math.sin(Math.PI*Math.min(1,(clock()-rest)/.35)):0});
      return clock()-rest>.36;
    });
  }

  function pool({dt,velocity,save,run,touch,sound,win,clock,fail}){
    const {rack,pockets,r}=Pool;
    const balls=rack.map(([x,y])=>({x,y,vx:0,vy:0,a:0,drop:Infinity}));
    const {vx,vy,speed}=velocity(1160,950);
    Object.assign(balls[0],{vx,vy});
    let score=Infinity,lastDrop=-1;
    const rails=[[55,22,285,22],[55,478,285,478]];
    for(const x of [22,318])for(const [a,b] of [[65,229],[271,435]])rails.push([x,a,x,b]);
    function draw(){
      const p={flash:Math.sin(Math.PI*Math.min(1,Math.max(0,(clock()-score)/.42)))**2};
      balls.forEach((b,i)=>{
        p['x'+i]=b.x;p['y'+i]=b.y;p['a'+i]=b.a;
        p['sink'+i]=Math.min(1,Math.max(0,(clock()-b.drop)/.24));
      });
      save(p);
    }
    function bank(b,nx,ny,overlap,i){
      b.x+=nx*overlap;b.y+=ny*overlap;
      const vn=nx*b.vx+ny*b.vy;
      if(vn>=0)return;
      b.vx-=1.84*vn*nx;b.vy-=1.84*vn*ny;
      touch('rail','rail',{i,x:b.x,y:b.y,nx,ny});
    }
    draw();if(speed>0)sound('cue');
    run(()=>{
      for(let n=0;n<3;n++){
        const h=dt/3;
        for(const b of balls){
          if(Number.isFinite(b.drop))continue;
          const v=Math.hypot(b.vx,b.vy);
          if(!v)continue;
          const decay=Math.max(0,1-212*h/v);
          b.x+=h*b.vx;b.y+=h*b.vy;b.a+=v*h/r;
          b.vx*=decay;b.vy*=decay;
        }
        for(let pass=0;pass<3;pass++)balls.forEach((b,i)=>{
          if(Number.isFinite(b.drop))return;
          const pocket=pockets.findIndex(([x,y])=>Math.hypot(x-b.x,y-b.y)<=19);
          if(pocket>=0){
            lastDrop=b.drop=clock();
            touch('pocket',!i?'rail':score===Infinity?undefined:'pocket',{i,pocket,x:b.x,y:b.y});
            if(i&&score===Infinity){score=clock();win('pocket');}
            return;
          }
          for(const [x,y,u,v] of rails){
            const dx=b.x-Math.max(x,Math.min(b.x,u)),dy=b.y-Math.max(y,Math.min(b.y,v));
            const d=Math.hypot(dx,dy);
            if(d<r&&d>0)bank(b,dx/d,dy/d,r-d,i);
          }
          // Pocket jaws close against the outer wood.
          if(b.x<25||b.x>315)bank(b,b.x<25?1:-1,0,Math.abs(b.x-170)-145,i);
          if(b.y<25||b.y>475)bank(b,0,b.y<25?1:-1,Math.abs(b.y-250)-225,i);
          for(let j=0;j<i;j++){
            const a=balls[j];if(Number.isFinite(a.drop))continue;
            const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
            if(d>=2*r||d===0)continue;
            const nx=dx/d,ny=dy/d,overlap=(2*r-d)/2;
            a.x-=nx*overlap;a.y-=ny*overlap;b.x+=nx*overlap;b.y+=ny*overlap;
            const vn=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;
            if(vn<0){
              const impulse=-.97*vn;
              b.vx+=nx*impulse;b.vy+=ny*impulse;a.vx-=nx*impulse;a.vy-=ny*impulse;
              touch('ball','clack',{i,j,x:b.x,y:b.y});
            }
          }
        });
      }
      draw();
      if(clock()-lastDrop>.44&&balls.every(b=>Number.isFinite(b.drop)||Math.hypot(b.vx,b.vy)<1)){
        if(!Number.isFinite(score))fail('no-target');
        return true;
      }
    });
  }
  return {bottle,pool};
})();
