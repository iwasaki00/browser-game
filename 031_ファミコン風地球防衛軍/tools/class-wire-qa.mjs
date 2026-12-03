import {mkdirSync,writeFileSync} from 'node:fs';
import {runtime} from '../tests/helpers/runtime.mjs';
import {SAVE_KEY,VERSION,WORLD} from '../js/data.js';
import {CLASS_WIRE_CLASSES,createClassWire,moveWire,wireCourse} from '../js/wire.js';

const modes=['CLASSIC','PHYSICS','HYBRID'];
function measure(id){
 const course=wireCourse('11'),w=createClassWire('HYBRID',id);
 const p={...course.start,classId:id,vx:0,vy:0,onGround:true,world:{...WORLD,ground:course.ground}};
 const tick=(input,n)=>{for(let i=0;i<n;i++)moveWire(p,input,course.platforms,w,1/120)};
 tick({up:true},132);
 const highest=w.stats.highest;
 tick({right:true},24);
 tick({},480);
 return {id,settings:w.settings,highest,shotSeconds:w.stats.flightTime,reel50Seconds:w.stats.reel50,
  settlingSeconds:w.stats.quietTime,peakSwing:w.stats.maxSwingSpeed};
}
function enter(course,mode,id,profile='CLASS SPECIFIC'){
 const r=runtime(null,{debug:true,recordDraw:false});
 r.click('test-lab');r.change('wireClass',id);r.change('wireMode',mode);
 r.change('wireProfile',profile);r.change('wireCourse',course);r.click('wire-start');
 return r;
}
const watch=`
 const p=game.player;
 if(game.lab.wire!==trial)throw Error('trial reset');
 if(!Number.isFinite(p.x+p.y+p.vx+p.vy))throw Error('nonfinite physics');
 if(p.y>trial.fallY)falls++;
 if(game.platforms.some(q=>q.active!==false&&p.x+7>q.x+.001&&p.x-7<q.x+q.w-.001&&p.y+32>q.y+.001&&p.y<q.y+q.h-.001))penetrations++;
 `;
