'use strict';
// Only the projected viewport changes. Positions are sampled from the original tape.
const CinemaView=(()=>{
  const mix=(a,b,t)=>a+(b-a)*t;
  function ease(t){
    t=Math.min(1,Math.max(0,t));
    return t*t*t*(10+t*(-15+6*t));
  }
  function camera(track,mode){
    const lead=ReviewData.camera(track,'lead');
    const frames=lead.frames.map(({x,y,t})=>{
      let z=1;
      if(mode==='B'){
        const wide=1-ease((t-.35)/2.05);
        z=1-.29*wide;
        x+=48*wide;y+=39*wide;
      }
      if(mode==='C'){
        const roll=track.route==='C';
        const u=ease(1-(track.impact-t)/(roll?4.8:2.15));
        // Pull back for a fast approach, then close in as the cup fills the frame.
        x=mix(x,track.goal,.48*u);
        y=mix(y,381,.48*u);
        z=roll?1+.5*u:1-.22*4*u*(1-u)+.12*u;
      }
      return {x,y,z,t};
    });
    // Leave A exactly as recorded. Smooth only the camera centre, using
    // symmetric samples so contact timing does not shift. Extend endpoints linearly.
    const smooth=mode==='A'?frames:frames.map((p,i)=>{
      const last=frames.length-1,radius=20;
      let x=0,y=0;
      for(let j=i-radius;j<=i+radius;j++){
        const edge=j<0?0:j>last?last:j;
        const q=frames[edge],opposite=frames[2*edge-j];
        x+=2*q.x-opposite.x;y+=2*q.y-opposite.y;
      }
      return {...p,x:x/(2*radius+1),y:y/(2*radius+1)};
    });
    return {frames:smooth,channels:['x','y','z']};
  }
  function render(canvas,s,view,t){
    const f=Replay.sample(s.tape,t),eye=Replay.sample(view,t);
    const c=canvas.getContext('2d'),w=340,h=w*canvas.height/canvas.width;
    const {x,y,z}=eye,ink='#102e39',sand='#ffde86',goal=s.goal;
    const left=goal-s.width,geo=s.geometry;
    const decks=geo?.decks??(s.route==='B'&&s.name!=='OLD'?ShotPhysics.decks:[]);
    c.setTransform(canvas.width/w,0,0,canvas.width/w,0,0);
    c.lineCap=c.lineJoin='round';
    function path(col,points,stroke=0){
      c.beginPath();points.forEach(([a,b],i)=>i?c.lineTo(a,b):c.moveTo(a,b));
      if(stroke){c.strokeStyle=col;c.lineWidth=stroke;c.stroke();}
      else{c.fillStyle=col;c.fill();}
    }
    function box(a,b,d,e,col,r=0){
      c.beginPath();c.roundRect(a,b,d,e,r);c.fillStyle=col;c.fill();
    }
    function oval(a,b,d,e,col){
      c.fillStyle=col;c.beginPath();c.ellipse(a,b,d,e,0,0,Math.PI*2);c.fill();
    }
    function text(str,a,b,size,col,align='left'){
      c.textAlign=align;c.font='bold '+size+'px system-ui';c.fillStyle=col;c.fillText(str,a,b);
    }
    const sky=c.createLinearGradient(0,0,0,h);
    sky.addColorStop(0,'#246694');sky.addColorStop(.52,'#86d4db');sky.addColorStop(1,'#ffe5ac');
    c.fillStyle=sky;c.fillRect(0,0,w,h);
    oval(284-x*.035,h*.25-y*.04,32,32,'#fff4cb');
    for(let i=-3;i<13;i++){
      const a=i*120-.16*x,b=h*.33+Math.sin(i*37)*68-.16*y;
      oval(a,b,26,5,'#ffffffaf');oval(a-6,b-4,12,7,'#ffffffaf');
    }
    for(const [depth,col] of [[.28,'#74b5b6'],[.52,'#3a8e95']]){
      const ridge=[[-300,h+500]];
      for(let i=-3;i<23;i++)ridge.push([i*92-x*depth,h/2+(320-y)*depth+Math.sin(i*13.9+depth*16)*38]);
      path(col,[...ridge,[2200,h+500]]);
    }
    const sea=h/2+(378-y)*.7;
    box(0,sea,w,h,'#39a9b1');
    for(let i=0;i<34;i++)box(i*56-x*.78,sea+7+(i%4)*6,22,2,'#ace6ce',1);
    c.save();c.translate(w/2,h/2);c.scale(z,z);c.translate(-x,-y);
    const run=geo?.run||0,grade=geo?.grade||0,joint=left-run,top=400-run*grade;
    const base=geo?.wedge?400:top;
    const edge=geo?.terrain?[...geo.terrain,[left,400],[3600,400]]:
      [[-800,base],[joint,base],[joint,top],[left,400],[2800,400]];
    path('#cb8153',[...edge,[edge.at(-1)[0],1600],[-800,1600]]);
    for(let i=-5;i<32;i++){
      const a=i*90;
      const layer=502+13*Math.sin(i*1.7);
      path('#bd704b',[[a,layer],[a+90,502+13*Math.sin((i+1)*1.7)],[a+90,1600],[a,1600]]);
      oval(a+18,layer+25,6,3,'#a65d41');oval(a+39,layer+47,4,2,'#e79963');
    }
    path('#a75e46',edge.map(([a,b])=>[a,b+20]),18);
    path('#88bb5c',edge.map(([a,b])=>[a,b+5]),10);
    path(ink,edge,2);
    for(let i=-400;i<(geo?.terrain?3500:2400);i+=50){
      const a=i+s.frames[0].x;
      box(a,445,2,i%200?6:13,sand);
      if(i%200===0)text(i,a,474,12,'#fff6cf','center');
    }
    for(const d of decks){
      const end=d.y+(d.b-d.a)*(d.s||0);
      path(ink,[[d.a,d.y],[d.b,end],[d.b,400],[d.a,400]]);
      path('#ffda60',[[d.a,d.y+3],[d.b,end+3]],6);
      for(let a=d.a+10;a<d.b-8;a+=22){
        const b=d.y+(a-d.a)*(d.s||0);
        path(ink,[[a,b+5],[a+4,b+1]],2);
      }
    }
    if(s.pad){box(s.pad-44,222,88,22,ink,5);box(s.pad-43,237,86,7,sand,3);}
    path(ink,[[81,321],[104,355],[127,321],[104,355],[104,398]],11);
    path('#df8953',[[81,321],[104,355],[127,321],[104,355],[104,398]],6);
    const pole=goal+s.width+9;
    box(left,400,2*s.width,36,ink);
    box(pole,311,4,89,ink);
    path('#eb413a',[[pole,312],[pole-43,325],[pole,338]]);
    oval(pole+2,310,4,4,sand);
    const deck=decks.find(d=>f.x>=d.a&&f.x<=d.b);
    let floor=deck?deck.y+(f.x-deck.a)*(deck.s||0):f.x<joint?base:top+(f.x-joint)*grade;
    if(geo?.terrain&&!deck){
      const i=edge.findIndex(([a])=>a>f.x);
      const [a,b]=edge[i-1],[d,e]=edge[i];
      floor=b+(e-b)*(f.x-a)/(d-a);
    }
    if(f.x<left)oval(f.x,floor+2,12,2.5,'#08293766');
    if(s.route==='B'||geo?.terrain){
      // Fade a short series of actual past poses around each bounce.
      const contact=s.events.find(e=>t>=e.t&&t-e.t<.4&&e.t<s.impact-.1);
      if(contact){
        c.save();c.globalAlpha=1-(t-contact.t)/.4;
        for(let j=1;j<=5;j++){
          const q=Replay.sample(s.tape,t-.032*j);
          oval(q.x,q.y,3-j*.36,3-j*.36,'#fff6cf');
        }
        oval(contact.x,contact.y,4,4,'white');c.restore();
      }
    }
    c.translate(f.x,f.y);c.rotate(f.angle);
    oval(0,0,12,12,ink);oval(0,0,10,10,'#ff4b22');
    box(-9,-2.3,18,4.6,'#fff9da',2);oval(4,0,3,3,ink);oval(-4,-5,2,2,'white');
    c.restore();
    const dist=f.x-s.frames[0].x,remaining=Math.max(0,goal-f.x);
    box(10,10,320,47,'#0d3043ee',13);
    text('飛距離  '+Math.round(dist),23,32,14,'white');
    text(t>=s.impact?'IN  ✓':'ゴール  '+remaining.toFixed(1)+'  ▸',316,32,14,sand,'right');
    box(23,42,294,3,'#527483',1);
    const u=Math.min(1,Math.max(0,dist/(goal-s.frames[0].x)));
    box(23,42,294*u,3,sand,1);oval(23+294*u,43.5,4,4,'white');
    // A constant-scale overview of the recorded past, never a future path.
    const compact=h<550?.58:1;
    c.save();c.translate(170,h);c.scale(compact,compact);c.translate(-170,-h);
    const baseY=h-23,scale=286/(goal-s.frames[0].x);
    const px=a=>25+(a-s.frames[0].x)*scale,py=b=>baseY+(b-400)*scale;
    box(10,h-121,320,111,'#102e39e8',15);
    path('#809ea8',[[25,baseY],[311,baseY]],1);
    for(let a=0;a<goal-s.frames[0].x;a+=200)box(25+a*scale,baseY,1,5,'#809ea8');
    box(310,baseY-18,2,18,'white');
    path('#ff7659',[[310,baseY-19],[299,baseY-15],[310,baseY-11]]);
    const past=[];
    for(let i=0;i<s.frames.length&&s.frames[i].t<t;i+=3){
      const q=s.frames[i];past.push([px(q.x),py(q.y)]);
    }
    past.push([px(f.x),py(f.y)]);path(sand,past,2);
    for(const hit of s.events)if(hit.t<=t&&hit.t<s.impact-.1)
      oval(px(hit.x),py(hit.y),2.7,2.7,'#fff');
    oval(px(f.x),py(f.y),4,4,'#ff7548');
    text('軌跡',22,h-101,11,'#ecf7ff');
    c.restore();
    return {sx:170+(f.x-x)*z,sy:h/2+(f.y-y)*z,z};
  }
  return {camera,render};
})();
