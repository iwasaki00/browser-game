'use strict';
function drawLong({x,y,angle,camera,pad},elapsed=-1,world=null){
  const offset=world?Math.min(0,y-185)**2/(Math.max(0,185-y)+42):0;
  if(world){
    const z=Math.max(0,x-112);
    camera=z*z/(z+34)+24*Math.pow(x/world.goal,8);
  }
  const c=document.getElementById('launch').getContext('2d'),ink='#183d43',gold='#ffcb42';
  c.setTransform(2,0,0,2,0,0);
  c.lineJoin=c.lineCap='round';
  function fill(color,width=0){
    c.fillStyle=color;c.fill();
    if(width){c.strokeStyle=ink;c.lineWidth=width;c.stroke();}
  }
  function oval(x,y,w,h,color,line){
    c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);fill(color,line);
  }
  function box(x,y,w,h,r,color,line){
    c.beginPath();c.roundRect(x,y,w,h,r);fill(color,line);
  }
  function line(color,w,...points){
    c.beginPath();c.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
    c.lineWidth=w;c.strokeStyle=color;c.stroke();
  }
  const sky=c.createLinearGradient(0,0,0,400);
  sky.addColorStop(0,'#55c9e8');sky.addColorStop(.62,'#fff2bd');sky.addColorStop(1,'#ffb274');
  c.fillStyle=sky;c.fillRect(0,0,340,500);
  oval(270-camera*.048,156+offset*.12,46,46,'#fffbdd');
  c.save();c.translate(0,offset*.36);
  for(let i=0;i<7;i++){
    const a=60+i*170-camera*.27,b=128+i%3*44;
    oval(a,b,22,19,'#fffdf2');oval(a-21,b+6,14,11,'#fffdf2');
    box(a-40,b+4,81,14,7,'#fffdf2');
    line('#ffffff99',3,a+9,b+27,a+52,b+27);
  }
  c.restore();
  c.save();c.translate(0,offset*.82);
  for(let i=0;i<10;i++){
    const a=i*148-camera*.47;
    oval(a,369,113,100+Math.sin(i*4)*41,'#7ebebb');
    oval(a-42,384,101,73+28*Math.cos(i*3),'#408f92');
  }
  box(0,359,340,100,0,'#57c8ca');
  for(let i=0;i<25;i++){
    const a=i*74-camera*.72,b=371+i%3*9;
    line('#fffbce',3,a,b,a+19,b);
  }
  c.restore();
  c.save();c.translate(-camera,offset);
  const goal=world?.goal??LongShot.goal;
  box(-5,400,2100,102,0,'#e49256');
  box(-5,400,2100,15,0,'#9bcd63',2);
  for(let a=0;a<2100;a+=38){
    line('#ffd28c',5,a,433,a+14,433);
    line('#ca7149',5,a+20,467,a+32,467);
  }
  if(world?.route==='B')for(const {a,b,y:top} of ShotPhysics.decks){
    box(a,top,b-a,400-top,0,ink);
    box(a,top,b-a,5,0,gold);
    for(let i=a+9;i<b-9;i+=24)line('#ffffff88',2,i,top+8,i+6,top+8);
  }
  if(pad) {
    box(pad-44,222,88,22,8,ink);
    box(pad-41,231,82,11,4,gold);
    for(let i=-1;i<=1;i++)line(ink,3,pad+i*20-4,234,pad+i*20,238,pad+i*20+4,234);
  }
  if(world)c.translate(13,0);
  line(ink,5,goal+30,399,goal+30,306);
  c.beginPath();c.moveTo(goal+30,306);c.lineTo(goal-17,320);c.lineTo(goal+30,335);c.closePath();fill('#ff5948',2);
  oval(goal+30,305,5,5,gold,2);
  if(world){
    c.translate(-13,0);
    box(goal-30,400,60,36,0,'#173843');
  }else box(goal-18,399,36,38,[0,0,15,15],'#173843');
  line(ink,14,104,394,104,359,81,321);
  line('#ed9451',8,104,394,104,359,81,321);
  line(ink,13,104,359,127,321);
  line('#ed9451',7,104,359,127,321);
  const held=['ready','held'].includes(main.dataset.state);
  line('#74364b',5,81,321,held?x:104,held?y:322,127,321);
  if(main.dataset.state==='ready'){
    line('#fffdf5',4,83,342,48,370,50,357);
    line('#fffdf5',4,48,370,61,371);
  }
  const deck=world?.route==='B'&&ShotPhysics.decks.find(d=>x>=d.a&&x<=d.b);
  if(x<(world?goal-30:1677))oval(x,(deck?.y??400)-2,13,3,'#183d433b');
  if(elapsed>=0){
    c.save();c.globalAlpha=Math.max(0,1-elapsed/.68);
    for(let i=-2;i<=2;i++){
      const t=Math.min(1,elapsed*2);
      oval(goal+i*29*t,392-(82-Math.abs(i)*14)*t+35*t*t,4,4,i%2?gold:'#fff',1);
    }
    c.restore();
  }
  if(world)ShotDebug.overlay(c,world,x,y,elapsed);
  c.translate(x,y);c.rotate(angle);
  oval(0,0,11,11,'#ff593a',2);
  box(-10,-3,20,6,3,'#fff6d9');
  oval(0,0,4,4,gold,1.6);
  oval(-4,-6,2.7,1.8,'#fff');
  c.restore();
}
