'use strict';
const Darts = (() => {
  const board={x:170,y:151,bull:14,outer:24,radius:131};
  const chance=.05, pi=Math.PI;
  const unit=x=>Math.max(0,Math.min(1,x));
  const ease=u=>u*u*(3-2*u);
  // Cubic interpolation with endpoint velocities in units per second.
  function curve(a,b,v,w,d,u) {
    return a+(b-a)*ease(u)+d*u*(1-u)*(v*(1-u)-w*u);
  }
  const point=66, length=140, wall=3;
  function launch(vx,vy,random=Math.random,forced) {
    const speed=Math.hypot(vx,vy), power=1-Math.exp(-speed/990);
    const dx=speed?vx/speed:0, dy=speed?vy/speed:-1;
    const sign=Math.sign(dx)||1;
    const route = forced ?? (random()<chance?'triple':Math.abs(dx)>.76?'wall':
      dy>.12 || power>.63?'spin':'direct');
    const triple=route==='triple', bank=route==='wall', spin=route==='spin';
    const duration=(bank?3.47:spin?3.26:2.9)-.52*power;
    const hit=bank?1.22-.31*power:0;
    const cues=[];
    const tracks=(triple?[-1,1,0]:[0]).map((side,i)=>{
      const begin=triple?i*1.36:0;
      const flight=i?2.45-.2*power+.11*i:duration;
      const strike=begin+flight;
      const targetX=board.x+side*9;
      const targetY=board.y+(triple?(side?-3:8):0);
      const final=triple?-side*.78:bank?-sign*.28:sign*(spin?4*pi+.16:.13);
      const endScale=triple?.54:.64;
      const aligned=flight*(spin ? .88 : .8);
      const close=flight-aligned;
      const approach=36;
      const advance=approach/close;
      const endX=targetX-Math.sin(final)*(point*endScale+approach);
      const endY=targetY+Math.cos(final)*(point*endScale+approach);
      const startX=170+(i?side*71:0),startY=381+i*6;
      const drive=103+power*87;
      const ux=i?side*37:dx*drive,uy=i?-173:dy*drive;
      const atWall=1-.36*ease(hit/aligned);
      const contactX=170+sign*(170-wall-point*atWall);
      const contactY=291+dy*60;
      const bounceSpeed=95+power*50;
      cues.push({time:begin,name:'throw'});
      if(bank) cues.push({time:hit,name:'rail'});
      cues.push({time:strike,name:triple?'bull'+i:'thud'});
      cues.push({time:strike+.066,name:'quiver'});

      function sample(time) {
        const t=Math.max(0,time-begin),u=unit(t/aligned);
        const scale=1+(endScale-1)*ease(u);
        const ax=Math.sin(final)*advance, ay=-Math.cos(final)*advance;
        let x,y,angle;
        if(t>=aligned) {
          const remaining=approach*(1-unit((t-aligned)/close));
          angle=final;
          x=targetX-Math.sin(angle)*remaining;
          y=targetY+Math.cos(angle)*remaining;
        } else {
          let cx,cy;
          if(bank) {
            const incoming=t<hit;
            const d=incoming?hit:aligned-hit;
            const q=incoming?t/d:(t-hit)/d;
            cx=incoming?curve(startX,contactX,ux,sign*bounceSpeed,d,q):
              curve(contactX,endX,-sign*bounceSpeed*.78,ax,d,q);
            cy=incoming?curve(startY,contactY,uy,-96,d,q):
              curve(contactY,endY,-96,ay,d,q);
            angle=incoming?curve(0,sign*pi/2,sign*(1.6+power),0,d,q):
              curve(sign*pi/2,final,0,0,d,q);
          } else {
            cx=curve(startX,endX,ux,ax,aligned,u);
            cy=curve(startY,endY,uy,ay,aligned,u);
            // Brake downward throws early enough to clear the lower rail on the first turn.
            if(spin && dy>0) cy-=power*dy*280*u*u*(1-u)**3;
            if(triple) cx+=side*17*Math.sin(pi*u)**2;
            angle=spin?curve(0,final,sign*(5+power*3),0,aligned,u):
              curve(0,final,i?-side*.55:dx*1.25,0,aligned,u);
          }
          x=cx+point*scale*Math.sin(angle);
          y=cy-point*scale*Math.cos(angle);
        }
        // The tip is the pivot after contact. Only the exposed length and
        // the shaft deflection change during seating and damped vibration.
        const elapsed=Math.max(0,time-strike);
        const depth=curve(0,8,230/flight,0,.105,unit(elapsed/.105));
        const wobble=sign*.128*Math.sin(56*elapsed)*Math.exp(-6.2*elapsed)*
          ease(unit(elapsed/.026))*(1-ease(unit((elapsed-.55)/.27)));
        const roll=(i%2?-sign:sign)*(5+power*7)*flight*unit(t/flight)*(1-.5*unit(t/flight));
        const gap=230*unit((strike-time)/flight);
        const opacity=i?ease(unit(t/.12)):1;
        return {x,y,angle,scale,roll,depth,wobble,gap,opacity};
      }
      return {begin,strike,aligned:begin+aligned,targetX,targetY,final,sample};
    });
    cues.sort((a,b)=>a.time-b.time);
    const impact=tracks.at(-1).strike;
    function pose(time) {
      const frame={};
      for(let i=0;i<tracks.length;i++) {
        const state=tracks[i].sample(time);
        for(const key in state) frame[key+i]=state[key];
      }
      const u=unit((time-impact)/.62);
      frame.glow=u>=1?0:Math.sin(pi*u)**2;
      frame.special=triple?1:0;
      return frame;
    }
    // The last landing is delivered by the common impact callback.
    const last=cues.splice(cues.findIndex(c=>c.time===impact),1)[0];
    return {route,tracks,hit,impact,duration:impact,length:impact+1,pose,cues,finish:last.name,
      keyTimes:[...cues.map(c=>c.time),...tracks.flatMap(d=>[d.aligned,d.strike+.105])]};
  }
  return {board,point,length,wall,chance,launch,start:launch(0,0,()=>1).pose(0)};
})();
