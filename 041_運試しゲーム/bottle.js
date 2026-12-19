'use strict';
const Bottle = (() => {
  const floor = 438, tau = Math.PI*2;
  const base = 53, foot = 20, top = 75, capHalf = 13;
  // Positive x half of the outline, measured from the rotation centre.
  const side = [[foot,base],[23,47],[23,-31],[20,-40],[11,-49],[10,-52],
    [10,-61],[capHalf,-61],[capHalf,-top]];
  const outline = [...side, ...side.map(([x,y])=>[-x,y]).reverse()];
  function support(angle, scale=1) {
    const s = Math.abs(Math.sin(angle)), c = Math.cos(angle)*scale;
    let h = -Infinity;
    for (const [x,y] of side) h = Math.max(h,x*s+y*c);
    return h;
  }
  const start = {x:170,y:floor-base,angle:0,scale:1,water:0,star:0};
  const unit = v => Math.max(0,Math.min(1,v));
  const smooth = u => u*u*(3-2*u);
  const arc = u => 4*u*(1-u);
  const capRate = .04;

  function launch(vx,vy,random=Math.random,forced) {
    const speed = Math.hypot(vx,vy);
    const power = 1-Math.exp(-speed/1000);
    const dx = speed ? vx/speed : 0, dy = speed ? vy/speed : -1;
    const sign = Math.sign(dx) || 1;
    const route = forced ?? (random()<capRate ? 'cap' : dy>.38 ? 'bounce' :
      Math.abs(dx)>.58 ? 'rock' : 'clean');
    const cap = route==='cap', rock = route==='rock', bounce = route==='bounce';
    const turns = power>.55 ? 3 : 2;
    const hit = (bounce ? 2.12 : 2.68) + .32*power - .16*dy;
    const duration = hit + (bounce ? 1.50 : rock ? 2.02 : 0);
    const end = sign*tau*(turns+(cap ? .5 : 0));
    const tilt = sign*(.43+.14*power);
    const contact = end+(rock ? tilt : bounce ? -sign*tau : 0);
    const landing = 170+dx*(17+16*power);
    const height = 205+power*52-dy*31;
    const travel = dx*(70+72*power);
    // Keep the supporting bottom corner fixed as the centre swings over it.
    function pivot(a) {
      return landing+Math.sign(a)*foot*(1-Math.cos(a))+base*Math.sin(a);
    }
    const firstX = rock ? pivot(tilt) : bounce ? landing-dx*25 : landing;
    const firstY = floor-support(contact);
    const spin0 = contact/hit*(.95+.36*power+.10*dx);
    const spin1 = bounce ? sign*4.6 : 0;
    const swings = [[0,tilt],[.22,sign*.78],[.70,-sign*.49],[1.11,sign*.26],
      [1.45,-sign*.116],[1.71,sign*.046],[1.89,-sign*.016],[2.02,0]];
    function lean(t) {
      for (let i=1;i<swings.length;i++) {
        const [a,v] = swings[i-1], [b,w] = swings[i];
        if (t<=b) return v+(w-v)*smooth((t-a)/(b-a));
      }
      return 0;
    }

    function pose(time) {
      const u = unit(time/hit), v = 1-u;
      let angle = contact*smooth(u)+hit*u*v*(spin0*v-spin1*u);
      let x = start.x+(firstX-start.x)*smooth(u)+travel*hit*u*v*v;
      let y = start.y+(firstY-start.y)*smooth(u)-height*arc(u);
      let scale = 1;
      if (time>=hit && time<duration) {
        if (rock) {
          const a = lean(time-hit);
          angle = end+a;
          x = pivot(a);
          y = floor-support(angle);
        } else {
          const q = (time-hit)/(duration-hit);
          angle = contact+sign*tau*smooth(q)+spin1*(duration-hit)*q*(1-q)**2;
          x = firstX+(landing-firstX)*smooth(q);
          y = floor-base-(104+25*power)*arc(q);
        }
      }
      const rest = unit((time-duration)/.42);
      if (time>=duration) {
        // Compress about the contact plane, keeping the bottom or cap planted.
        const amount = rock ? .012 : cap ? .024 : .055;
        scale = 1-amount*Math.sin(3*Math.PI*rest)*(1-rest)**3;
        angle = end;
        x = landing;
        y = floor-support(angle,scale);
      }
      const water = .28*Math.sin(angle*.8)*arc(u)+sign*.12*Math.sin(Math.PI*u)
        + (duration>hit && time>=hit && time<duration ?
          .26*sign*Math.sin((time-hit)*15)*Math.exp(-3*(time-hit))*unit((duration-time)*6) : 0)
        + (rock ? .08 : .24)*sign*Math.sin((time-duration)*26)*(1-rest)**2*(time>=duration ? 1 : 0);
      return {x,y,angle,scale,water,star:cap ? Math.sin(Math.PI*rest) : 0};
    }
    const cues = [{time:0,name:'air'}];
    if (rock || bounce) cues.push({time:hit,name:bounce?'plastic':'land'});
    return {route,hit,duration,impact:duration,length:duration+.52,pose,cues,
      finish:rock?'settle':'land'};
  }
  return {launch,start,outline,support,floor,foot,base,capHalf,top,capRate};
})();
