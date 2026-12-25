'use strict';
const Pool = (() => {
  const r=15, left=37, right=303, bottom=463;
  const pockets=[[22,22],[318,22],[22,250],[318,250],[22,478],[318,478]];
  const rack=[[170,355],[236,200],[111,195],[22+89*97/173,119]];
  const dist=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
  const dir=(a,b)=>b.map((v,i)=>(v-a[i])/dist(a,b));
  const shift=(a,d,k)=>a.map((v,i)=>v+d[i]*k);
  const unit=t=>Math.max(0,Math.min(1,t));
  const smooth=u=>u*u*(3-2*u);
  const chance=.05;

  // Unfold the table from the first cushion to the contact point. Folding
  // this straight line back gives equal angles on both sides of each rail.
  function banks(side,y,goal,long,back) {
    const x=side>0?right:left, width=right-left;
    const count=long?4:2;
    const last=side>0?left:right;
    const range=(count-1)*width+Math.abs(goal[0]-last);
    const slope=((back?2*bottom-goal[1]:goal[1])-y)/range;
    const points=[];
    for (let i=0;i<count;i++) {
      const edge=i%2?last:x, at=y+slope*i*width;
      points.push([edge,at>bottom?2*bottom-at:at]);
      const offset=(bottom-at)/slope;
      if (back && offset>0 && offset<width) points.push([edge+(edge===left?offset:-offset),bottom]);
    }
    return points;
  }

  function launch(vx,vy,random=Math.random,forced) {
    const speed=Math.hypot(vx,vy), power=1-Math.exp(-speed/980);
    const dx=speed?vx/speed:.38, dy=speed?vy/speed:-.925;
    const side=dx<0?-1:1;
    const route = forced ?? (random()<chance?'long':dy>-.54?'bank':side>0?'direct':'combo');
    const long=route==='long', bank=long||route==='bank';
    const target=side>0?1:2, last=side>0?1:3, pocket=pockets[side>0?1:0];
    const line=dir(rack[target],side>0?pocket:rack[3]);
    const contact=shift(rack[target],line,-2*r);
    const back=long||dy>.14;
    const railY=long ? (dy<-.32?305+5*power:419+5*power) :
      back ? 379+26*dy+7*power : 360+11*dy+3*power;
    const rails=bank?banks(side,railY,contact,long,back):[];
    const aim=rails[0]||contact;
    const points=[...rails,contact];
    const cues=[{time:0,name:'cue'}], events=[];
    const tracks=rack.map(()=>[]);
    let time=0;
    function add(ball,to,seconds,v0,v1) {
      const track=tracks[ball], previous=track.at(-1);
      const from=previous?previous.to:rack[ball];
      const length=dist(from,to), axis=dir(from,to);
      const start=time;
      track.push({start,seconds,from,to,v0,v1,length,axis,
        roll:previous?previous.roll+previous.length/r:0});
      time+=seconds;
    }
    function event(type,ball,other,point) {
      events.push({type,ball,other,point,time});
      cues.push({time,name:type==='rail'?'rail':ball===0?'clack':'click'});
    }

    const initial=long?270+130*power:bank?166+103*power:98+59*power;
    const cruise=long?363+65*power:bank?214+58*power:111+40*power;
    const firstTime=long ? .64-.17*power : bank ? .92-.27*power : 1.78-.49*power;
    const outgoing=bank?dir(aim,points[1]):line;
    const incoming=bank?[-outgoing[0],outgoing[1]]:line;
    add(0,aim,firstTime,[dx*initial,dy*initial],incoming.map(n=>n*cruise));
    let rolling=cruise;
    for(let i=0;i<rails.length;i++) {
      event('rail',0,null,rails[i]);
      const next=points[i+1], axis=dir(rails[i],next);
      const before=rolling*.97;
      rolling=before*.945;
      add(0,next,2*dist(rails[i],next)/(before+rolling),axis.map(n=>n*before),axis.map(n=>n*rolling));
    }
    const hit=time;
    event('ball',0,target,contact);
    // Momentum along the line of centres transfers to the struck ball.
    // A glancing cue ball keeps a short tangential roll after contact.
    const approach=tracks[0].at(-1).v1;
    const normal=approach[0]*line[0]+approach[1]*line[1];
    const tangent=approach.map((n,i)=>n-normal*line[i]);
    if (Math.hypot(...tangent)>.001) {
      const seconds=Math.min(.58,70/Math.hypot(...tangent));
      add(0,shift(contact,tangent,seconds/2),seconds,tangent,[0,0]);
      time=hit;
    }
    let pace=normal*.96;
    function roll(ball,to) {
      const axis=dir(rack[ball],to);
      const end=pace*.78;
      add(ball,to,2*dist(rack[ball],to)/(pace+end),axis.map(n=>n*pace),axis.map(n=>n*end));
      pace=end*.96;
    }
    if(target!==last) {
      const second=shift(rack[3],dir(rack[3],pocket),-2*r);
      roll(2,second);
      event('ball',2,3,second);
    }
    roll(last,pocket);
    const duration=time, impact=time+.15, length=time+.56;

    function pose(t) {
      const frame={};
      for(let b=0;b<rack.length;b++) {
        const track=tracks[b];
        let pos=rack[b], spin=0;
        for(const leg of track) {
          if(t<leg.start) break;
          const u=unit((t-leg.start)/leg.seconds), v=1-u;
          pos=leg.from.map((n,i)=>n+(leg.to[i]-n)*smooth(u)+
            leg.seconds*u*v*(v*leg.v0[i]-u*leg.v1[i]));
          spin=leg.roll+dist(leg.from,pos)/r;
        }
        frame['x'+b]=pos[0];
        frame['y'+b]=pos[1];
        frame['a'+b]=spin*(b===0?side:-side);
        frame['sink'+b]=b===last?smooth(unit((t-duration)/.28)):0;
      }
      frame.flash=Math.sin(Math.PI*unit((t-impact)/.41))**2;
      return frame;
    }
    return {route,events,hit,duration,impact,length,pose,cues,finish:'pocket',last,pocket,
      keyTimes:events.map(e=>e.time)};
  }
  const start=launch(0,0,()=>1).pose(0);
  return {start,launch,r,rack,pockets,chance};
})();