function gap(id){
 const r=enter('09','HYBRID',id);
 r.run(`
  var trial=game.lab.wire,t=0,falls=0,penetrations=0,clear=false,upAfter=-1;
  const guardian=game.player.classId==='GUARDIAN';
  while(t<25){
   const p=game.player,dt=1/90;
   input.right=true;
   input.jump=trial.state==='ATTACHED'&&trial.length<trial.settings.min+(guardian?35:10)&&p.x>trial.anchor.x+(guardian?7:4);
   input.up=t>upAfter;
   if(input.jump||['READY','RELEASED'].includes(trial.state)&&trial.upHeld){input.up=false;upAfter=t+.025}
   if(trial.stats.attached===0){input.up=p.x>=172&&input.up;input.right=p.x<172||p.x>=190}
   if(guardian&&p.onGround&&p.x>365&&p.x<1160&&trial.state!=='ATTACHED')input.jump=true;
   if(p.x>1160){input.up=false;input.jump=trial.state==='ATTACHED'}
   update(dt);t+=dt;
   {${watch}}
   if(falls)break;
   if(p.x>=trial.goal&&p.onGround){clear=true;break}
  }
 `);
 return {id,...r.json('({t,clear,falls,penetrations,x:game.player.x,stats:trial.stats})')};
}
function wall(id){
 const mode=id==='GUARDIAN'?'CLASSIC':'HYBRID',r=enter('07',mode,id);
 const [approach,height,back]=id==='RANGER'?[181,115,231]:id==='SCOUT'?[181,123,231]:[171,96,242];
 r.run(`
  var trial=game.lab.wire,t=0,falls=0,penetrations=0,phase=0,anchors=[];
  while(t<12&&!trial.stats.climbs){
   const p=game.player;
   input.up=input.right=input.left=input.jump=false;
   if(phase===0){input.right=true;if(p.x>=${approach})phase=1}
   else if(phase===1){
    input.up=input.right=true;
    if(trial.state==='ATTACHED'&&trial.target.x===270&&p.y<${height}){anchors.push(trial.anchor.y);phase=2}
   }else if(phase===2){input.jump=input.left=true;phase=3}
   else if(phase===3){input.left=true;if(p.x<${back})phase=4}
   else{
    input.right=input.up=true;
    if(trial.state==='ATTACHED'&&trial.target.x===270&&anchors.length===1)anchors.push(trial.anchor.y);
   }
   update(1/120);t+=1/120;
   {${watch}}
   if(falls)break;
  }
 `);
 return {id,mode,...r.json('({t,anchors,falls,penetrations,x:game.player.x,y:game.player.y,stats:trial.stats})')};
}
function chain(mode,id,course='12'){
 const r=enter(course,mode,id);
 r.run(`
  var trial=game.lab.wire,t=0,falls=0,penetrations=0,clear=false,upAfter=-1;
  const combined=trial.course==='14',heavy=combined&&game.player.classId==='GUARDIAN';
  input.fire=true;input.aimMode='touch';input.touchDx=1;input.touchDy=0;
  while(t<40){
   const p=game.player;
   input.right=combined||t>.5;
   input.jump=trial.state==='ATTACHED'&&trial.length<trial.settings.min+(combined?3:1)&&p.x>trial.anchor.x+(heavy?1:trial.mode==='HYBRID'?5:7);
   input.up=t>upAfter;
   if(input.jump||['READY','RELEASED'].includes(trial.state)&&trial.upHeld){input.up=false;upAfter=t+(heavy ? .09 : .02)}
   if(combined&&p.onGround&&p.x>80&&trial.state!=='ATTACHED')input.jump=true;
   if(heavy&&p.x>=1609&&p.x<1620&&p.y>35){
    input.right=false;
    if(trial.state==='ATTACHED'&&(trial.target.x===1620||trial.anchor.x<1602)){input.jump=true;input.up=false}
   }
   if(p.x>trial.goal){input.up=false;input.jump=trial.state==='ATTACHED'}
   update(1/120);t+=1/120;
   {${watch}}
   if(falls)break;
   if(p.x>=trial.goal&&p.onGround){clear=true;break}
  }
 `);
 return {id,mode,...r.json('({t,clear,falls,penetrations,stats:trial.stats})')};
}
function endurance(mode,id){
 const r=enter('13',mode,id),before=r.storage.get(SAVE_KEY),writes=r.writes.length;
 r.run(`
  var trial=game.lab.wire,t=0,falls=0,penetrations=0,peak=0,swapAt=2,side=1;
  input.fire=true;input.aimMode='touch';input.touchDx=1;input.touchDy=0;
  while(t<600){
   const dt=Math.min(t%1<.5?1/30:1/144,600-t),phase=t%2;
   if(game.player.x<42)side=1;
   if(game.player.x>178)side=-1;
   input.right=side===1;input.left=side===-1;
   if(trial.state!=='ATTACHED')input.right=input.left=false;
   input.up=phase<1.1;input.down=phase>=1.1&&phase<1.5;
   input.jump=phase>=1.5&&phase<1.6;
   if(t>=swapAt){switchWeapon();swapAt+=2}
   update(dt);t+=dt;
   {${watch}}
   peak=Math.max(peak,game.shots.length+game.enemyShots.length+game.effects.length+game.arsenal.jobs.length+game.arsenal.installations.length);
  }
 `);
 return {mode,id,...r.json('({t,falls,penetrations,peak,stats:trial.stats})'),
  saveUnchanged:before===r.storage.get(SAVE_KEY)&&writes===r.writes.length};
}

const results={version:VERSION,identical:CLASS_WIRE_CLASSES.map(measure),
 course09:CLASS_WIRE_CLASSES.map(gap),course07:CLASS_WIRE_CLASSES.map(wall),
 course12:modes.flatMap(mode=>CLASS_WIRE_CLASSES.map(id=>chain(mode,id))),
 course14:CLASS_WIRE_CLASSES.map(id=>chain('HYBRID',id,'14')),
 endurance:modes.flatMap(mode=>CLASS_WIRE_CLASSES.map(id=>endurance(mode,id)))};
mkdirSync('reports/class-wire-system',{recursive:true});
writeFileSync('reports/class-wire-system/results.json',JSON.stringify(results,null,2)+'\n');
console.log(JSON.stringify({course09:results.course09.map(r=>[r.id,r.clear,r.t,r.x]),
 course07:results.course07.map(r=>[r.id,r.stats.climbs,r.anchors]),
 course12:results.course12.map(r=>[r.id,r.mode,r.clear,r.stats.maxChain]),
 course14:results.course14.map(r=>[r.id,r.clear,r.t,r.stats.climbs]),
 endurance:results.endurance.map(r=>[r.id,r.mode,r.stats.attached,r.stats.maxChain,r.falls,r.penetrations,r.stats.numericFaults,r.saveUnchanged])}));
if([...results.course09,...results.course12,...results.course14].some(r=>!r.clear)||
 results.course07.some(r=>r.stats.climbs!==1||!(r.anchors[1]<r.anchors[0]))||
 [...results.course07,...results.course09,...results.course12,...results.course14,...results.endurance].some(r=>r.falls||r.penetrations||r.stats.numericFaults)||
 results.endurance.some(r=>!r.saveUnchanged||r.stats.attached<100))process.exitCode=1;
