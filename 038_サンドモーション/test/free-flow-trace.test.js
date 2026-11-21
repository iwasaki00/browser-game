import test from 'node:test';
import assert from 'node:assert/strict';
import { PathEngine } from '../src/paths.js';
import { TRACE, traceRadius } from '../src/trace.js';
import { naturalFixture } from './natural-reference.js';
import { TraceV064Engine } from '../scripts/fixtures/trace-v0.6.4.mjs';
import { freeStroke, freeMetrics } from './free-reference.js';
import { Reassembly } from '../src/reassembly.js';
function check(e,colors) {
  e.assertIntegrity();assert.deepEqual(e.colors,colors);
  const m=freeMetrics(e);assert.equal(m.particles,m.occupied);assert.equal(m.particles,m.visible);
  for(let id=0;id<e.count;id++)assert.equal(e.grid[e.y[id]*e.width+e.x[id]],id+1);
  assert.ok(e.lastTraceStats.work<=e.lastTraceStats.workLimit);assert.ok(e.lastTraceStats.workLimit<=TRACE.maxWork);return m;
}
for(const [w,h] of [[180,300],[270,450]]) {
  test(`${w} free flow A/B/E: actual silhouette spread and distance beat 0.6.4; strength is progressive`,()=>{
    const values=[];
    for(const strength of ['weak','standard','strong']) {
      const e=naturalFixture(PathEngine,w,h),old=naturalFixture(TraceV064Engine,w,h),colors=e.colors.slice();
      e.beginTrace();old.beginTrace();freeStroke(e,strength);freeStroke(old,strength);
      const m=check(e,colors),before=freeMetrics(old);values.push(m);
      assert.ok(m.outside>before.outside+50*w/180);assert.ok(m.max>before.max);assert.ok(m.transported>m.mixOnly);
      const first=m.outside;for(let i=0;i<4;i++)freeStroke(e,strength);
      assert.ok(check(e,colors).outside>first);
    }
    assert.ok(values[0].outside<values[1].outside&&values[1].outside<values[2].outside);
    assert.ok(values[0].mean<values[1].mean&&values[1].mean<values[2].mean);
  });
  test(`${w} free flow C: a fast outward edge flick reaches empty space in its travel direction`,()=>{
    const e=naturalFixture(PathEngine,w,h),colors=e.colors.slice();e.beginTrace();
    const flow=freeStroke(e,'standard',[.83,.45,.98,.45],80);
    const m=check(e,colors);assert.ok(m.outside>0);
    assert.ok(e.x.some((x,id)=>x>=w*.9&&x>e.originX[id]));
    assert.ok(flow.transport>0);
  });
  test(`${w} free flow D: 30 alternating sweeps, release, gravity changes and exact restoration`,()=>{
    const e=naturalFixture(PathEngine,w,h),colors=e.colors.slice();e.beginTrace();
    for(let i=0;i<30;i++){const y=.2+(i%6)*.1;freeStroke(e,'strong',i%2?[.85,y,.15,y]:[.15,y,.85,y],100);check(e,colors);}
    const x=e.x.slice(),y=e.y.slice();
    for(const g of [[1,0],[-1,0],[0,-1]]){e.setGravity(...g);for(let i=0;i<100;i++)e.step();}
    assert.deepEqual(e.x,x);assert.deepEqual(e.y,y);
    assert.equal(e.traceSegment(10,10,10,10,5),0);assert.deepEqual(e.x,x);
    const r=new Reassembly(e);assert.ok(r.start());r.advance(1500);assert.deepEqual(e.x,e.originX);assert.deepEqual(e.y,e.originY);check(e,colors);
    e.beginTrace();freeStroke(e);e.reset();assert.equal(e.fixedCount,e.count);assert.deepEqual(e.x,e.originX);check(e,colors);
  });
  test(`${w} free flow: a far vacancy moves as cardinal contacts, walls cut transmission`,()=>{
    for(const blocked of [false,true]){
      const e=new PathEngine(w,h),p=[],y=Math.floor(h/2),start=Math.floor(w*.2),end=Math.floor(w*.8);
      for(let x=start;x<end;x++)p.push({x,y,color:[x%255,100,200,255]});e.load(p);
      // Seal lateral routes so this test can only transmit forward along the row.
      for(let x=start-2;x<=end;x++)for(const yy of [y-1,y+1]){e.walls[yy*w+x]=1;e.wallCount++;}
      if(blocked){e.walls[y*w+end]=1;e.wallCount++;}
      const colors=e.colors.slice();e.beginTrace();
      e.traceSegment(start-2,y,start+10,y,1.1,8,'strong');check(e,colors);
      if(blocked)assert.deepEqual(e.x,e.originX);
      else {assert.ok(e.lastTraceStats.maxChainLength>50*w/180);assert.ok(e.x.some((x,id)=>x>e.originX[id]));for(let id=0;id<e.count;id++)assert.equal(e.y[id],y);}
    }
  });
  test(`${w} free flow: short events and long stroke keep transport visible, bounded and buffer-reused`,()=>{
    const e=naturalFixture(PathEngine,w,h),colors=e.colors.slice();e.beginTrace();
    const s=freeStroke(e);const work=e.traceWork;assert.ok(s.longest>20*w/180);check(e,colors);
    const emptyCorner=e.grid[0];freeStroke(e,'strong',[.2,.2,.8,.7],16,'large');assert.equal(e.traceWork,work);check(e,colors);assert.equal(e.grid[0],emptyCorner);
    assert.equal(e.x[0],e.originX[0]);assert.equal(e.y[0],e.originY[0]);
  });
}
