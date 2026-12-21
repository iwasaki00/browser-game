'use strict';
const FeelView=(()=>{
  const {dt}=ShotPhysics;
  const modes={
    lead:{ahead:.25,lag:0,zoom:1},
    quick:{ahead:.14,lag:.035,zoom:1},
    soft:{ahead:.36,lag:.13,zoom:1},
    zoom:{ahead:.25,lag:0,zoom:1.32}
  };
  function compare(route,dx,dy,id){
    const p=LongShot.pull(dx,dy);
    return [ShotPhysics,Feel.candidate(route,id)].map((model,i)=>{
      const result=model.search(route,p);
      if(!result.shot?.success)throw Error((i?'候補'+id:'基準')+' は探索失敗。別の入力を試してください。');
      const shot=result.shot,s=ReviewData.read(route,shot,result);
      s.name=i?'候補'+id:'基準';
      s.geometry=shot.geometry;
      s.id=i?id:0;
      s.ms=result.physicsMs+result.searchMs;
      const bounces=s.events.filter(h=>h.kind.startsWith('deck')&&h.e>0);
      s.beats=bounces.map(h=>h.t);
      s.gaps=s.beats.slice(1).map((t,j)=>t-s.beats[j]);
      s.energy=s.frames[0].ke;
      s.beforeEnergy=s.events.find(h=>h.kind==='base').before;
      s.peakAcceleration=s.frames.reduce((v,f)=>f.collision||f.t>s.impact?v:Math.max(v,Math.hypot(f.ax,f.ay)),0);
      return s;
    });
  }
  function camera(track,type){
    const settings=modes[type];
    let view;
    if(!settings||type==='lead')view=ReviewData.camera(track,type);
    else{
      const {ahead,lag,zoom}=settings,frames=[],n=Math.round(ahead/dt);
      const blend=lag?1-Math.exp(-dt/lag):1;
      for(let i=0;i<track.frames.length;i++){
        const f=track.frames[i];
        let x=0,y=0;
        for(let j=0;j<=2*n;j++){
          const q=track.frames[Math.min(track.frames.length-1,i+j)];
          const w=(n+1-Math.abs(n-j))/(n+1)**2;
          x+=w*q.x;y+=w*q.y;
        }
        if(i){
          const prev=frames[i-1];
          x=prev.x+(x-prev.x)*blend;y=prev.y+(y-prev.y)*blend;
        }
        const u=Math.min(1,Math.max(0,1-(track.impact-f.t)/1.1));
        const z=1+(zoom-1)*u*u*(3-2*u);
        frames.push({x,y,t:f.t,z,sx:(f.x-x)*z,sy:(f.y-y)*z});
      }
      view={frames,channels:['x','y','z'],distance:0,screen:0,stops:0,peak:0};
    }
    let look=0,launch=0,count=0;
    for(let i=0;i<view.frames.length;i++){
      const p=view.frames[i],a=view.frames[i-1],b=view.frames[i-2],f=track.frames[i];
      if(f.t>track.impact)break;
      count++;look+=Math.hypot(f.x-p.x,f.y-p.y);
      if(!a)continue;
      const travel=Math.hypot(p.x-a.x,p.y-a.y);
      if(p.t<=.4)launch+=travel;
      if(!p.z)continue;
      view.distance+=travel;view.screen+=Math.hypot(p.sx-a.sx,p.sy-a.sy);
      if(b){
        const change=Math.hypot(p.x-2*a.x+b.x,p.y-2*a.y+b.y)/dt;
        view.peak=Math.max(view.peak,change);
        if(change>12)view.stops++;
      }
    }
    return {...view,launch,look:look/count,follow:view.distance/track.impact,
      lag:settings?.lag??0,zoom:settings?.zoom??view.scale};
  }
  function surface(c,a,b,y,grade,color,bottom=400){
    const end=y+grade*(b-a);
    c.fillStyle='#d9a065';c.beginPath();c.moveTo(a,y);c.lineTo(b,end);
    c.lineTo(b,bottom);c.lineTo(a,bottom);c.fill();
    c.fillStyle=color;c.beginPath();c.moveTo(a,y);c.lineTo(b,end);
    c.lineTo(b,end+6);c.lineTo(a,y+6);c.fill();
  }
  return {compare,camera,surface,modes};
})();
