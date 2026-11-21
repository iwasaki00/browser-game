import { traceRadius } from '../src/trace.js';
import { naturalRaster } from './natural-reference.js';

// A stroke is delivered as realistic small input segments, identical for both versions.
export function freeStroke(e, strength='standard', path=[.3,.45,.7,.45], ms=800, size='medium', events=24) {
  const times=[],activeTimes=[]; let work=0, moves=0, transport=0, mix=0, longest=0;
  for(let i=1;i<=events;i++) {
    const a=(i-1)/events,b=i/events,t=performance.now();
    e.traceSegment(e.width*(path[0]+(path[2]-path[0])*a), e.height*(path[1]+(path[3]-path[1])*a),
      e.width*(path[0]+(path[2]-path[0])*b),e.height*(path[1]+(path[3]-path[1])*b),traceRadius(e.width,size),ms/events,strength);
    times.push(performance.now()-t);
    const s=e.lastTraceStats;
    if(s?.moves)activeTimes.push(times.at(-1));
    if(s){work+=s.work;moves+=s.moves;transport+=s.chainMoves;mix+=s.mixMoves;longest=Math.max(longest,s.maxChainLength);}
  }
  return {times,activeTimes,work,moves,transport,mix,longest};
}
export function freeMetrics(e) {
  let moved=0,sum=0,max=0,outside=0,mixOnly=0,transported=0,visible=0,occupied=0;
  const initial=new Uint8Array(e.grid.length),rgba=naturalRaster(e);
  for(let id=0;id<e.count;id++)initial[e.originY[id]*e.width+e.originX[id]]=1;
  for(let id=0;id<e.count;id++) {
    const d=Math.hypot(e.x[id]-e.originX[id],e.y[id]-e.originY[id]);
    if(d) {moved++;sum+=d;max=Math.max(max,d);if(e.traceWork?.transported[id])transported++;else if(e.traceWork?.mixed[id])mixOnly++;}
    if(!initial[e.y[id]*e.width+e.x[id]])outside++;
  }
  for(const cell of e.grid)if(cell)occupied++;
  for(let i=3;i<rgba.length;i+=4)if(rgba[i])visible++;
  return {particles:e.count,occupied,visible,moved,mean:moved?sum/moved:0,max,outside,mixOnly,transported};
}
