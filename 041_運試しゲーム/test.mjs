import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const load = name => readFileSync(new URL(name, import.meta.url), 'utf8');
let tick;
const {Block, Replay} = runInNewContext(load('games/01-block/block.js') + '\n' + load('replay.js') +
  '\n;({ Block, Replay })', {requestAnimationFrame: fn => { tick = fn; }});
const routes = new Set();
let count = 0, min = Infinity, max = 0;
for (const speed of [0, .001, 50, 500, 1800, 1e8]) {
  for (let degree = 0; degree < (speed ? 360 : 1); degree++) {
    const a = degree * Math.PI / 180;
    const vx = speed * Math.cos(a), vy = speed * Math.sin(a);
    const motion = Block.launch(vx, vy);
    const {length, route, duration, hit, pose} = motion;
    const tape = Replay.record(motion);
    count++;
    routes.add(route);
    min = Math.min(min, length);
    max = Math.max(max, length);
    assert(length >= 2.5 && length <= 4.5);
    const initial = pose(.0001);
    if (speed) assert((initial.x-170)*vx + (initial.y-145)*vy > 0);
    let passes = false;
    for (const {x,y,angle,t} of tape.frames) {
      const r = 10 + 20 * (Math.abs(Math.cos(angle)) + Math.abs(Math.sin(angle)));
      const clearance = Math.min(x,340-x,y,500-y) - r;
      assert(clearance >= -1e-7);
      if (hit && t === hit) assert(clearance < 1e-7);
      if (t < hit && Math.abs(y-378) < 2 && Math.abs(x-170) > r+32) passes = true;
    }
    if (route === 'return') assert(passes);
    const end = pose(duration);
    assert.equal(end.depth, 0);
    assert.equal(end.x, 170);
    assert.equal(end.y, 378);
    assert(Math.abs(Math.sin(2 * end.angle)) < 1e-8);
    assert.equal(pose(length).depth, 1);
    const near = pose(duration-.001);
    assert(Math.hypot(near.x-end.x, near.y-end.y, near.angle-end.angle) < .002);

    if (degree % 45) continue;
    // Drive the actual animation loop using a virtual frame clock.
    const original = JSON.stringify(tape);
    function render(rate) {
      let sounds = 0, done = false;
      const frames = [];
      Replay.play(tape, rate, (p,t) => frames.push([p,t]), () => sounds++, () => done = true);
      for (let ms = 0; ms <= 4600 && !done; ms += 10) tick(ms / rate);
      assert(done && sounds === 1);
      return frames;
    }
    motion.pose = () => assert.fail('Recomputed motion');
    assert.deepEqual(render(1), render(.5));
    assert.equal(JSON.stringify(tape), original);
  }
}
assert.equal(routes.size, 3);
console.log({ count, routes, min, max });

