'use strict';
const Cable=(()=>{
  const chance=.05, n=24, count=3*n+2, tail=24, span=112;
  const total=2*tail+3*span, turn=5.18;
  const knots=[2.25,2.55,2.12];
  const cos=[],sin=[];
  for(let i=0;i<=n;i++) {
    const a=2*Math.PI*i/n;
    cos.push((1-Math.cos(a))/(2*Math.PI));
    sin.push(Math.sin(a)/(2*Math.PI));
  }
  const smooth=x=>{const u=Math.max(0,Math.min(1,x));return u*u*(3-2*u);};
  // One open trochoid per loop. Scale by its polygonal arc length so
  // the two strands draw together without stretching the cord.
  function loopSize(k) {
    let length=0;
    for(let j=1;j<=n;j++) length+=Math.hypot(k*(cos[j]-cos[j-1]),1/n+k*(sin[j]-sin[j-1]));
    return span/length;
  }
  function shape(k,tilt,arc,x,y,weight) {
    const p={arc,tilt},h=k.map(loopSize);
    const height=2*tail+h[0]+h[1]+h[2];
    const c=Math.cos(tilt),s=Math.sin(tilt);
    let i=0;
    function add(a,b) {
      const f=weight+(1-weight)*smooth(i/count);
      // Bend only the fully straightened strand around a circular guide.
      if(arc>1e-6) {
        const r=total/arc,angle=b/r;
        a=r*((1+Math.cos(arc/2))/2-Math.cos(angle));
        b=r*Math.sin(angle);
      }
      p['x'+i]=170+c*a-s*b+x*f;
      p['y'+i]=250+s*a+c*b+y*f;
      i++;
    }
    let base=-height/2;
    add(0,base);
    base+=tail;
    add(0,base);
    for(let m=0;m<3;m++) {
      p['k'+m]=k[m];
      for(let j=1;j<=n;j++) add((m===1?-1:1)*h[m]*k[m]*cos[j],
        base+h[m]*(j/n+k[m]*sin[j]));
      base+=h[m];
    }
    add(0,height/2);
    return p;
  }
  const rest=(x=0,y=0)=>shape(knots,-.46,0,x,y,.64);
  function launch(vx,vy,drag={},random=Math.random,forced) {
    const x=drag.x||0,y=drag.y||0;
    if(Math.hypot(vx,vy)<15 && (x||y)) {vx=x*12;vy=y*12;}
    const v=Math.hypot(vx,vy),power=1-Math.exp(-v/950);
    const dx=v?vx/v:0,dy=v?vy/v:1;
    const route = forced ?? (random()<chance?'ring':dy<-.35?'tight':Math.abs(dx)>.6?'chain':'slide');
    const ring=route==='ring',tight=route==='tight',slide=route==='slide';
    const start=tight?1.26:.42,step=slide?.105:ring?.48:.74;
    const duration=(slide?2.17:1.75)-.42*power;
    const end=start+step*2+duration,impact=end+(ring?1.83:.4);
    const cues=[{time:0,name:'pull'}];
    // At the central pair of segments the projected tangent changes sign.
    const threshold=1/(n*sin[1]);
    const release=knots.map((k,m)=>{
      let lo=0,hi=1;
      for(let j=0;j<24;j++) {
        const mid=(lo+hi)/2;
        if(k*(1-smooth(mid))>threshold) lo=mid; else hi=mid;
      }
      return start+(2-m)*step+duration*hi;
    });
    for(const time of slide?[release[1]]:[...release].reverse()) cues.push({time,name:'slip'});
    cues.push({time:impact-.14,name:'tap'});
    function pose(t) {
      const squeeze=tight?smooth(t/.67)*(1-smooth((t-.67)/.59)):0;
      const k=knots.map((a,m)=>(a+1.52*squeeze)*(1-smooth((t-start-step*(2-m))/duration)));
      const u=smooth(t/end),pull=(1-Math.exp(-5*t))*(1-smooth((t-.32)/1.65))*(16+26*power);
      const tilt=(-.46+.18*dx*Math.sin(4*t)*(1-Math.exp(-3*t)))*(1-u);
      const arc=ring?turn*smooth((t-end)/(impact-end)):0;
      const p=shape(k,tilt,arc,x*(1-u)+dx*pull,y*(1-u)+dy*pull,.64+.36*smooth(t/.8));
      p.glow=ring?Math.sin(Math.PI*smooth((t-impact)/.66))**2:0;
      return p;
    }
    return {route,pose,release,cues,hit:0,duration:end,impact,length:impact+.68,
      finish:'tidy',keyTimes:[...release,...cues.map(c=>c.time),.67,start]};
  }
  return {launch,rest,start:{...rest(),glow:0},count,n,total,chance,turn};
})();
