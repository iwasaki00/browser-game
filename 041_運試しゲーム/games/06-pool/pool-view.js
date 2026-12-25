'use strict';
const drawPool = (() => {
  const c=document.querySelector('#table').getContext('2d');
  c.scale(2,2);
  const {pockets,r}=Pool;
  const felt=c.createRadialGradient(150,215,5,170,250,305);
  felt.addColorStop(0,'#219969');
  felt.addColorStop(1,'#086047');
  function circle(x,y,size,fill) {
    c.beginPath();
    c.arc(x,y,size,0,Math.PI*2);
    c.fillStyle=fill;
    c.fill();
  }
  function rail(x,y,w,angle) {
    c.save();
    c.translate(x,y);
    c.rotate(angle);
    c.fillStyle='#0f4f3f';
    c.beginPath();
    c.moveTo(-10,-12);c.lineTo(w+10,-12);c.lineTo(w,0);c.lineTo(0,0);
    c.closePath();c.fill();
    c.fillStyle='#3ab381';
    c.fillRect(0,-2,w,2);
    c.restore();
  }
  function table() {
    c.fillStyle='#925531';
    c.beginPath();c.roundRect(0,0,340,500,19);c.fill();
    c.strokeStyle='#bd8150';c.lineWidth=2;
    c.stroke();
    c.fillStyle=felt;
    c.fillRect(10,10,320,480);
    rail(55,22,230,0);
    rail(285,478,230,Math.PI);
    for (const [a,b] of [[65,229],[271,435]]) {
      rail(22,b,b-a,-Math.PI/2);
      rail(318,a,b-a,Math.PI/2);
    }
    for(const x of [5,335]) for(const y of [79,136,193,307,364,421]) circle(x,y,2,'#ffdf94');
    for(const x of [96,170,244]) for(const y of [5,495]) circle(x,y,2,'#ffdf94');
    for(const [x,y] of pockets) {
      circle(x,y,20,'#432d21');
      circle(x,y,17,'#11191a');
      circle(x,y+3,13,'#070d10');
    }
    c.strokeStyle='#e4ffe932';
    c.lineWidth=1;
    c.beginPath();
    c.moveTo(23,355);c.lineTo(317,355);
    c.moveTo(232,355);c.arc(170,355,62,0,Math.PI);
    c.stroke();
  }
  const paint=['#fffcf3','#ffc524','#2373df','#ed4544'];
  const shade=['#b4bbb7','#ae5b0b','#12327c','#82192c'];
  function sphere(id,x,y,angle,sink) {
    if (sink>=1) return;
    c.save();
    c.translate(x,y+sink*3);
    c.scale(1-sink,1-sink);
    c.globalAlpha=1-sink;
    circle(.8,2.7,r,'#05191f66');
    const shine=c.createRadialGradient(-6,-7,0,0,0,r);
    shine.addColorStop(0,'#fffdea');
    shine.addColorStop(.32,paint[id]);
    shine.addColorStop(.68,paint[id]);
    shine.addColorStop(1,shade[id]);
    circle(0,0,r,shine);
    c.save();
    c.rotate(angle*.42);
    if (id) {
      c.translate(2*Math.sin(angle),0);
      circle(0,0,8.3,'#fffdf0');
      c.fillStyle='#142b39';
      c.font='bold 13px Arial';
      c.textAlign='center';
      c.fillText(String(id),0,4.6);
    } else {
      circle(7*Math.sin(angle),5,1.9,'#bb413c');
    }
    c.restore();
    circle(-6,-8,2.5,'#ffffffcf');
    c.restore();
  }
  return p => {
    table();
    if (document.querySelector('main').dataset.state==='held') {
      circle(p.x0,p.y0,22,'#ffffff49');
    }
    for(let i=0;i<4;i++) {
      const x=p['x'+i],y=p['y'+i],sink=p['sink'+i];
      sphere(i,x,y,p['a'+i],sink);
      if (sink>0 && p.flash>0) {
        c.save();
        c.globalAlpha=p.flash;
        c.beginPath();c.arc(x,y,19+6*p.flash,0,Math.PI*2);
        c.strokeStyle='#ffdc6d';c.lineWidth=3;c.stroke();
        c.restore();
      }
    }
  };
})();
