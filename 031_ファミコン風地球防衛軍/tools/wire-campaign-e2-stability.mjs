import {mkdirSync,writeFileSync} from 'node:fs';
import {runtime} from '../tests/helpers/runtime.mjs';
import {VERSION,SAVE_KEY} from '../js/data.js';

const results=[];
for(const [mission,cx] of [['M03',675],['M04',4280]])for(const id of ['RANGER','SCOUT','GUARDIAN']){
 const r=runtime(null,{debug:true,recordDraw:false}),normal=r.storage.get(SAVE_KEY),writes=r.writes.length;
 r.click('test-lab');r.change('labPreset',id);r.change('labValidation','C');
 r.change('labStageMission',mission);
 if(mission==='M04')r.change('labStageArea','3');
 r.change('labCampaignWire','',true);
 r.click('lab-stage-start');
 r.run(`
  var t=0,penetrations=0,peak=0,maxSpeed=0,swaps=0,frames=0;
  var leftOutside=0,rightOutside=0,topOutside=0,bottomOutside=0;
  const cx=${cx},p=game.player,w=game.campaignWire;
  p.x=cx;update(1/60);
  input.aimMode='touch';input.touchDx=1;input.touchDy=0;input.fire=true;
  var nextSwap=2,extrema=[p.x,p.x],payFrames=0,reelFrames=0;
  while(t<600){
   const dt=Math.min(600-t,t%1<.5?1/30:1/144),phase=t%1.8;
   input.left=p.x>cx+14;
   input.right=p.x<cx-14;
   input.up=phase<.72||phase>=.91&&phase<1.25;
   input.down=phase>=1.25&&phase<1.42;
   input.jump=phase>=.75&&phase<.85||phase>=1.48&&phase<1.56;
   if(t>=nextSwap){const slot=p.weaponSlot;switchWeapon();if(p.weaponSlot!==slot)swaps++;nextSwap+=2}
   if(w.state==='ATTACHED'){if(input.up)reelFrames++;if(input.down)payFrames++}
   update(dt);t+=dt;frames++;
   if(game.campaignWire!==w)throw Error('trial or wire unexpectedly replaced');
   if(!Number.isFinite(p.x+p.y+p.vx+p.vy))throw Error('nonfinite position or velocity');
   maxSpeed=Math.max(maxSpeed,Math.hypot(p.vx,p.vy));
   extrema=[Math.min(extrema[0],p.x),Math.max(extrema[1],p.x)];
   const tiles=game.wireGeometry??game.platforms;
   if(tiles.some(o=>o.active!==false&&p.x+7>o.x+.001&&p.x-7<o.x+o.w-.001&&p.y+32>o.y+.001&&p.y<o.y+o.h-.001))penetrations++;
   peak=Math.max(peak,game.shots.length+game.enemyShots.length+game.effects.length+game.arsenal.jobs.length+game.arsenal.installations.length);
   const bounds=viewBounds(game.camera,view.zoom);
   if(p.x<bounds.left)leftOutside++;
   if(p.x>bounds.right)rightOutside++;
   if(p.y+32<bounds.top)topOutside++;
   if(p.y>bounds.bottom)bottomOutside++;
  }
  var beforePauseStats={...w.stats};
 `);
 r.click('pause-game');
 const sample=r.json('({t,frames,extrema,maxSpeed,penetrations,peak,swaps,payFrames,reelFrames,leftOutside,rightOutside,topOutside,bottomOutside,stats:beforePauseStats,pendingAfterPause:!!w.pending})');
 results.push({id,mission,...sample,normalSaveUnchanged:r.storage.get(SAVE_KEY)===normal&&r.writes.length===writes});
 console.log(mission,id,JSON.stringify([sample.stats.attached,sample.stats.releases,sample.stats.reHits,sample.stats.recoveries,sample.penetrations,sample.maxSpeed,sample.stats.numericFaults,sample.peak]));
}
mkdirSync('reports/wire-campaign-e2',{recursive:true});
writeFileSync('reports/wire-campaign-e2/stability.json',JSON.stringify({version:VERSION,results},null,2)+'\n');
if(results.some(r=>r.penetrations||r.stats.numericFaults||!r.normalSaveUnchanged||r.pendingAfterPause||r.stats.attached<100))process.exitCode=1;
