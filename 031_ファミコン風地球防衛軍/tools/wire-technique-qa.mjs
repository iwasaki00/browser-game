import {mkdirSync,writeFileSync} from 'node:fs';
import {runtime} from '../tests/helpers/runtime.mjs';
import {SAVE_KEY,VERSION} from '../js/data.js';

const results=[];
const long=process.argv.includes('--long');
const common=process.argv.includes('--class-wire-report');
const output=common?'reports/class-wire-system':'reports/wire-technique';
for(const course of long?['10']:['08','10'])for(const mode of ['CLASSIC','PHYSICS','HYBRID']){
 for(const classId of ['RANGER','SCOUT','GUARDIAN']){
  const r=runtime(null,{debug:true,recordDraw:false});
  const save=r.storage.get(SAVE_KEY),writes=r.writes.length;
  r.click('test-lab');r.change('labPreset',classId);r.change('wireMode',mode);
  if(common)r.change('wireProfile','COMMON');
  r.change('wireCourse',course);r.click('wire-start');
  // Drive the existing engine with input. Keep the same trial and player throughout.
  let error=null;
  try{r.run(`
   var trial=game.lab.wire,t=0,upAfter=-1,penetrations=0,clear=false,falls=0,swAt=2;
   input.fire=trial.course==='10';input.aimMode='touch';input.touchDx=1;input.touchDy=0;
   while(t<60){
    const dt=Math.min(t%1<.5?1/30:1/144,60-t);
    const p=game.player;
    input.right=t>.5;
    input.jump=trial.state==='ATTACHED'&&trial.length<25&&p.x>trial.anchor.x+(trial.mode==='HYBRID'?5:7);
    input.up=t>upAfter;
    if(input.jump||trial.state==='READY'&&trial.upHeld){upAfter=t+.02;input.up=false}
    if(trial.course==='10'&&p.x>=2208&&p.x<2220&&p.y>65){
     // The lower wall contact cannot lift the player over the rim by itself.
     input.right=false;
     if(trial.state==='RELEASED'&&trial.upHeld){input.up=false;upAfter=t+.02}
     if(trial.state==='ATTACHED'&&trial.target.x===2220){input.jump=true;input.up=false}
    }
    if(p.x>=trial.goal){input.right=false;input.up=false;input.jump=trial.state==='ATTACHED'}
    if(input.fire&&t>=swAt){switchWeapon();swAt+=2}
    update(dt);t+=dt;
    if(trial!==game.lab.wire)throw Error('trial restarted');
    if(!Number.isFinite(p.x+p.y+p.vx+p.vy))throw Error('nonfinite player');
    if(game.platforms.some(q=>q.active!==false&&p.x+7>q.x+.001&&p.x-7<q.x+q.w-.001&&p.y+32>q.y+.001&&p.y<q.y+q.h-.001))penetrations++;
    if(p.y>trial.fallY){falls++;break}
    if(p.x>=trial.goal&&p.onGround){clear=true;break}
   }
   if(falls===0)animationFrame(t*1000);
   var continued=0,pauses=0,peakObjects=0;
  `);
  if(long&&r.run('clear')){
   for(let block=0;block<30;block++){
    r.click('pause-game');
    const paused=r.run('game.time');
    r.run('update(1/60)');
    if(r.run('game.time')!==paused)throw Error('paused update advanced');
    r.click('resume');
    r.run(`
     pauses++;input.fire=true;
     for(let i=0;i<1200;i++){
      const phase=i%120;
      input.up=phase<65;input.down=phase>=65&&phase<90;input.jump=phase===90;
      if(phase===100)switchWeapon();
      update(1/60);continued+=1/60;
      const p=game.player;
      if(game.lab.wire!==trial||!Number.isFinite(p.x+p.y+p.vx+p.vy))throw Error('state reset or nonfinite');
      if(game.platforms.some(q=>p.x+7>q.x+.001&&p.x-7<q.x+q.w-.001&&p.y+32>q.y+.001&&p.y<q.y+q.h-.001))penetrations++;
      peakObjects=Math.max(peakObjects,game.shots.length+game.enemyShots.length+game.effects.length+game.arsenal.jobs.length+game.arsenal.installations.length);
     }
    `);
   }
  }
  }catch(e){error=e.message}
  const out=r.json(`({t,clear,falls,penetrations,stats:trial.stats,frameFault,kills:game.kills,
    outcome:trial.stats.outcome, x:game.player.x,y:game.player.y,continued,pauses,peakObjects,
    pending:!!trial.pending, climb:!!trial.climb, attached:trial.state==='ATTACHED'})`);
  results.push({course,mode,classId,...out,error,normalSaveUnchanged:save===r.storage.get(SAVE_KEY)&&writes===r.writes.length});
 }
}
mkdirSync(output,{recursive:true});
writeFileSync(output+'/'+(common?'common-':'')+(long?'long-run':'courses')+'.json',JSON.stringify({version:VERSION,results},null,2)+'\n');
console.log(JSON.stringify(results.map(({course,mode,classId,t,clear,falls,penetrations,stats,error})=>({
 course,mode,classId,t:+t.toFixed(2),clear,falls,penetrations,maxChain:stats.maxChain,climbs:stats.climbs,wireShots:stats.wireShots,error
}))));
if(results.some(r=>!r.clear||r.falls||r.error||r.penetrations||r.frameFault||r.stats.numericFaults||!r.normalSaveUnchanged))process.exitCode=1;