const Paper = runInNewContext(load('games/02-paper/paper.js') + '\n;Paper');
const shots = new Map();
let longestStep = 0;
for (const speed of [0, .001, 50, 500, 1800, 1e8]) {
  for (let degree = 0; degree < (speed ? 360 : 1); degree++) {
    const a = degree * Math.PI / 180;
    const vx = speed * Math.cos(a), vy = speed * Math.sin(a);
    const motion = Paper.launch(vx, vy);
    const {pose, duration, hit, route, length} = motion;
    const label = [speed, degree, route].join('/');
    shots.set(route, (shots.get(route) || 0) + 1);
    const tape = Replay.record(motion);
    const first = pose(.0001);
    if (speed) assert((first.x-170)*vx+(first.y-390)*vy > 0, label);
    const wall = pose(hit);
    if (route === 'wall') assert(wall.y === 470 || Math.abs(wall.x-170) === 140, label);
    if (route === 'rim') {
      assert.equal(wall.y, 130);
      assert.equal(Math.abs(wall.x-170), 52);
      assert.deepEqual(wall, pose(hit+.20));
    }
    let prev = Paper.start;
    for (const frame of tape.frames) {
      const {x,y,t,angle} = frame;
      const step = Math.hypot(x-prev.x, y-prev.y);
      longestStep = Math.max(step,longestStep);
      assert(step < 6 && Math.abs(angle-prev.angle)<.2, label);
      assert(x>=30 && x<=310 && y>=30 && y<=470, label);
      if (wall.y===470 && t<=hit) assert(y>=prev.y, label);
      prev = frame;
    }
    assert.equal(pose(duration).x,170);
    assert.equal(pose(duration).y,155);
    assert.equal(pose(length).y,218);
    assert.equal(pose(length).x,170);
    // Same tangent on either side of the mouth, without a last-frame snap.
    const before = pose(duration-.0001), after = pose(duration+.0001);
    assert(Math.abs(before.y + after.y - 310) < .0001, label);
    if (degree % 45) continue;
    const saved = JSON.stringify(tape);
    motion.pose = () => assert.fail('Recomputed shot');
    function play(rate) {
      const frames = [];
      let done = false, sounds = 0;
      Replay.play(tape, rate, (p,t) => frames.push([p,t]), () => sounds++, () => done = true);
      for (let ms=0; ms<=5000 && !done; ms+=10) tick(ms/rate);
      assert(done && sounds===1);
      return frames;
    }
    assert.deepEqual(play(1), play(.5));
    assert.equal(JSON.stringify(tape), saved);
  }
}
assert.equal(shots.size,3);
console.log({ shots, longestStep });

const Coin = runInNewContext(load('games/03-coin/coin.js')+'\n;Coin');
const patterns = {flip:0,roll:0,return:0};
const {slot, radius} = Coin;
let shortest = Infinity, longest = 0, maxStep = 0, maxAngularChange = 0;
for (const speed of [0,.001,50,500,950,1000,1800,1e8]) {
  for (let degree=0; degree<(speed ? 360 : 1); degree++) {
    const a = degree*Math.PI/180, vx=speed*Math.cos(a), vy=speed*Math.sin(a);
    const motion = Coin.launch(vx,vy);
    const {route,hit,duration,impact,length,pose} = motion;
    patterns[route]++;
    const label = [speed,degree,route].join('/');
    const tape = Replay.record(motion);
    shortest = Math.min(shortest,length);
    longest = Math.max(longest,length);
    assert(length>=3 && length<=6,label);
    const first = pose(.0001);
    if (speed) assert((first.x-170)*vx+(first.y-first.lift-120)*vy>0,label);
    let passed = false, prev = Coin.start, lastOmega, lastRoll;
    for (const p of tape.frames) {
      const w = Coin.width(p.angle), y = p.y-p.lift;
      assert(p.x-w/2>=2 && p.x+w/2<=338 && y-radius>=2 && y+radius<=498.00001,label);
      const step = Math.hypot(p.x-prev.x, y-prev.y+prev.lift, (p.depth-prev.depth)*72);
      assert(step<4,label+' position '+step);
      maxStep = Math.max(maxStep,step);
      if (p.t<hit && Math.abs(p.y-slot.y)<2 && Math.abs(p.x-slot.x)>(slot.width+w)/2) passed=true;
      if (p.t>=duration) {
        assert(Math.abs(p.x-slot.x)+w/2 <= slot.width/2,label);
        assert(Math.abs(y-slot.y)+radius <= slot.height/2,label);
        assert(Math.abs(w-Coin.thickness)<1e-6 && p.depth>=prev.depth,label);
      } else assert.equal(p.depth,0);
      prev=p;
    }
    // Uniform intervals avoid tiny fractional steps around contact samples.
    for (let i=1;i/120<=length;i++) {
      const p=pose(i/120), b=pose((i-1)/120);
      const omega=(p.angle-b.angle)*120, roll=(p.roll-b.roll)*120;
      const change=Math.max(Math.abs(omega-(lastOmega??omega)),Math.abs(roll-(lastRoll??roll)));
      maxAngularChange=Math.max(maxAngularChange,change);
      assert(Math.abs(omega)<13 && Math.abs(roll)<10 && change<.2,label+' rotation '+change);
      lastOmega=omega;
      lastRoll=roll;
    }
    assert.equal(pose(impact).depth,1);
    const before=pose(duration-.001);
    assert(Math.hypot(before.x-slot.x,before.y-before.lift-slot.y)<.002,label);
    if (route==='return') {
      assert(passed && pose(hit).y+radius===498,label);
      assert(pose(hit-.01).y<466 && pose(hit+.01).y<466,label);
    } else if (route==='roll') {
      assert.equal(pose(hit).y+radius,slot.y-slot.height/2);
      assert(pose(hit+.25).lift>30 && motion.rim===hit,label);
    } else assert(pose(duration/2).lift>40 && Math.abs(pose(duration).angle)>6,label);
    if (degree%45) continue;
    const saved=JSON.stringify(tape);
    motion.pose=()=>assert.fail('Coin replay recalculated');
    function renderCoin(rate) {
      const frames=[], events=[];
      let done=false;
      Replay.play(tape,rate,(p,t)=>frames.push([p,t]),()=>events.push('in'),
        ()=>done=true,()=>events.push('rim'));
      for (let ms=0;ms<=6000 && !done;ms+=10) tick(ms/rate);
      assert(done);
      assert.deepEqual(events,route==='roll' ? ['rim','in'] : ['in']);
      return frames;
    }
    assert.deepEqual(renderCoin(1),renderCoin(.5));
    assert.equal(JSON.stringify(tape),saved);
  }
}
assert(Object.values(patterns).every(n=>n>0));
console.log({patterns,shortest,longest,maxStep,maxAngularChange});

