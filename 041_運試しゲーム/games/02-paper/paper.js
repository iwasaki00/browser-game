'use strict';
const Paper = (() => {
  const start = { x: 170, y: 390, angle: 0, depth: 0 };
  const ease = u => u*u*(3-2*u);
  // Cubic with endpoint velocities in board units per second.
  function path(a, b, va, vb, seconds) {
    return t => {
      const u = t / seconds, v = 1-u;
      return a.map((n,i) => n + (b[i]-n)*ease(u) + seconds*u*v*(v*va[i]-u*vb[i]));
    };
  }

  function launch(vx, vy, _random, forced) {
    const speed = Math.hypot(vx,vy);
    const dx = speed ? vx/speed : 0, dy = speed ? vy/speed : -1;
    const power = 1-Math.exp(-speed/940);
    const sign = Math.sign(dx) || 1;
    const route = forced ?? (dy > -.82 ? 'wall' : power > .61 ? 'rim' : 'direct');
    const origin = [170,390], mouth = [170,155];
    const spin = sign*(4+power*9);
    let hit = 0, pause = 0, duration, flight, entry;

    if (route === 'wall') {
      const bottom = dy > .52;
      const wall = bottom ? [170+dx*91,470] : [170+sign*140,330+dy*80];
      hit = bottom ? .46-.15*power : 1.14-.39*power;
      const after = 1.94-.35*power;
      duration = hit+after;
      const speed0 = (bottom ? 125 : 170)*(1+power);
      const rise = wall[1]-155;
      const lift = rise + 295;
      // Reflect only the normal velocity. The return arc joins the
      // falling paper at the mouth with the same vertical speed.
      const out = [(170-wall[0])*1.5/after, -(rise+lift)/after];
      const into = [...out];
      into[bottom ? 1 : 0] *= -1.1;
      const before = path(origin,wall,[dx*speed0,dy*speed0],into,hit);
      entry = (lift-rise)/after;
      const back = path(wall,mouth,out,[0,entry],after);
      flight = t => t <= hit ? before(t) : back(t-hit);
    } else if (route === 'rim') {
      hit = 2.22-.55*power;
      pause = .24;
      const edge = [170+sign*52,130];
      // A sideways or downward pull needs room below the launch point.
      const up = dy>-.82 ? 380+80*power : 710+130*power;
      // Contact with the lip arrests the fall before rolling in.
      const arc = path(origin,edge,[dx*up/hit,dy*up/hit],[0,140],hit);
      const roll = path(edge,mouth,[0,0],[0,128],.57);
      entry = 128;
      duration = hit+pause+.57;
      flight = t => t <= hit ? arc(t) : roll(Math.max(0,t-hit-pause));
    } else {
      duration = 2.48-.63*power;
      const lift = 545+195*power;
      entry = (lift-235)/duration;
      flight = t => {
        const u = t/duration;
        return [170 + dx*(235+lift)/-dy*u*(1-u)**2, 390-235*u-lift*u*(1-u)];
      };
    }

    const sinkTime = .39;
    const sink = path(mouth,[170,218],[0,entry],[0,0],sinkTime);
    const impact = duration+sinkTime;
    function pose(time) {
      const t = Math.min(time,impact);
      const [x,y] = t < duration ? flight(t) : sink(t-duration);
      const progress = Math.min(1,t/(pause ? hit : duration));
      const roll = pause ? ease(Math.max(0,t-hit-pause)/(.57+sinkTime)) : 0;
      return {x,y, angle:spin*progress*(2-progress)-sign*roll*1.8,
        depth:ease(progress)};
    }
    return {route,hit,duration,impact,length:impact+.31,pose};
  }
  return {start,launch};
})();
