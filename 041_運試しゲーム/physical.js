'use strict';
// Normal play only. Record fixed steps and real contacts, never request a winning route.
const Physical=(()=>{
  const ids=['01','02','03','04','05','06','09'];
  const dt=1/240,clip=(x,a,b)=>Math.max(a,Math.min(b,x)),unit=x=>clip(x,0,1);
  function launch(id,x,y){
    const magnitude=Math.hypot(x,y);
    function velocity(limit,scale){
      const speed=limit*-Math.expm1(-magnitude/scale);
      return {vx:magnitude?x/magnitude*speed:0,vy:magnitude?y/magnitude*speed:0,speed};
    }
    const frames=[],cues=[],contacts=[];
    let time=0,impact=Infinity,finish,reason='limit',last=-1;
    const save=pose=>frames.push({...pose,t:time});
    const sound=name=>{if(name&&time-last>.055){cues.push({name,time});last=time;}};
    const touch=(kind,name,data={})=>{contacts.push({kind,time,...data});sound(name);};
    const win=(name,delay=0)=>{reason='goal';impact=time+delay;finish=name;};
    function run(step){
      for(let i=1;i<=6/dt;i++){
        time=i*dt;
        if(step())break;
      }
    }
    // Overhead table. Drag acts on translation and spin, without steering.
    function slide(coin){
      const pose={...(coin?Coin:Block).start};
      let {vx,vy,speed}=velocity(960,980);
      let w=coin?(vx<0?-1:1)*speed*.0225:vx*.009;
      const drag=Math.exp(-1.72*dt);
      const opening=coin?Coin.slot:{x:170,y:378,width:64,height:64};
      const extent=a=>coin?Coin.width(a)/2:10+20*(Math.abs(Math.cos(a))+Math.abs(Math.sin(a)));
      const fits=(x,y,a)=>Math.abs(x-opening.x)+extent(a)<=opening.width/2&&
        Math.abs(y-opening.y)+(coin?32:extent(a))<=opening.height/2;
      save(pose);
      run(()=>{
        if(Number.isFinite(impact)){
          // Preserve momentum inside the aperture until an inelastic side contact.
          if(time<impact){
            const a=pose.angle+w*dt;
            if(fits(pose.x,pose.y,a))pose.angle=a;
            else w=0;
            const dx=opening.width/2-extent(pose.angle);
            const dy=opening.height/2-(coin?32:extent(pose.angle));
            const x=pose.x+vx*dt,y=pose.y+vy*dt;
            pose.x=clip(x,opening.x-dx,opening.x+dx);
            pose.y=clip(y,opening.y-dy,opening.y+dy);
            if(pose.x!==x)vx=0;
            if(pose.y!==y)vy=0;
          }
          pose.depth=unit(1+(time-impact)/.18)**2;
          save(pose);return time>=impact+.35;
        }
        pose.x+=vx*dt;pose.y+=vy*dt;pose.angle+=w*dt;
        if(coin)pose.roll+=vx*dt/32;
        const rx=extent(pose.angle),ry=coin?32:rx;
        if(pose.x<rx||pose.x>340-rx){
          pose.x=clip(pose.x,rx,340-rx);
          if(vx*(pose.x-170)>0){vx*=-.73;touch('side',coin?'coinWall':'wood');}
        }
        if(pose.y<ry||pose.y>500-ry){
          pose.y=clip(pose.y,ry,500-ry);
          if(vy*(pose.y-250)>0){vy*=-.73;touch('end',coin?'coinWall':'wood');}
        }
        vx*=drag;vy*=drag;w*=drag;
        if(fits(pose.x,pose.y,pose.angle)){touch('opening');win(undefined,.18);}
        save(pose);
        if(!Number.isFinite(impact)&&Math.hypot(vx,vy)<3){reason='rest';return true;}
      });
    }
    // y is down, z points towards the player. Both goals are horizontal rings.
    function throwBall(paper){
      const hoop=paper?{x:170,y:155,r:58,tube:2}:Hoops.hoop;
      const R=paper?21:Hoops.radius;
      let {vx,vy,speed}=velocity(655,460);
      let x=170,y=390,z=160,vz=-speed*(.105+.19*unit(magnitude/3000));
      let angle=0,w=(vx<0?-1:1)*speed/65,inside=false,netAt=Infinity,wall=false;
      function draw(){
        const depth=unit(1-z/160),elapsed=time-netAt;
        const net=elapsed<0?0:Math.sin(Math.PI*unit(elapsed/.48));
        if(paper)save({x,y,angle,depth,behind:inside||z<0?1:0});
        else save({x,y,z,r:32-8*depth,angle,net,sway:net*Math.sin(elapsed>=0?elapsed*13:0),
          flash:net*net,clock:-1,passed:inside?1:0});
      }
      draw();if(!paper&&speed>0)sound('air');
      run(()=>{
        const oldY=y;
        vy+=600*dt;x+=vx*dt;y+=vy*dt;z+=vz*dt;angle+=w*dt;
        const r=R+(paper?9:8)*unit(z/160);
        if(x<r||x>340-r){
          x=clip(x,r,340-r);
          if(vx*(x-170)>0){vx*=-.78;w*=-.7;touch('side',paper?'paperWall':'bank');}
        }
        // Front face of the backboard, bounded by its painted rectangle.
        if(!paper&&vz<0&&z-r<=Hoops.boardZ&&z-r-vz*dt>=Hoops.boardZ&&
          x>=57&&x<=283&&y>=57&&y<=176){
          z=Hoops.boardZ+r;vz*=-.68;w*=.8;touch('board','bank');
        }
        let radial=Math.hypot(x-hoop.x,z);
        const gap=radial-hoop.r,d=Math.hypot(gap,y-hoop.y);
        if(d<r+hoop.tube&&d>0&&radial>0){
          const nx=(x-hoop.x)*gap/(radial*d),ny=(y-hoop.y)/d,nz=z*gap/(radial*d);
          const vn=vx*nx+vy*ny+vz*nz,overlap=r+hoop.tube-d;
          x+=overlap*nx;y+=overlap*ny;z+=overlap*nz;
          if(vn<0){
            const j=-(paper?1.34:1.62)*vn;
            vx+=nx*j;vy+=ny*j;vz+=nz*j;w*=.88;
            if(vn< -4)touch('rim',paper?'lip':'rim');
          }
        }
        radial=Math.hypot(x-hoop.x,z);
        // After resolving the tube, its inner and outer surfaces are separated
        // by a full diameter. A grazing crossing need not fit at the *next* y.
        if(!inside&&oldY<hoop.y&&y>=hoop.y&&vy>0&&radial<hoop.r){
          inside=true;touch('entry');
        }
        if(paper&&y>=155&&y<=253){
          // The taper is solid on both sides. Only an entry from above can score.
          const limit=58-.135*(y-155)+(inside?-r:r);
          const sign=inside?1:-1;
          if(radial>0&&sign*(radial-limit)>0){
            const nx=(x-170)/radial,nz=z/radial,slope=.135;
            const push=(radial-limit)/(1+slope*slope);
            x-=push*nx;z-=push*nz;y-=push*slope;
            const v=vx*nx+vz*nz+vy*slope;
            if(v*sign>0){
              const j=1.32*v/(1+slope*slope);
              vx-=j*nx;vz-=j*nz;vy-=j*slope;
              if(!wall)touch('bin','lip');
              wall=true;
            }
          }
          if(inside&&y>=250-r){
            y=250-r;touch('bottom');win();draw();return true;
          }
        }
        if(!paper&&inside&&y>=hoop.y&&y<=hoop.y+Hoops.netLength){
          // A flexible net yields on contact. Only damp outward motion.
          const slope=30/Hoops.netLength;
          if(radial+r*Math.hypot(1,slope)>=50-slope*(y-hoop.y)){
            if(netAt===Infinity){netAt=time;touch('net');win('swish');}
            if(radial>0){
              const nx=(x-hoop.x)/radial,nz=z/radial;
              const drag=Math.max(0,vx*nx+vz*nz)*(1-Math.exp(-36*dt));
              vx-=drag*nx;vz-=drag*nz;
            }
          }
        }
        if(y>=500-r){
          y=500-r;
          draw();
          if(!Number.isFinite(impact))reason='floor';
          return true;
        }
        draw();
      });
    }
    function darts(){
      const p={...Darts.start},b=Darts.board;
      let {vx,vy,speed}=velocity(560,850);
      let z=230,stuck=false,strike=0;
      save(p);if(speed)sound('throw');
      run(()=>{
        if(stuck){
          const u=time-strike;
          p.depth0=8*(1-Math.exp(-38*u));p.wobble0=.125*Math.sin(56*u)*Math.exp(-7*u);
          p.glow=Number.isFinite(impact)?Math.sin(Math.PI*unit(u/.58))**2:0;
          save(p);return u>.82;
        }
        vy+=220*dt;
        const h=speed?Math.min(dt,z/speed):dt;
        p.x0+=vx*h;p.y0+=vy*h;z=Math.max(0,z-speed*h);
        p.gap0=z;p.scale0=.64+.36*z/230;p.roll0+=speed*h/24;
        // The fins trail the direction of travel, including a downward miss.
        const heading=Math.atan2(vx,-vy);
        p.angle0+=Math.atan2(Math.sin(heading-p.angle0),Math.cos(heading-p.angle0))*
          (1-Math.exp(-12*dt));
        const d=Math.hypot(p.x0-b.x,p.y0-b.y);
        if(z<1e-6){
          if(d<=b.radius&&speed>120&&vy<0){
            stuck=true;strike=time;touch('board');
            if(d<=b.bull)win('thud');else{reason='outside-bull';sound('thud');}
            cues.push({time:time+.066,name:'quiver'});
          }else{reason='miss';save(p);return true;}
        }
        save(p);
        if(p.y0>500||p.x0<0||p.x0>340||p.y0<0){reason='outside';return true;}
      });
    }
    if(id==='01'||id==='03')slide(id==='03');
    else if(id==='02'||id==='05')throwBall(id==='02');
    else if(id==='09')darts();
    else{
      const options={dt,velocity,save,run,touch,sound,win,clock:()=>time,fail:r=>reason=r};
      if(id==='04')FloorPlay.bottle(options);else FloorPlay.pool(options);
    }
    // Keep the last pose on screen briefly. Misses have no success callback.
    const length=Math.max(.32,time+.2,Number.isFinite(impact)?impact+.33:0);
    return {frames,channels:Object.keys(frames[0]).filter(k=>k!=='t'),length,cues,contacts,
      impact,finish,success:Number.isFinite(impact),reason};
  }
  return {ids,launch};
})();
