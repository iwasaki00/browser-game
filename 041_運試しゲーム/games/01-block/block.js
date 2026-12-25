'use strict';
const Block = (() => {
  const start = { x: 170, y: 145, angle: 0, depth: 0 };
  const goal = [170, 378];
  const turn = Math.PI / 2;
  // Maximum projection of the rounded 60 x 60 face (10 unit corners).
  const radius = 20 * Math.SQRT2 + 10;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const shift = (p, v, t) => p.map((x, i) => x + v[i] * t);

  // Cubic Hermite motion in seconds. Matching tangents keep the approach
  // continuous all the way to rest. Only wall impulses reverse velocity.
  function curve(a, b, va, vb, duration) {
    const c = shift(a, va, duration / 3);
    const d = shift(b, vb, -duration / 3);
    return t => {
      const u = t / duration, v = 1 - u;
      return a.map((x, i) => x*v**3 + 3*c[i]*v*v*u + 3*d[i]*v*u*u + b[i]*u**3);
    };
  }

  function launch(vx, vy, _random, forced) {
    const speed = Math.hypot(vx, vy);
    const dx = speed ? vx / speed : 0, dy = speed ? vy / speed : 1;
    const power = 1 - Math.exp(-speed / 980);
    const sign = Math.sign(dx) || (dy < 0 ? -1 : 1);
    const route = forced ?? (dy > .78 ? (power > .57 ? 'return' : 'direct') : 'bounce');
    const pass = route === 'return';
    const origin = [start.x, start.y, 0], rest = [0, 0, 0];
    let first, last, hit = 0, duration;

    if (route === 'direct') {
      duration = 2.74 - .65 * power;
      const velocity = 106 + 230 * power;
      const angle = sign * turn * (1 + Math.round(5 * power));
      first = curve(origin, [...goal, angle],
        [dx * velocity, dy * velocity, 2 * angle / duration], rest, duration);
    } else {
      const side = !pass && dy * (170 - radius) > -(145 - radius) * Math.abs(dx);
      const axis = side ? 0 : 1;
      let wall;
      if (pass) {
        wall = [170 + sign * (118 - 36 * Math.abs(dx)), 500 - radius];
      } else if (side) {
        wall = [170 + sign * (170 - radius), clamp(145 + 130 * dy / Math.abs(dx), 89, 318)];
      } else {
        wall = [clamp(170 + 106 * dx / -dy, 84, 256), radius];
      }
      const distance = Math.hypot(wall[0] - 170, wall[1] - 145);
      hit = pass ? 1.96 - .59 * power : 1.52 - .87 * power + (distance - 130) / 400;
      const after = pass ? 1.68 : 2.30 - .43 * power;
      duration = hit + after;
      const velocity = distance / hit * (.94 + .76 * power);
      // Meet the rail corner-first, then damp normal and tangential speeds.
      const angle = sign * turn * (.5 + Math.round((.8 + 3.6 * power) * hit));
      const spin = .69 * angle / hit;
      const incoming = [(wall[0] - 170) * .55 / hit, (wall[1] - 145) * .55 / hit, spin];
      if (pass) incoming[0] = -sign * 52;
      const outgoing = incoming.map((v, i) => v * (i === axis ? -.82 : .86));
      const endAngle = angle + sign * turn * (.5 + Math.round(Math.abs(outgoing[2]) * after / (2 * turn) - .5));
      first = curve(origin, [...wall, angle], [dx * velocity, dy * velocity, 1.31 * angle / hit], incoming, hit);
      last = curve([...wall, angle], [...goal, endAngle], outgoing, rest, after);
    }
    const impact = duration + .19;
    function pose(time) {
      const t = Math.min(duration, time);
      const [x, y, angle] = last && t > hit ? last(t - hit) : first(t);
      const u = clamp((time - duration - .055) / .135, 0, 1);
      return { x, y, angle, depth: u * u * (3 - 2 * u) };
    }
    return { route, hit, duration, impact, length: impact + .24, pose };
  }
  return { start, launch };
})();