const Bottle = runInNewContext(load('games/04-bottle/bottle.js')+'\n;Bottle');
const flips = {clean:0,rock:0,bounce:0,cap:0};
const replayed = new Set();
let seed = 404, minTime=Infinity, maxTime=0, maxMove=0, maxSpinChange=0;
function random() {
  seed = (Math.imul(seed,1664525)+1013904223)>>>0;
  return seed/4294967296;
}
for (const speed of [0,.001,50,500,800,1000,1800,1e8]) {
  for (let degree=0; degree<(speed ? 360 : 1); degree++) {
    const a = degree*Math.PI/180;
    const motion = Bottle.launch(speed*Math.cos(a),speed*Math.sin(a),random);
    const {route,hit,duration,length,pose} = motion;
    const label = [speed,degree,route].join('/');
    flips[route]++;
    minTime=Math.min(minTime,length);
    maxTime=Math.max(maxTime,length);
    assert(length>=3 && length<=6,label);
    const tape=Replay.record(motion);
    const end=pose(length), first=pose(hit);
    const cap=route==='cap', rock=route==='rock';
    assert(Math.abs(Math.cos(end.angle)-(cap?-1:1))<1e-7,label);
    assert(Math.abs(end.y+(cap?Bottle.top:Bottle.base)-Bottle.floor)<1e-7,label);
    assert(end.scale===1 && Math.abs(end.water)<1e-7,label);
    if (cap) assert(pose(duration+.21).star>.99,label);
    if (rock) {
      assert(Math.abs(first.angle-end.angle)>.42,label);
      assert((pose(hit+.22).angle-end.angle)*(pose(hit+.70).angle-end.angle)<-.35,label);
    } else if (route==='bounce') {
      assert(pose(hit-.01).y<first.y && pose(hit+.01).y<first.y,label);
      assert(first.y-pose(hit+.75).y>100,label);
      assert(Math.abs(Math.abs(first.angle-end.angle)-2*Math.PI)<1e-6,label);
    } else if (!cap) {
      assert([2,3].includes(Math.abs(first.angle)/(2*Math.PI)),label);
    }
    let prev=Bottle.start, omega;
    for (const p of tape.frames) {
      const sin=Math.sin(p.angle), cos=Math.cos(p.angle);
      let bottom=-Infinity;
      // Independently transform every corner, including the cap and feet.
      for (const [x,y] of Bottle.outline) {
        const px=p.x+x*cos-y*p.scale*sin, py=p.y+x*sin+y*p.scale*cos;
        assert(px>=2 && px<=338 && py>=2,label+' bounds');
        bottom=Math.max(bottom,py);
      }
      const gap=Bottle.floor-bottom;
      assert(gap>=-1e-7,label+' penetration '+gap);
      if (p.t===hit || p.t>=duration || (rock && p.t>=hit)) assert(Math.abs(gap)<1e-7,label);
      if (rock && p.t>=hit && p.t<duration) {
        const corner=Math.sign(p.angle-end.angle)*Bottle.foot;
        assert(Math.abs(p.x+corner*cos-Bottle.base*sin-end.x-corner)<1e-6,label+' pivot');
      }
      const step=Math.hypot(p.x-prev.x,p.y-prev.y);
      maxMove=Math.max(maxMove,step);
      assert(step<4.5 && Math.abs(p.angle-prev.angle)<.12,label+' jump');
      prev=p;
    }
    for (let i=1; i<=length*120; i++) {
      const w=(pose(i/120).angle-pose((i-1)/120).angle)*120;
      const delta=Math.abs(w-(omega??w));
      assert(delta<.45,label+' spin '+delta);
      maxSpinChange=Math.max(maxSpinChange,delta);
      omega=w;
    }
    if (degree%45 && replayed.has(route)) continue;
    replayed.add(route);
    const saved=JSON.stringify(tape);
    motion.pose=()=>assert.fail('Bottle replay recalculated');
    function renderBottle(rate) {
      const frames=[], events=[];
      let done=false;
      Replay.play(tape,rate,(p,t)=>frames.push([p,t]),e=>events.push(e),()=>done=true);
      for (let ms=0;ms<=6000 && !done;ms+=10) tick(ms/rate);
      assert(done);
      assert.deepEqual(events,rock?['air','land','settle']:
        route==='bounce'?['air','plastic','land']:['air','land']);
      return frames;
    }
    assert.deepEqual(renderBottle(1),renderBottle(.5));
    assert.equal(JSON.stringify(tape),saved);
  }
}
assert.equal(replayed.size,4);
const samples=Object.values(flips).reduce((a,b)=>a+b,0);
console.log({flips,samples,capPercent:100*flips.cap/samples,minTime,maxTime,maxMove,maxSpinChange});

