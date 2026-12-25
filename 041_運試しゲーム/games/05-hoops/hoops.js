'use strict';
const Hoops = (() => {
  const hoop = {x:170,y:170,r:53,ry:13,tube:3};
  const radius = 24, boardZ = -102, chance = .05;
  const start = {x:170,y:390,z:160,r:32,angle:0,net:0,sway:0,flash:0,clock:-1};
  const unit = x => Math.max(0,Math.min(1,x));
  const smooth = x => x*x*(3-2*x);
  const mix = (a,b,u) => a+(b-a)*u;
  function curve(a,b,v,w,seconds,u) {
    return mix(a,b,smooth(u))+seconds*u*(1-u)*(v*(1-u)-w*u);
  }
  // The tapered net narrows from 50 to 20 over 72 units. First contact
  // occurs when the perpendicular distance to its side equals the radius.
  const netLength = 72, slope = 30/netLength;
  const touchY = (50-radius*Math.hypot(1,slope))/slope;

  function launch(vx,vy,random=Math.random,forced) {
    const speed = Math.hypot(vx,vy);
    const dx = speed ? vx/speed : 0, dy = speed ? vy/speed : -1;
    const power = 1-Math.exp(-speed/980), sign = Math.sign(dx)||1;
    const route = forced ?? (random()<chance ? 'buzzer' : dy<-.84 && power<.68 ? 'swish' :
      Math.abs(dx)>.59 ? 'bank' : 'rim');
    const bank = route==='bank', rim = route==='rim', special = route==='buzzer';
    const hit = special ? 1.95-.22*power : bank || rim ? 2.17-.48*power : 0;
    const orbit = 1.73;
    const entry = special ? hit+1.87 : bank ? hit+.83 : rim ? hit+orbit+.48 : 2.56-.52*power;
    const lift = 575+175*power;
    const down = special ? 185 : bank ? 158 : rim ? 112.5 : (lift-220)/entry;
    const cues = [{time:0,name:'air'}];
    if (bank || rim) cues.push({time:hit,name:route});
    if (special) cues.push({time:entry+.09,name:'buzzer'});
    const spin = sign*(3.4+power*4.2);
    const drift = sign*(26+9*power);
    const run = 135+108*power;
    const approach = entry-hit;
    const apex = 98;
    const fall = .99;
    const drop = t => down*t+(286-down*fall)*(t/fall)**2;
    const acceleration = (286-down*fall)/(fall*fall);
    const impact = entry+2*touchY/(down+Math.sqrt(down*down+4*acceleration*touchY));

    function pose(time) {
      let x=170,y=170,z=0;
      const t = Math.min(time,entry), u = t/entry;
      const p = hit ? unit(t/hit) : u;
      const r = mix(32,radius,smooth(unit(p/.72)));
      if (route==='swish') {
        x += dx/(-dy)*(220+lift)*u*(1-u)**2;
        y = 390-220*u-lift*u*(1-u);
        z = 160*(1-smooth(unit((u-.32)/.56)));
      } else if (special) {
        // A wide hook nearly reaches the sideline before the high return arc.
        const speedY = -140/approach-down;
        if (t<hit) {
          x = curve(170,170+sign*122,dx*run,0,hit,p);
          y = curve(390,240,dy*run*.65,speedY,hit,p);
          z = 160-65*smooth(p);
        } else {
          const q = (t-hit)/approach;
          x += sign*122*(1-smooth(q));
          y = curve(240,170,speedY,down,approach,q);
          z = 95*(1-smooth(q));
        }
      } else if (t<hit) {
        const target = bank ? drift : sign*hoop.r;
        x = curve(170,170+target,dx*run,bank ? drift*.95 : 0,hit,p);
        y = curve(390,bank ? apex : 143,dy*run,bank ? 46 : 120,hit,p);
        y -= (bank ? 50 : 111)*(1+.6*dy)*(4*p*(1-p))**2;
        const back = unit((p-.44)/.56);
        z = bank ? curve(160,boardZ+radius,0,-174,hit*.56,back) : 160*(1-smooth(back));
      } else if (bank) {
        const q = (t-hit)/approach;
        x = curve(170+drift,170,-drift*1.2,0,approach,q);
        y = curve(apex,170,46,down,approach,q);
        z = curve(boardZ+radius,0,141,0,approach,q);
      } else {
        // Project a full turn around the rim. A small rebound dies out
        // before the ball rolls inward from the side.
        const q = unit((t-hit)/orbit), a = sign*2*Math.PI*smooth(q);
        const inward = unit((t-hit-orbit)/.48);
        const hop = 70*(t-hit)*Math.exp(-11*(t-hit))*(1-q)**2;
        x += sign*hoop.r*Math.cos(a)*(1-smooth(inward));
        z = hoop.r*Math.sin(a);
        y = 143+27*inward**4*(3-2*inward)+hoop.ry*Math.sin(a)-hop;
      }
      const after = Math.max(0,time-entry);
      if (time>=entry) {
        x=170; z=0;
        if (after<fall) y=170+drop(after);
        else {
          const q = unit((after-fall)/.32);
          y=456-16*4*q*(1-q)**2;
        }
      }
      const elapsed = Math.max(0,time-impact);
      const net = elapsed>=.61 ? 0 : Math.sin(Math.PI*(elapsed/.61)**.65)**2;
      const brake = unit((after-fall)/.32);
      const spinTime = Math.min(time,entry+fall)+.32*brake*(1-brake/2);
      const extra = Math.max(0,spinTime-hit);
      const angle = spin*spinTime + (bank || rim ? sign*1.4*(extra-.14*(1-Math.exp(-extra/.14))) : 0);
      return {x,y,z,r,angle,net,sway:sign*net*Math.sin(13*elapsed),
        flash:elapsed>=.45 ? 0 : Math.sin(Math.PI*elapsed/.45)**2,
        clock:special ? entry+.09-time : -1};
    }
    return {route,hit,entry,duration:entry,impact,length:entry+fall+.38,pose,cues,finish:'swish'};
  }
  return {start,launch,hoop,radius,boardZ,netLength,touchY,chance};
})();
