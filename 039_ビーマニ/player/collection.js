// One deterministic bag per ten slots. Replaying or seeking never consumes random numbers.
export const names = ['RETRO TUNNEL','DANCING ROBOT','NEON CITY','VINYL SPIN','PIXEL MONSTERS',
  'AUDIO SPECTRUM','SPACE DRIVE','GEOMETRIC FLOW','RHYTHM DANCERS','DIGITAL GLITCH'];

export function sequence(seed) {
  const order=[];
  function random(n) {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    return Math.floor(seed/4294967296*n);
  }
  return slot=>{
    while(order.length<=slot){
      const bag=names.map((_,i)=>i);
      for(let i=bag.length-1;i>0;i--){
        const j=random(i+1);
        [bag[i],bag[j]]=[bag[j],bag[i]];
      }
      if(order.at(-1)===bag[0]) [bag[0],bag[1]]=[bag[1],bag[0]];
      order.push(...bag);
    }
    return order[slot];
  };
}

export function slotAt(seconds,bpm,beats=16){
  const valid=Number.isFinite(bpm) && bpm>=20 && bpm<=400;
  return Math.floor(Math.max(0,seconds)/(valid ? beats*60/bpm : 8));
}

const cyan='#64f6ff', ice='#edfaff', gold='#ffac53', pink='#ff719b', ink='#091331';
const {sin,cos,PI,abs}=Math;
const tau=2*PI;
function line(c,color,width,...points){
  c.beginPath();
  c.strokeStyle=color;
  c.lineWidth=width;
  c.moveTo(points[0],points[1]);
  for(let i=2;i<points.length;i+=2) c.lineTo(points[i],points[i+1]);
  c.stroke();
}
function dot(c,color,x,y,r){
  c.fillStyle=color;
  c.beginPath(); c.arc(x,y,r,0,tau); c.fill();
}
function box(c,color,x,y,w,h){
  c.fillStyle=color;c.fillRect(x,y,w,h);
}

