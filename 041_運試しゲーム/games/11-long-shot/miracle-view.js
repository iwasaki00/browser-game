'use strict';
const MiracleView=(()=>{
  function read(route,result){
    const {shot}=result;
    const s=ReviewData.read(route,shot,result,Miracle.clearance);
    s.geometry=shot.geometry;s.name=route;s.result=result;
    s.land=shot.landing;s.edge=shot.edgeTime;
    return s;
  }
  function camera(s,mode='M'){
    if(mode!=='M')return CinemaView.camera(s,mode);
    const launch=CinemaView.camera(s,'B');
    const end=CinemaView.camera({...s,route:'C'},'C');
    const beats=s.events.filter(h=>h.kind.startsWith('deck'));
    const frames=launch.frames.map((p,i)=>{
      const {t}=p;
      if(t>3)return end.frames[i];
      return p;
    });
    for(const p of frames){
      for(const hit of beats){
        const u=(p.t-hit.t)/.58;
        p.z-=.12*Math.exp(-u*u);
      }
    }
    return {frames,channels:launch.channels};
  }
  function cues(s){
    const events=[{t:0,name:'throw'}];
    for(const h of s.events){
      if(h.j>5&&h.t<s.impact-.1&&h.t-events.at(-1).t>.15)
        events.push({t:h.t,name:h.kind.startsWith('deck')?'rail':'ground'});
    }
    events.push({t:s.impact,name:'bull1'});
    return events;
  }
  function render(canvas,s,view,time){
    const pos=CinemaView.render(canvas,s,view,time);
    const c=canvas.getContext('2d');
    const elapsed=time-s.impact;
    if(elapsed>=0&&elapsed<.65){
      c.save();c.globalAlpha=1-elapsed/.65;c.lineWidth=2;c.strokeStyle='#fff5ae';
      for(let i=0;i<8;i++){
        const a=Math.PI*i/4,r=20+elapsed*46;
        c.beginPath();c.moveTo(pos.sx+r*Math.cos(a),pos.sy+r*Math.sin(a));
        c.lineTo(pos.sx+(r+8)*Math.cos(a),pos.sy+(r+8)*Math.sin(a));c.stroke();
      }
      c.restore();
    }
    return pos;
  }
  return {read,camera,cues,render};
})();
