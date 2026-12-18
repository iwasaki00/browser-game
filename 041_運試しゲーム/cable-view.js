'use strict';
const CableView=(()=>{
  const canvas=document.querySelector('#cord'),c=canvas.getContext('2d');
  const grip=document.querySelector('#plug'),N=Cable.count;
  const ink='#173848',blue='#19b9ae',yellow='#ffbb42';
  c.scale(2,2);
  c.lineJoin=c.lineCap='round';
  function stroke(color,w) {c.lineWidth=w;c.strokeStyle=color;c.stroke();}
  function box(x,y,w,h,r,color) {
    c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill();stroke(ink,2);
  }
  function bud(side) {
    c.save();c.scale(side,1);
    c.beginPath();c.moveTo(0,0);c.bezierCurveTo(0,-12,15,-8,15,-23);
    stroke(ink,5);stroke(blue,2);
    c.translate(15,-23);c.rotate(.31);
    box(-4,-10,8,13,3,'#fff9df');
    box(-7,-17,15,14,6,'#fff9df');
    box(5,-16,6,11,3,blue);
    box(-3,-12,3,3,1,ink);
    c.restore();
  }
  function draw(p) {
    c.clearRect(0,0,340,500);
    const X=i=>p['x'+i],Y=i=>p['y'+i];
    function path(first,last) {
      c.beginPath();
      if(first===0)c.moveTo(X(0),Y(0));
      else c.moveTo((X(first-1)+X(first))/2,(Y(first-1)+Y(first))/2);
      for(let i=Math.max(1,first);i<Math.min(N,last);i++)
        c.quadraticCurveTo(X(i),Y(i),(X(i)+X(i+1))/2,(Y(i)+Y(i+1))/2);
      if(last===N)c.lineTo(X(N),Y(N));
    }
    path(0,N);
    if(p.glow) stroke('rgba(255,196,54,'+p.glow*.55+')',16);
    c.save();c.translate(1,4);path(0,N);stroke('#11374b28',10);c.restore();
    // Paint from the earbuds to the plug. The later half of each loop
    // stays on top throughout contraction, including slow replay.
    const paint=()=>{
      stroke(ink,8);stroke(blue,4.6);stroke('#91f2db',1.3);
    };
    path(0,N);paint();
    c.save();c.lineCap='butt';
    for(let j=0;j<3;j++) {
      const mid=1+j*Cable.n+Cable.n/2;
      path(mid,mid+Cable.n/2);
      paint();
    }
    c.restore();
    c.save();c.translate(X(0),Y(0));c.rotate(p.tilt+p.arc/2);
    bud(-1);bud(1);box(-5,-5,10,10,4,yellow);c.restore();
    c.save();c.translate(X(N),Y(N));c.rotate(p.tilt-p.arc/2);
    if(main.dataset.state==='ready'||main.dataset.state==='held') {
      c.beginPath();c.arc(0,19,34,0,2*Math.PI);
      c.fillStyle='#fff6';c.fill();c.setLineDash([4,6]);stroke('#24706999',2);c.setLineDash([]);
    }
    box(-4,20,8,19,2,'#ffd579');
    box(-7,-2,14,10,3,ink);
    box(-10,4,20,20,5,yellow);
    c.beginPath();
    for(const y of [11,16,29,34]) {const w=y<20?5:3;c.moveTo(-w,y);c.lineTo(w,y);}
    stroke(ink,2);c.restore();
  }
  let drag;
  function pick(e) {
    drag={x:0,y:0,left:e.clientX,top:e.clientY,scale:340/canvas.getBoundingClientRect().width,id:e.pointerId};
    return drag;
  }
  grip.addEventListener('pointermove',e=>{
    if(main.dataset.state!=='held'||drag?.id!==e.pointerId)return;
    const x=(e.clientX-drag.left)*drag.scale,y=(e.clientY-drag.top)*drag.scale;
    const f=1/Math.sqrt(1+(x*x+y*y)/2025);
    drag.x=x*f;drag.y=y*f;
    draw(Cable.rest(drag.x,drag.y));
  });
  return {draw,pick};
})();
