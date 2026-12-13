import {frameMetrics} from './browser-diagnostics-report.js';
import {FINAL_DURATIONS} from './wire-final-scenarios.js';

export function createFinalCheckTelemetry(initial){
 return {initial,shots:0,hits:0,damage:0,rewindFrames:0,payoutFrames:0,attachments:[],
  transitions:[],releases:[],lastLength:null,lastAnchor:null,lastRelease:null,lastPhase:null,lastState:null,measurement:null};
}

export function observeFinalCheck(check,{state,phase,wire,time,targetId}){
 const target=wire?.anchor?.type&&wire.state==='ATTACHED'?targetId:null;
 const count=wire?.stats.attached;
 if(target&&(target!==check.lastAnchor||count!==check.lastCount)&&check.attachments.length<512)
  check.attachments.push({target,type:wire.anchor.type,sequence:count,time});
 if(target&&target===check.lastAnchor&&count===check.lastCount){
  if(wire.length<check.lastLength-.001)check.rewindFrames++;
  if(wire.length>check.lastLength+.001)check.payoutFrames++;
 }
 const release=wire?.movingLab?.lastRelease;
 if(release&&release!==check.lastRelease&&check.releases.length<512){
  check.releases.push({time,reason:release.reason,target:release.id});
  check.lastRelease=release;
 }
 if((state!==check.lastState||phase!==check.lastPhase)&&check.transitions.length<512){
  check.transitions.push({state,phase,time});
  check.lastState=state;check.lastPhase=phase;
 }
 check.lastAnchor=target;check.lastLength=wire?.length;check.lastCount=count;
}

export function beginFinalMeasurement(duration,now,initial){
 if(!FINAL_DURATIONS.includes(duration))return null;
 const start=now+750;
 return {requestedMs:duration,warmupMs:750,start,end:start+duration,initial,last:null,
  samples:[],excluded:0,interruptions:new Set(),finished:null,observedAt:now,skipInterval:false};
}

export function interruptFinalMeasurement(run,now,reason){
 if(!run||run.finished||now>run.end)return;
 run.interruptions.add(reason);run.skipInterval=true;
}

export function recordFinalFrame(run,frame){
 if(run.finished||frame.ts<run.start)return;
 if(frame.ts>run.end)return;
 const prev=run.last;
 run.last=frame;run.observedAt=frame.ts;
 if(!frame.active)run.interruptions.add(frame.reason);
 if(!prev)return;
 const dt=frame.ts-prev.ts;
 if(!run.skipInterval&&frame.active&&prev.active&&dt>0&&dt<1000&&run.samples.length<30000)run.samples.push({dt,updateMs:frame.updateMs,drawMs:frame.drawMs});
 else{
  run.excluded++;
  if(dt>=1000)run.interruptions.add('RAF_GAP');
 }
 run.skipInterval=false;
}

export function finishFinalMeasurement(run,now,final,reason){
 if(run.finished)return run.finished;
 if(reason)run.interruptions.add(reason);
 const elapsedMs=Math.max(0,Math.min(now,run.end)-run.start);
 const metrics=frameMetrics(run.samples,run.excluded);
 const observed=metrics.observedMs??0;
 if(elapsedMs-observed>1000)run.interruptions.add('FOREGROUND_SAMPLE_GAP');
 run.finished={...metrics,requestedMs:run.requestedMs,elapsedMs,warmupMs:run.warmupMs,
  peakParticles:run.peakParticles??0,peakVoices:run.peakVoices??0,
  interruptions:[...run.interruptions],initial:run.initial,final,
  completed:elapsedMs>=run.requestedMs&&observed>=run.requestedMs-1000&&run.interruptions.size===0};
 return run.finished;
}
