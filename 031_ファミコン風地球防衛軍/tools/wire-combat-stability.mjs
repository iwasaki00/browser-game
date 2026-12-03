import {mkdirSync,writeFileSync} from 'node:fs';
import {runtime} from '../tests/helpers/runtime.mjs';
import {SAVE_KEY,VERSION} from '../js/data.js';
const results=[];
for(const mode of ['CLASSIC','PHYSICS','HYBRID'])for(const classId of ['RANGER','SCOUT','GUARDIAN']){
 const r=runtime(null,{debug:true,recordDraw:false}),before=r.storage.get(SAVE_KEY),writes=r.writes.length;
 r.click('test-lab');r.change('labPreset',classId);r.change('wireMode',mode);r.change('wireCourse','05');r.click('wire-start');
 // Full existing update path: input only, no retry, no coordinate or anchor writes.
 r.run(`var wt=0,swAt=2,peakObjects=0,turns=0,previousRight=true,oldWire=game.lab.wire;input.fire=true;
 while(wt<600){const dt=Math.min(wt%1<.5?1/30:1/144,600-wt),phase=wt%2;input.right=wt%20<15;input.left=!input.right;if(input.right!==previousRight){turns++;previousRight=input.right}input.up=phase<1.2;input.down=phase>1.5;input.jump=game.lab.wire.state==='ATTACHED'&&phase>1;if(wt>=swAt){switchWeapon();swAt+=2}update(dt);wt+=dt;
 if(game.lab.wire!==oldWire)throw Error('trial reset');if(!Number.isFinite(game.player.x+game.player.y+game.player.vx+game.player.vy))throw Error('nonfinite');peakObjects=Math.max(peakObjects,game.shots.length+game.effects.length+game.enemyShots.length+game.arsenal.jobs.length+game.arsenal.installations.length);if(peakObjects>2000)throw Error('unbounded combat objects');}
 `);
 results.push({mode,classId,...r.json('({seconds:wt,state,connections:oldWire.stats.attached,releases:oldWire.stats.releases,numericFaults:oldWire.stats.numericFaults,peakObjects,turns,weaponSlot:game.player.weaponSlot,aliveEnemies:game.enemies.filter(e=>!e.dead).length})'),normalSaveUnchanged:r.storage.get(SAVE_KEY)===before,storageWrites:r.writes.length-writes,note:'Node VM full update, fire held, switch every 2s, direction reversal, variable dt, no render/RAF/page lifecycle; not a course-clear test.'});
}
mkdirSync('reports/wire-technique',{recursive:true});writeFileSync('reports/wire-technique/combat-stability.json',JSON.stringify({version:VERSION,results},null,2)+'\n');
console.log(JSON.stringify({runs:results.length,numericFaults:results.reduce((s,r)=>s+r.numericFaults,0),normalSaveUnchanged:results.every(r=>r.normalSaveUnchanged&&r.storageWrites===0),peakObjects:Math.max(...results.map(r=>r.peakObjects))}));
