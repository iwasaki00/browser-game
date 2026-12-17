'use strict';
const drawBottle = (() => {
  const canvas = document.querySelector('#bottle-view');
  const c = canvas.getContext('2d');
  const {floor, outline, support} = Bottle;
  c.scale(2,2);
  const shell = new Path2D();
  for (const [x,y] of outline) shell.lineTo(x,y);
  shell.closePath();
  const glass = c.createLinearGradient(-23,0,23,0);
  for (const [at,color] of [[0,'#5ab5d47a'],[.22,'#ffffffed'],[.55,'#f6ffff77'],[1,'#75bdd9bb']]) {
    glass.addColorStop(at,color);
  }
  // Project the interior onto gravity, retaining the lowest quarter.
  // Cache the level by orientation so replay only needs angle and slosh.
  const levels = [];
  for (let i=0;i<=180;i++) {
    const a = i*Math.PI/180, points = [];
    for (let y=-58;y<=50;y+=3) {
      const width = y<-48 ? 8 : Math.min(20,8+(y+48)*.8);
      for (let x=-width;x<=width;x+=3) points.push(x*Math.sin(a)+y*Math.cos(a));
    }
    points.sort((a,b)=>a-b);
    levels.push(points[Math.floor(points.length*.76)]);
  }

  function drawWater(angle,water) {
    const a = angle-water;
    const index = Math.acos(Math.cos(a))*180/Math.PI;
    const i = Math.floor(index);
    const h = levels[i]+(levels[Math.min(i+1,180)]-levels[i])*(index-i);
    c.save();
    c.rotate(-a);
    c.fillStyle = '#36b7efbd';
    c.fillRect(-86,h,172,110);
    c.fillStyle = '#e1fcff';
    c.fillRect(-86,h,172,2);
    c.restore();
  }

  return ({x,y,angle,scale,water,star}) => {
    c.clearRect(0,0,340,500);
    // Constrain sub-frame interpolation at the contact plane.
    const limit = floor-support(angle,scale);
    if (limit-y<.02) y=limit;
    const gap = limit-y;
    c.fillStyle = 'rgba(47,79,95,'+(.09+.2*Math.exp(-gap/45))+')';
    c.beginPath();
    c.ellipse(x,floor+2,26+gap*.06,4,0,0,Math.PI*2);
    c.fill();
    c.save();
    c.translate(x,y);
    c.rotate(angle);
    c.scale(1,scale);
    c.clip(shell);
    c.fillStyle = glass;
    c.fillRect(-24,-75,48,130);
    drawWater(angle,water);
    c.fillStyle = '#ffffff9c';
    c.fillRect(-17,-34,4,78);
    c.fillRect(15,-32,2,75);
    c.fillStyle = '#2f89a669';
    for (const line of [-30,-25,24,30,36,45]) c.fillRect(-23,line,46,1.6);
    c.fillStyle = '#123f615e';
    c.fillRect(-23,47,46,6);
    c.fillStyle = '#147ca0';
    c.fillRect(-24,-19,48,36);
    c.fillStyle = '#1eacbf';
    c.beginPath();
    c.moveTo(-24,3);
    c.quadraticCurveTo(-8,-9,24,3);
    c.lineTo(24,17);
    c.lineTo(-24,17);
    c.fill();
    c.fillStyle = 'white';
    c.textAlign = 'center';
    c.font = 'bold 10px Arial';
    c.fillText('AQUA',0,8);
    c.beginPath();
    c.moveTo(0,-16);
    c.bezierCurveTo(-13,-2,13,-2,0,-16);
    c.fill();
    c.fillStyle = '#ff7149';
    c.fillRect(-14,-75,28,14);
    c.fillRect(-12,-59,24,3);
    c.fillStyle = '#ad3f28';
    c.fillRect(-14,-64,28,3);
    for (let i=-10;i<=10;i+=4) c.fillRect(i,-73,1.6,8);
    c.strokeStyle = '#183d43';
    c.lineWidth = 4;
    c.stroke(shell);
    c.restore();

    if (star>0) {
      c.save();
      c.globalAlpha = star;
      c.fillStyle = '#e68c17';
      for (const sign of [-1,1]) {
        const sx = x+sign*(34+star*10), sy = floor-24-star*20+sign*9;
        c.beginPath();
        c.moveTo(sx,sy-11);
        c.lineTo(sx+3,sy-3);
        c.lineTo(sx+9,sy);
        c.lineTo(sx+3,sy+3);
        c.lineTo(sx,sy+11);
        c.lineTo(sx-3,sy+3);
        c.lineTo(sx-9,sy);
        c.lineTo(sx-3,sy-3);
        c.fill();
      }
      c.restore();
    }
  };
})();