const Hoops = runInNewContext(load('games/05-hoops/hoops.js')+'\n;Hoops');
const buckets = {swish:0,bank:0,rim:0,buzzer:0};
const goal = Hoops.hoop;
seed=505;
let minShot=Infinity,maxShot=0,maxJump=0;
assert(Hoops.radius<goal.r-goal.tube && Hoops.radius>goal.r*.4);
for (const speed of [0,.001,50,500,800,1000,1250,1800,1e8]) {
  for (let degree=0;degree<(speed?360:1);degree++) {
    const a=degree*Math.PI/180, vx=speed*Math.cos(a), vy=speed*Math.sin(a);
    const motion=Hoops.launch(vx,vy,random);
    const {route,hit,entry,impact,length,pose}=motion;
    const label=[speed,degree,route].join('/');
    const tape=Replay.record(motion);
    buckets[route]++;
    minShot=Math.min(minShot,length);
    maxShot=Math.max(maxShot,length);
    assert(length>=3 && length<=6,label);
    const initial=pose(.0001);
    if (speed) assert((initial.x-170)*vx+(initial.y-390)*vy>0,label+' flick');
    let prev=Hoops.start, touches=0;
    for (const p of tape.frames) {
      const {x,y,z,r,t}=p;
      assert(Math.min(x,340-x,y,500-y)>=r+2,label+' bounds');
      const jump=Math.hypot(x-prev.x,y-prev.y,z-prev.z);
      maxJump=Math.max(maxJump,jump);
      assert(jump<6 && Math.abs(p.angle-prev.angle)<.09,label+' jump');
      // Undo the projected ellipse before computing distance to the rim.
      const gap=Math.hypot(Math.hypot(x-goal.x,z)-goal.r,y-goal.y-z*goal.ry/goal.r)-goal.tube-r;
      assert(gap>=-1e-6,label+' rim penetration '+gap);
      if (gap<1e-5) touches++;
      assert(z-r>=Hoops.boardZ-1e-6,label+' board penetration');
      if (t<=impact) assert(p.net===0 && p.sway===0 && p.flash===0,label+' early net');
      if (route!=='buzzer') assert.equal(p.clock,-1);
      prev=p;
    }
    assert.equal(touches>0,route==='rim',label);
    const at=pose(hit), through=pose(entry), net=pose(impact);
    assert(Math.hypot(through.x-goal.x,through.y-goal.y,through.z)<1e-6,label);
    assert(Math.abs(net.y-goal.y-Hoops.touchY)<1e-6 && impact>entry,label);
    assert(pose(impact+.16).net>.8 && pose(length).net===0,label);
    assert(pose(length).y-Hoops.radius>goal.y+Hoops.netLength,label);
    if (route==='bank') {
      assert(Math.abs(at.z-at.r-Hoops.boardZ)<1e-6 && at.y>=57 && at.y<=176,label);
      assert(pose(hit-.01).z>at.z && pose(hit+.01).z>at.z,label);
    } else if (route==='rim') {
      assert(Math.abs(at.y+at.r+goal.tube-goal.y)<1e-6,label);
      assert(pose(hit-.01).y<at.y && pose(hit+.01).y<at.y,label);
      assert(Math.abs(pose(hit+.865).x-at.x)>100,label);
    } else if (route==='buzzer') {
      assert(Math.abs(at.x-goal.x)>120 && through.clock>0 && through.clock<.1,label);
    }
    // Compare adjacent 120 Hz velocities except at physical impacts.
    let velocity, previous=Hoops.start;
    for (let i=1;i/120<=length;i++) {
      const t=i/120, point=pose(t);
      const v=['x','y','z','angle'].map(k=>(point[k]-previous[k])*120);
      if (velocity) {
        if (!(hit && route!=='buzzer' && t>=hit && t-2/120<=hit) &&
            !(t>=entry+.99 && t-2/120<=entry+.99)) {
          const dv=Math.hypot(v[0]-velocity[0],v[1]-velocity[1],v[2]-velocity[2]);
          assert(dv<27,label+' velocity '+dv+' at '+t);
        }
        assert(Math.abs(v[3]-velocity[3])<.3,label+' spin');
      }
      previous=point;
      velocity=v;
    }
    if (degree%45 && buckets[route]>1) continue;
    const saved=JSON.stringify(tape);
    motion.pose=()=>assert.fail('Recalculated shot');
    function renderHoops(rate) {
      const frames=[], sounds=[];
      let done=false;
      Replay.play(tape,rate,(p,t)=>frames.push([p,t]),name=>sounds.push(name),()=>done=true);
      for(let ms=0;ms<=6000 && !done;ms+=10) tick(ms/rate);
      assert(done);
      assert.deepEqual(sounds,route==='swish'?['air','swish']:['air',route,'swish']);
      return frames;
    }
    assert.deepEqual(renderHoops(1),renderHoops(.5));
    assert.equal(JSON.stringify(tape),saved);
  }
}
assert(Object.values(buckets).every(n=>n>0));
const total=Object.values(buckets).reduce((a,b)=>a+b,0);
console.log({buckets,total,buzzerPercent:100*buckets.buzzer/total,minShot,maxShot,maxJump});
