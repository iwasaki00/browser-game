// Developer-only deterministic reference, not a product image-export feature.
import fs from 'node:fs';
import os from 'node:os';
import assert from 'node:assert/strict';
import { PathEngine } from '../src/paths.js';
import { TraceV064Engine } from './fixtures/trace-v0.6.4.mjs';
import { naturalFixture, naturalRaster, referenceSheet } from '../test/natural-reference.js';
import { freeStroke, freeMetrics } from '../test/free-reference.js';
import { png } from './reference-raster.mjs';
const out='docs/free-flow-v0.6.5';fs.mkdirSync(out,{recursive:true});
const report={version:'0.6.5',runtime:process.version,platform:`${os.platform()} ${os.arch()}`,cpu:os.cpus()[0]?.model,
 environment:'Node coordinate and RGBA reference, browser/iPhone unverified',fps:null,inputLatency:null,
 protocol:'Same opaque image and 24 events/stroke in both versions; frames 0/1/5/30; distance internal grid cells; mixOnly excludes all IDs ever transported to a vacancy during this run.',runs:[]};
const scenarios=[['central-weak','weak'],['central-standard','standard'],['central-strong','strong'],['edge','standard'],['area','standard']];
for(const [w,h] of [[180,300],[270,450]])for(const [scenario,strength] of scenarios)for(const [version,Engine] of [['0.6.4',TraceV064Engine],['0.6.5',PathEngine]]) {
 const e=naturalFixture(Engine,w,h),colors=e.colors.slice();e.beginTrace();
 const frames=[naturalRaster(e)],snapshots=[{stroke:0,...freeMetrics(e)}],times=[],activeTimes=[],totals=[];let firstInput=null;let longest=0,maxWork=0,chainMoves=0,mixMoves=0,buffer=null;
 for(let i=1;i<=30;i++) {
  const y=.2+((i-1)%6)*.1;
  const path=scenario==='edge'?[.83,.45,.98,.45]:scenario==='area'?(i%2?[.15,y,.85,y]:[.85,y,.15,y]):[.3,.45,.7,.45];
  const s=freeStroke(e,strength,path,scenario==='central-weak'||scenario==='central-standard'||scenario==='central-strong'?800:80);
  if(i===1)firstInput={strokeMs:s.times.reduce((a,b)=>a+b,0),maxSegmentMs:Math.max(...s.times)};
  activeTimes.push(...s.activeTimes);times.push(...s.times);totals.push(s.times.reduce((a,b)=>a+b,0));longest=Math.max(longest,s.longest);maxWork=Math.max(maxWork,s.work);chainMoves+=s.transport;mixMoves+=s.mix;
  e.assertIntegrity();assert.deepEqual(e.colors,colors);
  if(!buffer)buffer=e.traceWork;else assert.equal(buffer,e.traceWork);
  const m=freeMetrics(e);assert.equal(m.particles,m.occupied);assert.equal(m.particles,m.visible);
  if([1,5,30].includes(i)){snapshots.push({stroke:i,...m});frames.push(naturalRaster(e));}
 }
 activeTimes.sort((a,b)=>a-b);times.sort((a,b)=>a-b);totals.sort((a,b)=>a-b);
 const quant=(a,p)=>+a[Math.min(a.length-1,Math.floor(a.length*p))].toFixed(4);
 const r={version,grid:`${w}x${h}`,scenario,strength,eventsPerStroke:24,snapshots,firstInput,activeSegmentMedianMs:quant(activeTimes,.5),activeSegmentP95Ms:quant(activeTimes,.95),segmentMedianMs:quant(times,.5),segmentP95Ms:quant(times,.95),segmentMaxMs:quant(times,1),strokeMedianMs:quant(totals,.5),longestChain:longest,maxWorkPerStroke:maxWork,chainMoves,mixMoves,buffersReused:true};
 report.runs.push(r);fs.writeFileSync(`${out}/${scenario}-${version}-${w}.png`,png(w*4,h,referenceSheet(w,h,frames)));
 console.log(JSON.stringify({grid:r.grid,version,scenario,first:snapshots[1],fifth:snapshots[2].outside,thirty:snapshots[3].outside,median:r.segmentMedianMs,p95:r.segmentP95Ms}));
}
fs.writeFileSync(`${out}/node-results.json`,JSON.stringify(report,null,2)+'\n');
