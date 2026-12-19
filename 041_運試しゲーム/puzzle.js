'use strict';
const Puzzle = (() => {
  const half=40, radius=Math.SQRT2*half, wall=2+radius;
  const pi=Math.PI, chance=.05;
  const unit=x=>Math.max(0,Math.min(1,x));
  const smooth=u=>u*u*(3-2*u);
  const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
  const pieces=corners.map(([sx,sy],i)=>({
    sx,sy,x:170+sx*40,y:250+sy*40,
    from:[170+sx*80,250+sy*158],angle:[-.31,.43,-.52,.26][i],
    color:['#eb6057','#f8b937','#3caea0','#5675ce'][i]
  }));

  // All seams are defined once in board coordinates, including their necks.
  function edge(a,b,tab=0,offset=0) {
    const points=[a], dx=(b[0]-a[0])/80, dy=(b[1]-a[1])/80;
    if (tab) {
      const profile=[[-14,0],[-6,0],[-5,3],[-9,7],[-9,13],[-6,17],
        [0,19],[6,17],[9,13],[9,7],[5,3],[6,0],[14,0]];
      for(const [u,v] of profile) {
        const d=40+u+offset;
        points.push([a[0]+dx*d-dy*tab*v,a[1]+dy*d+dx*tab*v]);
      }
    }
    return [...points,b];
  }
  const tl=[90,170],tr=[250,170],br=[250,330],bl=[90,330];
  const n=[170,170],e=[250,250],s=[170,330],w=[90,250],o=[170,250];
  const seams=[edge(n,o,1,-5),edge(o,e,1,4),edge(o,s,-1,2),edge(w,o,-1,-3)];
  const reverse=i=>seams[i].slice().reverse();
  const boundaries=[
    [edge(tl,n),seams[0],reverse(3),edge(w,tl)],
    [edge(n,tr),edge(tr,e),reverse(1),reverse(0)],
    [seams[1],edge(e,br),edge(br,s),reverse(2)],
    [seams[3],seams[2],edge(s,bl),edge(bl,w)]
  ];
  for(const [i,p] of pieces.entries()) {
    p.polygon=boundaries[i].flatMap(line=>line.slice(0,-1)).map(([x,y])=>[x-p.x,y-p.y]);
  }

  function curve(a,b,v,w,seconds,u) {
    return a.map((x,i)=>x+(b[i]-x)*smooth(u)+seconds*u*(1-u)*(v[i]*(1-u)-w[i]*u));
  }
  const start={flash:0};
  pieces.forEach((p,i)=>Object.assign(start,{['x'+i]:p.from[0],['y'+i]:p.from[1],
    ['a'+i]:p.angle,['z'+i]:5,['fit'+i]:0,['light'+i]:0}));

  function launch(vx,vy,selected=0,random=Math.random,forced) {
    const lead=pieces[selected];
    const speed=Math.hypot(vx,vy), power=1-Math.exp(-speed/970);
    const dx=speed?vx/speed:-lead.sx*.4, dy=speed?vy/speed:-lead.sy*.9165;
    const outward=[dx*lead.sx,dy*lead.sy];
    const route = forced ?? (random()<chance?'together':Math.max(...outward)>.58?'bounce':
      power>.5?'chain':'single');
    const together=route==='together', chain=route==='chain', bounce=route==='bounce';
    const step=dx<0?-1:1;
    const duet=route==='duet';
    const order=(duet?[0,2,1,3]:[0,1,2,3]).map(i=>(selected+step*i+4)%4);
    const first=(together?3.95:bounce?2.65:2.12)-.39*power;
    const slide=together ? .7 : .46, sink=.16;
    const hit=bounce ? .82-.25*power : 0;
    const tracks=order.map((id,rank)=>{
      const p=pieces[id], {sx,sy,from}=p;
      const begin=duet ? [0,.18,first+.09,first+.21][rank] : !rank ? 0 : together ? .22*rank :
        chain ? first+.04+.33*(rank-1) : first+.04+.79*(rank-1);
      const finish=duet ? (rank<2?first:first+1.94) : !rank||together?first:begin+(chain?1.36:1.74);
      const align=finish-sink-slide;
      const stage=[170+sx*60,250+sy*60], goal=[p.x,p.y];
      const inward=[-sx*40/slide,-sy*40/slide];
      const spin=duet ? Math.sign(dx||-dy)*(rank%2?-1:1) :
        rank?(id%2?-1:1):Math.sign(dx||-dy);
      const end=spin*2*pi*(rank?(together&&rank===2?2:1):power>.58?2:1);
      const leadBounce=bounce&&!rank;
      const flight=align-begin;
      let speed0=80+power*98;
      // Keep the Bezier control hull inside the board and each quadrant.
      if (dx) speed0=Math.min(speed0,(outward[0]>0?61:59)/Math.abs(dx)/flight);
      if (dy) speed0=Math.min(speed0,(outward[1]>0?94:265)/Math.abs(dy)/flight);
      const velocity=rank?[0,0]:[dx*speed0,dy*speed0];
      let contact,axis,before,after,turn,omega;
      if(leadBounce) {
        axis=outward[0]>outward[1]?0:1;
        const normal=axis===0?sx:sy;
        contact=from.map((n,i)=>i===axis ? (normal<0?wall:[340,500][i]-wall)
          : n+[dx,dy][i]*20);
        const launchSpeed=76+power*68;
        velocity[0]=dx*launchSpeed;
        velocity[1]=dy*launchSpeed;
        before=[dx*20,dy*20];
        before[axis]=normal*(55+power*26);
        after=before.slice();
        after[axis]*=-.82;
        // A corner is furthest from the centre at odd multiples of 45 degrees.
        turn=spin*pi*(power>.58?1.75:.75);
        omega=spin*(4+power*3);
      }
      function sample(t) {
        const u=unit((t-begin)/flight);
        let point,angle;
        if(leadBounce && t<hit) {
          point=curve(from,contact,velocity,before,hit,t/hit);
          angle=curve([p.angle],[turn],[spin*(3+power*6)],[omega],hit,t/hit)[0];
        } else if(leadBounce) {
          const q=unit((t-hit)/(align-hit));
          point=curve(contact,stage,after,inward,align-hit,q);
          angle=curve([turn],[end],[omega],[0],align-hit,q)[0];
        } else {
          point=curve(from,stage,velocity,inward,flight,u);
          if(rank) point[0]+=sx*(rank===2?-9:7)*16*u*u*(1-u)**2;
          angle=p.angle+(end-p.angle)*(rank?smooth(u):u*(2-u));
        }
        const approach=unit((t-align)/slide);
        if(t>=align) point=goal.map((v,i)=>v+(stage[i]-v)*(1-approach)**2);
        const fit=smooth(unit((t-finish+sink)/sink));
        const z=(5+(7+rank*5)*smooth(unit(u*4))+12*Math.sin(pi*u)**2)*(1-fit);
        return {point,angle,z,fit};
      }
      return {id,begin,align,finish,contact,axis,sample};
    });
    const impact=tracks[3].finish;
    const cues=together?[]:tracks.slice(0,duet?1:3).map(p=>({time:p.finish,name:'snap'}));
    if(bounce) cues.unshift({time:hit,name:'bounce'});
    function pose(t) {
      const frame={flash:t>=impact+.55?0:Math.sin(pi*unit((t-impact)/.55))**2};
      for(const track of tracks) {
        const {id}=track, {point,angle,z,fit}=track.sample(t);
        frame['x'+id]=point[0];frame['y'+id]=point[1];
        frame['a'+id]=angle;frame['z'+id]=z;frame['fit'+id]=fit;
        let light=0;
        for(const other of tracks) {
          if(t<track.finish || t>=other.finish+.26 || Math.abs(id-other.id)===2) continue;
          light=Math.max(light,Math.sin(pi*unit((t-other.finish)/.26))**2);
        }
        frame['light'+id]=light;
      }
      return frame;
    }
    return {route,selected,tracks,hit,impact,duration:impact,length:impact+.76,pose,cues,
      keyTimes:tracks.flatMap(p=>[p.begin,p.align,p.finish-sink,p.finish]),finish:'complete'};
  }
  return {pieces,seams,boundaries,start,launch,chance,half,radius};
})();
