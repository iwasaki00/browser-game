'use strict';
const Coin = (() => {
  // Coordinates in the 340 x 500 field. The visible mouth is 14 x 80.
  const slot = { x:170, y:330, width:14, height:80 };
  const radius = 32, thickness = 8;
  const start = { x:170, y:120, angle:0, roll:0, lift:0, depth:0 };
  const pi = Math.PI;
  const unit = n => Math.max(0,Math.min(1,n));
  const smooth = t => t*t*(3-2*t);
  const width = angle => 2*radius*Math.abs(Math.cos(angle))+thickness*Math.abs(Math.sin(angle));

  function launch(vx,vy,_random,forced) {
    const speed = Math.hypot(vx,vy);
    const power = 1-Math.exp(-speed/950);
    const dx = speed ? vx/speed : 0, dy = speed ? vy/speed : 1;
    const sign = Math.sign(dx) || 1;
    const route = forced ?? (dy > .67 && power < .65 ? 'flip' :
      dy < -.45 || power < .32 ? 'roll' : 'return');
    const bounce = route === 'return', rolling = route === 'roll';
    const hit = bounce ? 2.55-.62*power : rolling ? 2.85-.8*power : 0;
    const duration = bounce ? hit+1.55 : rolling ? hit+.92 : 3.1-.7*power;
    const impact = duration+.34;
    const spin = sign*pi*(.5 + (rolling ? 0 : 2+Math.round(3*power)));
    const velocity = 115+145*power;
    const wallX = sign*(86+14*Math.abs(dx));
    const wallY = 466;
    const rebound = 168;
    // Hermite segments use real-time velocities, including the normal impulse
    // at the wall. All three finish at rest above the slot.
    function segment(a,b,v,w,seconds,u) {
      return a+(b-a)*smooth(u)+seconds*u*(1-u)*(v*(1-u)-w*u);
    }

    function pose(time) {
      const t = Math.min(time,duration), u = t/duration;
      let x, y, lift, angle, roll;
      if (rolling) {
        const p = unit(t/hit), q = unit((t-hit)/(duration-hit));
        const lip = slot.y-slot.height/2-radius;
        // Curl around from the initial heading, slowing into the near lip.
        const bend = sign*(1-dy)*48*Math.sin(pi*p)**2;
        x = segment(start.x,slot.x,dx*velocity,0,hit,p)+bend;
        y = segment(start.y,lip,dy*velocity,30,hit,p) + (slot.y-lip)*smooth(q);
        lift = 38*6.75*q*(1-q)**2;
        angle = spin*smooth(unit(q/.90));
        roll = sign*(5+3*power)*(2*p-p*p)+sign*1.2*smooth(q);
      } else {
        if (bounce) {
          const p = unit(t/hit), q = unit((t-hit)/(duration-hit));
          x = segment(start.x,slot.x+wallX,dx*velocity,-sign*28,hit,p);
          y = segment(start.y,wallY,dy*velocity,rebound,hit,p);
          if (t > hit) {
            x = segment(slot.x+wallX,slot.x,-sign*28,0,duration-hit,q);
            y = segment(wallY,slot.y,-rebound*.84,0,duration-hit,q);
          }
          lift = 18*Math.sin(pi*p)**2 + 15*Math.sin(pi*q)**2;
        } else {
          x = segment(start.x,slot.x,dx*velocity,0,duration,u);
          y = segment(start.y,slot.y,dy*velocity,0,duration,u);
          lift = (46+56*power)*Math.sin(pi*u)**2;
        }
        const phase = unit(u/.965);
        angle = spin*phase*(2-phase);
        roll = sign*(3+power*5)*u*(2-u);
      }
      const depth = smooth(unit((time-duration)/(impact-duration)));
      return {x,y,angle,roll,lift,depth};
    }
    return {route,hit,duration,impact,length:impact+.35,pose,
      rim:rolling ? hit : undefined};
  }
  return {start,launch,slot,radius,thickness,width};
})();
