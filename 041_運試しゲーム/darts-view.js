'use strict';
const drawDarts=(()=>{
  const canvas=document.querySelector('#dartboard');
  const c=canvas.getContext('2d');
  c.scale(2,2);
  c.lineJoin='round';
  const {board:b}=Darts, pi=Math.PI;
  const ink='#142738',ivory='#ffeac2',red='#dc4843',green='#198364';
  const numbers=[20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5];
  const colors=['#ff5936','#16d6d5','#ffcf39'];

  function disk(x,y,r,color) {
    c.beginPath();c.arc(x,y,r,0,2*pi);c.fillStyle=color;c.fill();
  }
  // Rasterise the stationary board only once.
  const background=document.createElement('canvas');
  background.width=canvas.width;
  background.height=canvas.height;
  const g=background.getContext('2d');
  g.scale(2,2);
  g.translate(b.x,b.y);
  g.fillStyle='#442b2570';
  g.beginPath();g.arc(0,7,b.radius+1,0,pi*2);g.fill();
  g.fillStyle=ink;g.beginPath();g.arc(0,0,b.radius,0,pi*2);g.fill();
  g.font='bold 14px Arial';g.textAlign='center';g.textBaseline='middle';
  for(let i=0;i<20;i++) {
    const angle=-pi/2+i*pi/10;
    for(const [outer,inner,band] of [[111,101,true],[101,70,false],[70,60,true],[60,24,false]]) {
      g.beginPath();
      g.arc(0,0,outer,angle-pi/20,angle+pi/20);
      g.arc(0,0,inner,angle+pi/20,angle-pi/20,true);
      g.closePath();
      g.fillStyle=band?(i%2?green:red):(i%2?ivory:'#202a32');g.fill();
      g.lineWidth=.85;g.strokeStyle='#bcb5a4';g.stroke();
    }
    g.fillStyle='#fff7e2';
    g.fillText(numbers[i],120*Math.cos(angle),120*Math.sin(angle));
  }
  for(const [r,color] of [[b.outer,green],[b.bull,red]]) {
    g.beginPath();g.arc(0,0,r,0,2*pi);g.fillStyle=color;g.fill();
    g.strokeStyle=ivory;g.lineWidth=1.25;g.stroke();
  }

  function polygon(points,color,edge=1.4) {
    c.beginPath();
    for(const [x,y] of points) c.lineTo(x,y);
    c.closePath();c.fillStyle=color;c.fill();
    if(edge) {c.strokeStyle=ink;c.lineWidth=edge;c.stroke();}
  }
  const steel=c.createLinearGradient(-8,0,8,0);
  for(const [t,color] of [[0,'#475867'],[.35,'#fcfeff'],[.6,'#b7cbd0'],[1,'#536679']]) {
    steel.addColorStop(t,color);
  }
  function dart(p,i) {
    if(!p['opacity'+i]) return;
    const x=p['x'+i],y=p['y'+i],angle=p['angle'+i]+p['wobble'+i];
    const scale=p['scale'+i],roll=p['roll'+i],depth=p['depth'+i];
    c.save();
    c.globalAlpha=p['opacity'+i];
    if(depth>0) disk(x,y,2.8,'#341b21');
    c.translate(x,y);c.rotate(angle);c.scale(scale,scale);
    c.shadowColor='#12223150';
    c.shadowOffsetX=3;c.shadowOffsetY=5+Math.min(11,p['gap'+i]*.05);
    c.shadowBlur=4;
    // The surface masks the buried section of the needle. The remainder
    // rotates around its fixed entry point as the shaft settles.
    polygon([[0,0],[2.6,31-depth],[-2.6,31-depth]],'#e8f1f7',1.8);
    c.translate(0,-depth);
    polygon([[-4,60],[4,60],[3,127],[-3,127]],steel,2);
    polygon([[-4,28],[4,28],[8,35],[7,65],[4,73],[-4,73],[-7,65],[-8,35]],steel,2);
    c.shadowColor='transparent';
    for(let j=0;j<7;j++) {
      c.fillStyle=j===3?colors[i]:ink;
      c.fillRect(-7,37+j*4,14,j===3?3:1.6);
    }
    c.fillStyle=colors[i];c.fillRect(-3,76,6,8);
    // Two intersecting fins, shown with different foreshortening as they roll.
    const fins=[Math.cos(roll),Math.sin(roll)];
    fins.sort((a,b)=>Math.abs(b)-Math.abs(a));
    for(const f of fins) {
      for(const side of [-1,1]) {
        const span=side*21*f;
        polygon([[0,93],[span,113],[span*.81,140],[0,132]],colors[i],2);
        polygon([[0,111],[span*.93,122],[span*.89,128],[0,117]],
          side>0?'#fff8d9':'#172d4870',0);
      }
    }
    c.restore();
  }

  return p=>{
    c.clearRect(0,0,340,500);
    c.drawImage(background,0,0,340,500);
    if(p.glow>0) {
      c.save();c.translate(b.x,b.y);
      c.globalAlpha=p.glow;
      c.strokeStyle='#ffe56a';c.lineWidth=2.5;
      c.beginPath();c.arc(0,0,b.outer+9*p.glow,0,2*pi);c.stroke();
      if(p.special) {
        for(let i=0;i<12;i++) {
          c.rotate(pi/6);
          c.beginPath();c.moveTo(0,37);c.lineTo(0,37+13*p.glow);c.stroke();
        }
      }
      c.restore();
    }
    for(let i=0;i<(p.special?3:1);i++) dart(p,i);
  };
})();
