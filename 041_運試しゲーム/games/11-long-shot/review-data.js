'use strict';
// Read-only adapter. No changes to the release models, tapes or counters.
const ReviewData=(()=>{
  const {dt,g,k,I,R}=ShotPhysics, speed=f=>Math.hypot(f.vx,f.vy);
  const kinetic=f=>(speed(f)**2+I*f.w**2)/2;
  const xy=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const format=(v,n=2)=>v==null?'—':v.toFixed(n);
  const titles={floor:'床',pad:'反射板',deck1:'反射台1',deck2:'反射台2',base:'底',wall:'内壁',lip:'縁'};
  function oldVelocity(m,t,side){
    const h=.00001,p=m.pose(t),q=m.pose(t+side*h);
    return {vx:(q.x-p.x)/(side*h),vy:(q.y-p.y)/(side*h),w:(q.angle-p.angle)/(side*h)};
  }
  function oldHits(m){
    return [...m.cues.slice(1).map(c=>c.time),m.impact].map((t,i)=>{
      const {x,y}=m.pose(t),a=oldVelocity(m,t,-1),b=oldVelocity(m,t,1);
      const kind=t===m.impact?'base':i===1?'pad':'floor';
      return {kind,t,x,y:y+(kind==='pad'?-R:R),ux:a.vx,uy:a.vy,spin:a.w,...b,
        before:kinetic(a),after:kinetic(b)};
    });
  }
  function pair(route,dx=-48,dy=32){
    const p=LongShot.pull(dx,dy),old=LongShot.launch(route,p),result=ShotPhysics.search(route,p);
    if(!result.shot)throw Error('NEW が探索に失敗しました。入力を変更してください。');
    return [read(route,old,null),read(route,result.shot,result)];
  }
  function read(route,m,result,clearance){
    const physical=!!result,goal=m.goal??LongShot.goal,width=m.geometry?.width??(physical?30:18);
    const tape=physical?{frames:m.frames,channels:['x','y','angle']}:Replay.record(m);
    const hits=physical?m.hits.filter(h=>h.j>1):oldHits(m);
    const steps=new Map();
    if(physical)for(const h of m.hits){
      if(!steps.has(h.step))steps.set(h.step,[]);
      steps.get(h.step).push(h);
    }
    const frames=[],warnings={force:0,jump:0,spin:0,reflection:0,penetration:0,gain:0,terminal:0};
    const events=hits.map(h=>({...h,title:titles[h.kind]||h.kind}));
    const metrics={path:0,airPath:0,height:0,horizontal:0,air:0,contacts:hits.length,
      max:0,min:Infinity,stall:0,before:0,arrival:m.impact};
    const start=tape.frames[0];
    let drag=0,apex=0,cursor=0;
    const count=Math.ceil(m.length/dt);
    for(let i=0;i<=count;i++){
      const t=Math.min(i*dt,m.length),prev=frames.at(-1);
      while(cursor<tape.frames.length-1&&tape.frames[cursor].t<t-1e-10)cursor++;
      const f=physical?{...tape.frames[cursor]}:
        {...m.pose(t),t,...oldVelocity(m,t,1)};
      const contacts=steps.get(i)||[];
      if(physical&&prev){
        drag+=kinetic(prev)*(1-(1-k*dt)**2);
      }
      f.drag=physical?drag:null;
      f.speed=speed(f);f.ke=kinetic(f);f.pe=g*(424-f.y);
      f.collision=physical?contacts.some(h=>h.j>1):hits.some(h=>h.t>t-dt&&h.t<=t+1e-9);
      f.support=physical?contacts.length>0:route==='C'&&t>=hits[0].t&&t<=m.flight+.64*.88;
      if(prev){
        const h=t-prev.t;
        f.ax=(f.vx-prev.vx)/h;f.ay=(f.vy-prev.vy)/h;
        const dv=Math.hypot(f.vx-prev.vx,f.vy-prev.vy);
        const dw=Math.abs(f.w-prev.w);
        // Separate finite collision impulses from sustained acceleration.
        if(!f.collision&&!f.support&&t<m.impact){
          if(dv>5)warnings.jump++;
          if(dw>.35)warnings.spin++;
          if(f.vy<-.5&&prev.vy>.5||f.vx<-.5&&prev.vx>.5)warnings.reflection++;
          const residual=Math.hypot(f.ax+k*prev.vx,f.ay-g+k*prev.vy);
          if(residual>(physical?.0001:5)){
            warnings.force++;
            if(t>m.impact-.3)warnings.terminal++;
          }
        }
        if(t<=m.impact+1e-9){
          const dist=xy(f,prev);
          metrics.path+=dist;
          if(!f.support||f.collision){metrics.air+=h;metrics.airPath+=dist;}
          if(f.speed<10)metrics.stall+=h;
          metrics.before=f.speed;
        }
      }else{f.ax=-k*f.vx;f.ay=g-k*f.vy;}
      if(t<=m.impact){
        if(388-f.y>metrics.height){metrics.height=388-f.y;apex=t;}
        metrics.horizontal=Math.max(metrics.horizontal,f.x-start.x);
        metrics.max=Math.max(metrics.max,f.speed);metrics.min=Math.min(metrics.min,f.speed);
      }
      let depth=Math.min(424-f.y,Math.hypot(Math.max(0,width-Math.abs(f.x-goal)),Math.max(0,400-f.y))-R);
      if(route==='B'){
        const decks=physical?ShotPhysics.decks:[{a:f.pad-44,b:f.pad+44,y:222,bottom:244}];
        for(const d of decks)depth=Math.min(depth,Math.hypot(Math.max(d.a-f.x,0,f.x-d.b),
          Math.max(d.y-f.y,0,f.y-(d.bottom??400)))-R);
      }
      if(m.geometry)depth=(clearance||Feel.clearance)(f,m.geometry);
      if(depth<-.001)warnings.penetration++;
      frames.push(f);
    }
    if(!physical){frames[0].ax=frames[1].ax;frames[0].ay=frames[1].ay;}
    for(const h of (physical?m.hits:hits))if(h.after>h.before+.001)warnings.gain++;
    const base=hits.find(h=>h.kind==='base');
    if(base)metrics.before=Math.hypot(base.ux,base.uy);
    const at=Replay.sample(tape,m.impact),last=frames[Math.floor(m.impact/dt)];
    metrics.path+=xy(at,last);
    metrics.air+=m.impact-last.t;
    metrics.airPath+=xy(at,last);
    metrics.horizontal=Math.max(metrics.horizontal,at.x-start.x);
    const velocity=physical?result.raw:frames[0];
    return {name:physical?'NEW':'OLD',route,goal,width,frames,tape,events,metrics,warnings,apex,
      initial:speed(velocity),delta:frames[0].speed-speed(velocity),degrees:result?.delta.degrees??0,
      pad:start.pad,impact:m.impact,length:m.length};
  }
  function camera(track,type){
    const {frames,impact}=track;
    const scale=type==='fixed'?.32:1;
    const views=[];
    let distance=0,screen=0,peak=0,stops=0;
    for(let i=0;i<frames.length;i++){
      const f=frames[i];
      let x=950,y=132;
      if(type==='center'){x=f.x;y=f.y;}
      if(type==='lead'){
        // Triangular smoothing of the recorded future view, independent of display FPS.
        x=0;y=0;
        for(let j=0;j<=60;j++){
          const q=frames[Math.min(frames.length-1,i+j)],weight=(31-Math.abs(30-j))/961;
          x+=q.x*weight;y+=q.y*weight;
        }
      }
      const v={t:f.t,x,y,sx:(f.x-x)*scale,sy:(f.y-y)*scale};
      const a=views[i-1],b=views[i-2];
      if(a&&f.t<=impact){
        distance+=xy(a,v);screen+=Math.hypot(v.sx-a.sx,v.sy-a.sy);
        if(b){
          const change=Math.hypot(x-2*a.x+b.x,y-2*a.y+b.y)/dt;
          peak=Math.max(peak,change);
          if(change>12)stops++;
        }
      }
      views.push(v);
    }
    return {frames:views,channels:['x','y'],scale,distance,screen,peak,stops};
  }
  return {pair,camera,format,read};
})();
