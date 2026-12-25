'use strict';
const drawUSB=(()=>{
  const c=document.querySelector('#usb-view').getContext('2d');
  c.scale(2,2);
  c.lineJoin='round';
  const {plug,port}=USB, ink='#1b3349', k=.62;
  function rect(x,y,w,h,r,color,stroke=0) {
    c.beginPath();c.roundRect(x,y,w,h,r);
    c.fillStyle=color;c.fill();
    if(stroke) { c.lineWidth=stroke;c.strokeStyle=ink;c.stroke(); }
  }
  function socket(p) {
    rect(47,58,246,114,18,'#213e5725');
    rect(47,44,246,118,16,'#778da4',3);
    rect(47,42,246,67,15,'#b2c8db',3);
    rect(55,48,230,4,2,'#dbeefa');
    rect(102,70,136,13,6,ink);
    rect(106,73,128,7,4,p.tap>0?'#ffb95e':'#617b93');
    if(p.light>0) {
      c.save();c.globalAlpha=p.light;
      c.shadowBlur=12;c.shadowColor='#6cffe0';
      rect(106,73,128,7,4,'#59f2c5');c.restore();
    }
    for(const x of [74,266]) {
      rect(x-6,128,12,12,6,'#b7cbd8',1.5);
      rect(x-4,133,8,2,1,ink);
    }
    const w=port.width,h=port.thickness*k;
    rect(170-w/2-5,134-h/2-5,w+10,h+10,5,'#d7e1e9',2);
    rect(170-w/2,134-h/2,w,h,2,'#0d1f33');
    rect(134,134+port.tongueTop*k,72,(port.tongueBottom-port.tongueTop)*k,1,'#3888ed');
    for(const x of [145,160,175,190]) rect(x,129,5,2,0,'#ffd077');
  }
  function emblem() {
    c.strokeStyle='#fff9e7';c.lineWidth=3;
    c.beginPath();c.moveTo(0,18);c.lineTo(0,-16);
    c.moveTo(0,9);c.lineTo(-11,0);c.lineTo(-11,-6);
    c.moveTo(0,2);c.lineTo(11,-5);c.lineTo(11,-11);c.stroke();
    rect(-5,13,10,10,5,'#fff9e7');rect(8,-15,7,7,0,'#fff9e7');
    rect(-14,-11,7,7,4,'#fff9e7');
    c.beginPath();c.moveTo(-6,-14);c.lineTo(6,-14);c.lineTo(0,-24);c.fill();
  }
  function draw(p) {
    c.clearRect(0,0,340,500);
    socket(p);
    const sn=Math.sin(p.angle),cs=Math.cos(p.angle);
    const shaft=plug.length-p.depth;
    c.save();c.translate(p.x,p.y);
    const raised=document.querySelector('main').dataset.state==='held';
    const reach=USB.extent(p.angle);
    rect(-reach,shaft+14,reach*2,raised?104:97,13,'#1b365635');

    // Cross section (u,v) rotates about the longitudinal axis. Only the
    // exposed length is projected as the plug slides inside the housing.
    function section(y) {
      c.translate(0,y);c.transform(cs,k*sn,-sn,k*cs,0,0);
    }
    function prism(w,h,y,length,colors) {
      const corners=[[-w,-h],[w,-h],[w,h],[-w,h]];
      for(let i=0;i<4;i++) {
        const [u,v]=corners[i], [b,d]=corners[(i+1)%4];
        const x0=u*cs-v*sn, x1=b*cs-d*sn;
        if(x1>=x0-.001) continue;
        c.save();
        c.transform((x0-x1)/2,k*((u-b)*sn+(v-d)*cs)/2,0,1,
          (x0+x1)/2,y+k*((u+b)*sn+(v+d)*cs)/2);
        c.fillStyle=colors[i];c.fillRect(-1,0,2,length);
        c.restore();
      }
    }
    prism(11,11,shaft+76,41,[ink,ink,ink,ink]);
    for(let i=0;i<4;i++) prism(16,14,shaft+83+i*6,4,['#354b64','#253950','#354b64','#253950']);
    prism(plug.grip/2,plug.height/2,shaft,87,['#337c91','#15576d','#1998ac','#10566d']);
    c.save();section(shaft);
    rect(-52,-21,104,42,4,'#18758c',2);
    c.restore();
    if(Math.abs(cs)>.01) {
      c.save();c.translate(-21*sn*Math.sign(cs),shaft+21*k*Math.abs(cs)+43);
      c.transform(cs,k*sn,0,1,0,0);
      if(cs>0) emblem();
      else for(let i=-1;i<=1;i++) rect(-20,i*9-2,40,4,2,'#205d75');
      c.restore();
    }
    if(shaft>.001) {
      prism(39,14,0,shaft,['#a2afbd','#657885','#dae4ec','#768696']);
      c.save();
      c.translate(-14*sn*Math.sign(cs),14*k*Math.abs(cs));
      if(Math.abs(cs)>.01) {
        c.transform(cs,k*sn,0,1,0,0);
        rect(-34,0,6,shaft,0,'#ffffff80');
        if(cs>0) {
          const hole=Math.max(0,23-p.depth),end=Math.max(0,36-p.depth);
          if(end>hole) for(const x of [-24,9]) rect(x,hole,15,end-hole,1,ink);
        } else rect(-1,0,2,shaft,0,'#607386');
      }
      c.restore();
      c.save();section(0);
      c.globalAlpha=Math.min(1,shaft/10);
      rect(-39,-14,78,28,2,'#e7f2fb',2);
      rect(-36,-12,72,24,1,ink);
      rect(-35,1,70,11,1,'#338afa');
      for(const x of [-26,-11,5,20]) rect(x,1,6,5,0,'#ffdc8b');
      c.restore();
    }
    c.restore();
  }
  return draw;
})();
