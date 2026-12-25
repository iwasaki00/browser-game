'use strict';
const drawHoops = (() => {
  const c = document.querySelector('#court').getContext('2d');
  c.scale(2,2);
  const {hoop:h,netLength} = Hoops;
  const ink = '#122e45';
  const sky = c.createLinearGradient(0,0,0,327);
  sky.addColorStop(0,'#173859');
  sky.addColorStop(1,'#5089b7');
  const leather = c.createRadialGradient(-11,-15,3,0,0,32);
  leather.addColorStop(0,'#ffb458');
  leather.addColorStop(.63,'#ff792a');
  leather.addColorStop(1,'#ca401d');
  function stroke(color,width) {
    c.strokeStyle=color;
    c.lineWidth=width;
    c.stroke();
  }
  function court() {
    c.fillStyle=sky;
    c.fillRect(0,0,340,500);
    for (let x=10;x<340;x+=16) {
      c.fillStyle='#ffffff27';
      c.fillRect(x,32,8,4);
      c.fillRect(x,294,8,4);
    }
    for (let y=315;y<500;y+=23) {
      c.fillStyle=(y-315)%46 ? '#f1ad72' : '#f6bc83';
      c.fillRect(0,y,340,23);
    }
    c.fillStyle='#ce684c';
    c.beginPath();
    c.moveTo(106,315);c.lineTo(234,315);c.lineTo(275,403);c.lineTo(65,403);
    c.closePath();c.fill();stroke('#fff3d7',3);
    c.beginPath();c.ellipse(170,403,105,38,0,0,Math.PI);stroke('#fff3d7',3);
    c.fillStyle='#e5f5fc';
    c.beginPath();c.roundRect(57,57,226,119,10);c.fill();stroke(ink,6);
    c.strokeStyle='#fb6940';c.lineWidth=5;
    c.strokeRect(120,93,100,67);
    c.fillStyle='#f65330';c.fillRect(151,150,38,13);
  }
  function rim(front) {
    c.beginPath();
    c.ellipse(h.x,h.y,h.r,h.ry,0,0,Math.PI,!front);
    stroke('#802718',2*h.tube);
    stroke('#ff6339',4);
  }
  function net(front,p) {
    const side = front ? 1 : -1;
    const length = netLength+22*p.net;
    c.beginPath();
    for (let i=0;i<=10;i++) {
      for (const dir of [-1,1]) {
        for (let j=0;j<=5;j++) {
          const t=j/5;
          const phi=Math.PI*(i+dir*j*.64)/10;
          const radius=50-30*t+5*p.net*t;
          const x=h.x+Math.cos(phi)*radius+9*p.sway*t;
          const y=h.y+length*t+side*Math.abs(Math.sin(phi))*(h.ry-8*t);
          if (!j) c.moveTo(x,y); else c.lineTo(x,y);
        }
      }
    }
    stroke(front?'#fffdf4':'#a7c9dd',front?1.65:1.2);
  }
  function ball(p) {
    c.save();
    c.translate(p.x,p.y);
    c.scale(p.r/32,p.r/32);
    c.beginPath();c.arc(0,0,30.75,0,Math.PI*2);
    c.fillStyle=leather;c.fill();stroke('#281f23',2.5);c.clip();
    c.rotate(p.angle);
    c.beginPath();
    c.moveTo(-32,-6);c.quadraticCurveTo(0,2,32,-6);
    c.moveTo(6,-32);c.quadraticCurveTo(-8,0,6,32);
    c.moveTo(-25,-23);c.bezierCurveTo(-5,-12,-7,13,-25,23);
    c.moveTo(25,-23);c.bezierCurveTo(9,-12,10,13,25,23);
    stroke('#282024',2.4);
    c.fillStyle='#ffe5a9';
    c.fillRect(4,-16,7,3);
    c.restore();
  }
  return p => {
    court();
    c.fillStyle='#64271750';
    c.beginPath();c.ellipse(p.x,Math.max(423,p.y+p.r),p.r*.89,5,0,0,Math.PI*2);c.fill();
    net(false,p);rim(false);
    // On the way up the ball is in front of the entire goal.
    const foreground=p.z>h.r;
    if (!foreground) ball(p);
    net(true,p);rim(true);
    if (foreground) ball(p);
    if (p.flash>0) {
      c.save();c.globalAlpha=p.flash;
      c.beginPath();
      for (const side of [-1,1]) for (const y of [-1,0,1]) {
        c.moveTo(170+side*64,175+y*13);
        c.lineTo(170+side*75,175+y*18);
      }
      stroke('#ffec81',3);c.restore();
    }
    if (p.clock<=3 && p.clock>-.32) {
      c.fillStyle='#132637';c.fillRect(133,9,74,37);
      c.fillStyle='#ff8e56';c.font='bold 26px monospace';c.textAlign='center';
      c.fillText((Math.max(0,Math.ceil(p.clock*10))/10).toFixed(1),170,37);
    }
  };
})();
