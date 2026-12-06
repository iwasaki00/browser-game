import {mkdirSync,writeFileSync} from 'node:fs';
import {runtime} from '../tests/helpers/runtime.mjs';
import {deploy} from './campaign-integration.mjs';
import {VERSION} from '../js/data.js';

const classes=['RANGER','SCOUT','GUARDIAN'],repeated=[],continuous=[];
for(const id of classes){
 for(const [technique,mission,x,y,vy] of [
  ['ledge','M01',513,116,0],['wall','M02',1623,67,0],['recovery','M02',80,72,170]
 ]){
  const r=runtime({version:2,clearedMissions:['M01']},{recordDraw:false});
  deploy(r,mission,id);
  const out=r.json(`(()=>{
   let passes=0,errors=0,penetrations=0;
   const tiles=game.platforms;
   for(let trial=0;trial<100;trial++){
    const p={...game.player,x:${x},y:${y},vy:${vy},onGround:${y}===116},w=freshCampaignWire(p.classId);
    try{
     for(let n=0;n<120;n++){
      moveWire(p,{up:true,right:${vy}===0},tiles,w,n%4===0?1/30:1/144);
      if(tiles.some(o=>o.active!==false&&p.x+7>o.x+.001&&p.x-7<o.x+o.w-.001&&p.y+32>o.y+.001&&p.y<o.y+o.h-.001))penetrations++;
     }
     if(w.stats.numericFaults)errors++;
     if(${technique==='ledge'?'w.stats.climbs>0':technique==='wall'?'w.stats.wallDistance>10':'w.stats.recoveries>0'})passes++;
    }catch{errors++}
   }
   return {passes,failures:100-passes,errors,penetrations};
  })()`);
  repeated.push({id,technique,mission,x,y,vy,...out});
 }
 const r=runtime({version:2,clearedMissions:['M01']},{recordDraw:false});
 deploy(r,'M02',id);
 r.run(`
  var w=game.campaignWire,t=0,peakObjects=0,nan=0,penetrations=0,velocity=0;
  game.player.invuln=3600;
  input.aimMode='touch';input.touchDx=1;input.touchDy=0;input.fire=true;
  var previousRelease=0,swappedAt=-2;
  while(t<600){
   const p=game.player,dt=Math.min(t%1<.5?1/30:1/144,600-t),phase=t%1.7;
   input.left=w.state==='ATTACHED'&&p.x>145;input.right=w.state==='ATTACHED'&&p.x<90;
   input.up=phase<.75||phase>=.90&&phase<1.30;
   input.down=phase>=1.30&&phase<1.42;
   input.jump=phase>=.76&&phase<.84||phase>=1.45&&phase<1.53;
   if(w.stats.releases!==previousRelease){previousRelease=w.stats.releases;input.up=false}
   if(t-swappedAt>=2){switchWeapon();swappedAt=t}
   update(dt);t+=dt;
   if(game.campaignWire!==w)throw Error('wire replaced during continuous trial');
   if(!Number.isFinite(p.x+p.y+p.vx+p.vy))nan++;
   if(game.platforms.some(o=>o.active!==false&&p.x+7>o.x+.001&&p.x-7<o.x+o.w-.001&&p.y+32>o.y+.001&&p.y<o.y+o.h-.001))penetrations++;
   peakObjects=Math.max(peakObjects,game.shots.length+game.enemyShots.length+game.effects.length);
   velocity=Math.max(velocity,Math.hypot(p.vx,p.vy));
  }
 `);
 continuous.push({id,...r.json('({seconds:t,peakObjects,nan,penetrations,velocity,stats:w.stats})')});
}
const out={version:VERSION,repeated,continuous};
const output=process.argv.find(arg=>arg.startsWith('--output='))?.slice(9)??(process.argv.includes('--e5')?'reports/wire-campaign-e5/e1-stability-regression.json':
 process.argv.includes('--e4')?'reports/wire-campaign-e4/e1-stability-regression.json':
 process.argv.includes('--e3')?'reports/wire-campaign-e3/e1-stability-regression.json':
 process.argv.includes('--e2')?'reports/wire-campaign-e2/e1-stability-regression.json':'reports/wire-campaign-e1/stability.json');
mkdirSync(output.slice(0,output.lastIndexOf('/')),{recursive:true});
writeFileSync(output,JSON.stringify(out,null,2)+'\n');
console.log(JSON.stringify({repeated,continuous:continuous.map(r=>[r.id,r.stats.attached,r.stats.releases,r.stats.reHits,r.stats.recoveries,r.penetrations,r.nan,r.peakObjects])}));
if(repeated.some(r=>r.passes!==100||r.failures||r.errors||r.penetrations))process.exitCode=1;