const scenes=[
  function tunnel(c,w,t,r){
    c.rotate(.2*sin(t*.4)+r*.22);
    for(let i=0;i<15;i++){
      const a=18*Math.pow(1.29,i+t%1);
      c.rotate(.056);
      c.strokeStyle=i%4===0?gold:cyan;
      c.lineWidth=1+a/70;
      c.strokeRect(-a*1.65,-a,a*3.3,2*a);
    }
  },
  function robot(c,w,t,r,miss){
    for(let i=-8;i<=8;i++) {
      const h=55+40*sin(i+t*PI);
      box(c,'#143759',i*60-22,107-h,44,h);
      box(c,i%2?cyan:gold,i*60-22,102-h,44,4);
    }
    const swing=sin(t*PI);
    c.translate(18*swing,-12*abs(swing)-23*r);c.rotate(.13*swing+.5*r);
    c.lineCap='round';
    for(const d of [-1,1]){
      line(c,ice,17,d*23,42,d*39,67,d*35,91);
      line(c,cyan,24,d*35,91,d*49,91);
      const y=-12+d*swing*40-r*62;
      line(c,ice,14,32*d,0,69*d,23,94*d,y);
      dot(c,gold,94*d,y,15);
    }
    box(c,cyan,-41,-12,82,63);box(c,ink,-28,0,56,30);
    for(let i=0;i<5;i++) box(c,gold,i*10-22,24,6,-(12+7*sin(i+t*PI)));
    box(c,ice,-56,-79,112,61);box(c,ink,-48,-69,96,39);
    for(const x of [-23,23]) dot(c,miss?pink:cyan,x,-50,7+6*r);
    line(c,cyan,5,0,-79,0,-93);dot(c,gold,0,-96,8);
  },
  function city(c,w,t,r){
    dot(c,gold,74,-12,87);
    for(let i=0;i<7;i++) box(c,'#352348',-18,i*12-8,185,2+i);
    for(let k=0;k<2;k++){
      const dx=t*(k?26:10);
      for(let i=Math.floor((dx-w/2)/48);i<=(dx+w/2)/48;i++){
        const x=i*48-dx,y=12+43*sin(i*33+k)+k*39;
        box(c,k?'#0b1730':'#334278',x,y,47,140);
        box(c,i%3?cyan:pink,x,y,45,3);
        for(let j=8;j<92-y;j+=13) box(c,i%2?gold:cyan,x+7,y+j,17,4);
      }
    }
    box(c,ink,-w/2,94,w,26);
    line(c,r?pink:cyan,4,-w/2,99,w/2,99);
    box(c,ice,(t*270+w/2)%w-w/2,109,98,4);
  },
  function vinyl(c,w,t,r){
    for(const d of [-1,1]) for(let i=0;i<12;i++){
      const h=20+34*(1+sin(i+t*3));
      box(c,i%4?cyan:gold,d*(160+17*i),-h/2,8,h);
    }
    dot(c,cyan,0,0,112);dot(c,'#070b19',0,0,108);
    for(let i=46;i<108;i+=6){
      c.beginPath();c.arc(0,0,i,0,tau);c.strokeStyle='#32425d';c.lineWidth=2;c.stroke();
    }
    dot(c,gold,0,0,41);dot(c,ink,0,0,7);
    const a=t*2-r*2;
    dot(c,ice,28*cos(a),28*sin(a),7);
    line(c,pink,7,84*cos(a),84*sin(a),103*cos(a),103*sin(a));
    line(c,ice,9,141,-81,125,14-r*36,70,55-r*88);dot(c,gold,141,-81,15);
  },
  function pixels(c,w,t,r,miss){
    const sprite=['001000100','000101000','011111110','110111011','111111111','101000101','001111100'];
    for(let i=-2;i<=2;i++){
      c.save();
      const a=t*PI+i;
      c.translate(i*156+sin(a)*14+r*27,23-38*abs(sin(a)));
      c.rotate(r*(miss?1.45:.42));
      const color=[pink,gold,cyan,ice,pink][i+2];
      sprite.forEach((row,y)=>{for(let x=0;x<9;x++) if(row[x]==='1') box(c,color,(x-4.5)*12,(y-4)*12,12,12)});
      for(const d of [-1,1]) box(c,color,24*d-8,36+Math.sign(sin(a))*d*7,17,12);
      c.restore();
    }
  },
  function spectrum(c,w,t,r){
    for(let i=-36;i<=36;i++){
      const h=2+Math.floor(abs(6*sin(i*.23+t*2)+4*cos(i*.5-t*4)));
      for(let j=0;j<h;j++) box(c,j>8?pink:j>6?gold:cyan,i*16-6,87-j*17,12,12);
      box(c,ice,i*16-6,77-h*17+15*r,12,3);
    }
  },
  function space(c,w,t,r){
    for(let i=0;i<100;i++){
      const a=i*2.4, f=((i*.619+t*.24)%1)**2;
      const x=cos(a)*w*.66*f,y=sin(a)*207*f;
      line(c,i%6?ice:gold,1+3*f,x*.84,y*.84,x,y);
    }
    dot(c,'#4169bd',0,0,43);dot(c,ink,9,-7,38);
    c.rotate(-.4+r);
    c.strokeStyle=cyan;c.lineWidth=5;c.beginPath();c.ellipse(0,0,79,13,0,0,tau);c.stroke();
  },
  function flow(c,w,t,r){
    for(let i=-23;i<=23;i++){
      c.save();c.translate(i*21,42*sin(t+i*.24));c.rotate(t*.62+i*.15);
      c.strokeStyle=i%5===0?gold:cyan;c.lineWidth=3;
      const a=37+13*cos(i*.23-t)+r*12;
      c.strokeRect(-a,-a,2*a,2*a);c.restore();
    }
  },
  function dancers(c,w,t,r,miss){
    c.lineCap='round';
    for(let i=-2;i<=2;i++){
      const a=t*PI+i*.66, s=sin(a), x=i*144+s*14, y=14*cos(a)-r*18;
      const color=[cyan,pink,gold,ice,cyan][i+2];
      line(c,color,15,x-36,93,x-16+s*18,52,x,21,x+25,51,x+45,92-24*abs(s));
      const shoulder=x+19*s+r*28;
      line(c,color,20,x,21,shoulder,-26+y);
      dot(c,color,shoulder,-61+y,20);
      for(const d of [-1,1]) line(c,color,12,shoulder,-24+y,shoulder+d*30,-45+d*34*s,x+d*54,miss?-86:-21+d*62*s);
    }
  },
  function glitch(c,w,t,r){
    for(let y=-7;y<=7;y++){
      const offset=sin(y*7+Math.floor(t*4))*(20+r*70);
      for(let x=-12;x<=12;x++){
        const v=sin((x+3)*y+Math.floor(t*3)*.7);
        if(v>-.26) box(c,v>.93?pink:v>.6?cyan:'#30598d',x*40+offset,y*15,10+25*v,10);
      }
    }
    box(c,ice,-w/2,((t*82)%240)-120,w,2);
  }
];

export function paintScene(c,index,beat,kind,amount){
  const {width:w,height:h}=c.canvas;
  c.save();
  try{
    c.translate(w/2,h/2);
    const bg=c.createLinearGradient(0,-120,0,120);
    bg.addColorStop(0,ink);bg.addColorStop(1,index===2?'#913472':'#12405a');
    box(c,bg,-w/2,-120,w,240);
    c.translate(amount*9*sin(beat*11),0);
    scenes[index](c,w,beat,amount,kind==='miss');
    if(amount){
      c.globalAlpha=amount*.34;
      box(c,kind==='miss'?'#10081e':gold,-w/2-12,-120,w+24,240);
      c.globalAlpha=amount;
      box(c,kind==='miss'?pink:gold,-w/2-12,108,w+24,8);
    }
  } finally {c.restore()}
}
