'use strict';
const USB = (() => {
  // Length runs along the insertion axis. The view foreshortens thickness.
  const plug={width:78,thickness:28,length:66,grip:104,height:42,tail:183};
  const port={x:170,y:134,width:86,thickness:34,tongueTop:-11,tongueBottom:-2};
  const start={x:170,y:268,angle:0,depth:0,tap:0,light:0};
  const chance=.05, pi=Math.PI;
  const unit=x=>Math.max(0,Math.min(1,x));
  const ease=u=>u*u*(3-2*u);
  function curve(a,b,v,w,seconds,u) {
    return a+(b-a)*ease(u)+seconds*u*(1-u)*(v*(1-u)-w*u);
  }
  function extent(angle) {
    return (plug.grip*Math.abs(Math.cos(angle))+plug.height*Math.abs(Math.sin(angle)))/2;
  }
  // At either flat orientation the connector's plastic insert occupies
  // the lower or upper half of the metal shell. The socket tongue needs
  // the free half, with clearance for the shell on all four sides.
  function fit(x,angle) {
    if(Math.abs(Math.sin(angle))>1e-6) return 'tilted';
    if(Math.abs(x-port.x)+plug.width/2>port.width/2) return 'offset';
    const freeTop=Math.cos(angle)>0 ? -plug.thickness/2+2 : 1;
    const freeBottom=Math.cos(angle)>0 ? -1 : plug.thickness/2-2;
    if(port.tongueTop<freeTop || port.tongueBottom>freeBottom) return 'inverted';
    return 'fits';
  }
  function launch(vx,vy,random=Math.random,forced) {
    const speed=Math.hypot(vx,vy), power=1-Math.exp(-speed/970);
    const dx=speed?vx/speed:0, dy=speed?vy/speed:-1;
    const sign=Math.sign(dx)||1;
    const route = forced ?? (random()<chance?'wall':dy>.32?'retry':Math.abs(dx)>.58?'flip':'straight');
    const wall=route==='wall', retry=route==='retry', flip=route==='flip';
    const first=retry?1.79-.36*power:flip?1.97-.39*power:wall?3.55-.55*power:2.94-.58*power;
    const hit=wall?1.24-.33*power:first;
    const second=first+1.48;
    const entry=retry?second+1.22:flip?first+1.12:first;
    const impact=entry+.64;
    const offset=sign*(13+power*5);
    const spin=sign*(4.1+3.1*power);
    const turns=wall||(!flip&&!retry&&power>.59)?2:1;
    const end=sign*2*pi*turns;
    const angleAtWall=sign*(pi+Math.atan2(plug.height,plug.grip));
    const wallX=sign>0?338-extent(angleAtWall):2+extent(angleAtWall);
    const shot=89+power*76;
    const launchX=dx*shot, launchY=dy*shot;
    const exitSpeed=112;
    const contacts=retry?[first,second,entry]:[entry];
    const cues=[{time:0,name:'air'}];
    if(wall) cues.push({time:hit,name:'wall'});
    if(retry) for(const time of [first,second]) cues.push({time,name:'knock'});
    cues.push({time:entry,name:'slide'});

    function pose(time) {
      const t=Math.min(entry,time);
      let x=port.x,y=port.y,angle=end;
      if(wall) {
        const speedX=sign*(92+power*36);
        const wallY=249+28*dy;
        if(t<=hit) {
          const u=t/hit;
          x=curve(start.x,wallX,launchX,speedX,hit,u);
          y=curve(start.y,wallY,launchY,-48,hit,u);
          angle=curve(0,angleAtWall,spin,sign*3.6,hit,u);
        } else {
          const d=entry-hit, q=unit((t-hit)/(d-.28));
          x=curve(wallX,port.x,-speedX*.82,0,d-.28,q);
          y=curve(wallY,port.y,-48,-exitSpeed,d,(t-hit)/d);
          angle=curve(angleAtWall,end,sign*3.6,0,d-.28,q);
        }
      } else if(t<=first) {
        const d=first-(flip?0:.25), u=unit(t/d);
        x=curve(start.x,port.x,launchX,0,d,u);
        y=curve(start.y,flip?201:port.y,launchY,flip?-35:-exitSpeed,first,t/first);
        const speedA=flip||retry?sign*Math.min(Math.abs(spin),2.5*pi/d):spin;
        angle=curve(0,flip||retry?sign*pi:end,speedA,0,d,u);
      } else if(flip) {
        const u=(t-first)/(entry-first);
        angle=sign*pi*(1+ease(unit(u/.88)));
        y=curve(201,port.y,-35,-exitSpeed,entry-first,u);
      } else if(retry) {
        const wrong=t<second;
        const d=wrong?second-first:entry-second;
        const u=(t-(wrong?first:second))/d;
        // Retract before turning or translating. The leading plane touches
        // the face twice but cannot cross it until both checks pass.
        y=curve(port.y,port.y,wrong?144:111,wrong?-132:-exitSpeed,d,u);
        const q=ease(unit((u-.13)/.69));
        x=port.x+offset*(wrong?q:1-q);
        angle=wrong?sign*pi*(1+q):end;
      }
      const depth=curve(0,plug.length,exitSpeed,0,impact-entry,unit((time-entry)/(impact-entry)));
      const since=time-(time<second?first:second);
      const tap=retry&&since>=0&&since<.18?Math.sin(pi*since/.18):0;
      const light=ease(unit((time-impact)/.11));
      return {x,y,angle,depth,tap,light};
    }
    return {route,hit,entry,contacts,duration:entry,impact,length:impact+.48,pose,cues,
      keyTimes:[...contacts,first],finish:'click'};
  }
  return {plug,port,start,chance,extent,fit,launch};
})();
