import {mkdirSync,writeFileSync} from 'node:fs';
import {runtime} from '../tests/helpers/runtime.mjs';
import {VERSION,SAVE_KEY} from '../js/data.js';

const analyze=process.argv.includes('--scout-analysis');
const outputDirectory=process.argv.includes('--rc1-a')?'wire-action-rc1-a/moving-600sec':process.argv.includes('--f3d')?'wire-campaign-f3d/moving-600sec':process.argv.includes('--f3b')?'moving-platform-f3b':process.argv.includes('--ios-hotfix')?'ios-input-hotfix-i1':process.argv.includes('--f3a2')?'dynamic-integration-f3a2':process.argv.includes('--f3a')?'dynamic-integration-f3a':analyze?'boss-anchor-f2':'moving-anchor-f1';
const out=new URL(`../reports/${outputDirectory}/`,import.meta.url);
mkdirSync(out,{recursive:true});
const rows=[];
for(const [id,watchdog] of [['RANGER',false],['SCOUT',false],['GUARDIAN',false],...(analyze?[['SCOUT',true]]:[])]){
 const r=runtime(null,{debug:true,recordDraw:false,randomSeed:10417});
 r.click('test-lab');r.change('wireClass',id);r.change('movingCourse','22');r.click('moving-start');
 const writes=r.writes.length,save=r.storage.get(SAVE_KEY),start=performance.now();
 r.run(`var f1Long=(()=>{
  const w=activeWire(),p=game.player,lab=w.movingLab,dt=1/60;
  const targets=[...lab.targets.values(),game.platforms.find(t=>t.wire&&!t.moving)];
  const distinct=new Set(),releaseCounts={},transferKinds={};let goal=0,held=0,prevAnchor=null,prevRelease=null;
  let latestAttachment=0,maxError=0,anchorSpeed=0,relativeSpeed=0,overlaps=0,outside=0,peakObjects=0,fireWhileAttached=0,switches=0;
  let previousSlot=p.weaponSlot,observedAirAttachments=0,maxAirConnections=0,airConnections=0,releaseCount=0;
  let lastHit=0,maxGap=0,groundWait=0,airWait=0,steering=0,skips=0,lastSkip=-1000;
  const stallExamples=[];
  for(let n=0;n<36000;n++){
   input.left=input.right=input.up=input.down=input.jump=false;
   input.fire=n%120<60;
   if(w.state==='ATTACHED'){
    if(++held<=10)input.up=true;
    if(held>10&&held<=15)input.down=true;
    if(held>=23){input.jump=true;input.fire=true}
    if(held===17)switchWeapon();
   }else{
    if(held>0){held=0;goal=(goal+1)%targets.length}
    if(n-lastHit>180&&n-lastSkip>180&&${watchdog}){
     goal=(goal+1)%targets.length;lastSkip=n;skips++;
    }
    const next=targets[goal],distance=next.x+next.w/2-p.x;
    if(p.onGround){
     if(Math.abs(distance)>12){input.left=distance<0;input.right=distance>0}
     else input.up=true;
    }
   }
   if(${watchdog}&&p.x>355&&(!p.onGround||w.state==='ATTACHED')&&p.vx>0){
    input.left=true;input.right=false;input.jump=false;
   }
   update(dt);
   maxGap=Math.max(maxGap,n-lastHit);
   if(n-lastHit>180){
    if(p.onGround)groundWait++;else airWait++;
    if(input.left||input.right)steering++;
    if(n%600===0&&stallExamples.length<6)stallExamples.push({n,goal,expected:targets[goal].id??'static',p:[p.x,p.y,p.vx,p.vy],
     expectedX:targets[goal].x+targets[goal].w/2,input:[input.left,input.right,input.up],wire:w.state});
   }
   if(p.weaponSlot!==previousSlot){switches++;previousSlot=p.weaponSlot}
   if(w.stats.attached>latestAttachment){
    latestAttachment=w.stats.attached;lastHit=n;const target=w.target;
    if(target){
     const kind=target.moving?'MOVING':'STATIC';distinct.add(target.id??'static');
     if(prevAnchor&&prevAnchor!==target){const key=(prevAnchor.moving?'MOVING':'STATIC')+' → '+kind;transferKinds[key]=(transferKinds[key]??0)+1}
     prevAnchor=target;
     if(w.stats.airAttached>observedAirAttachments)maxAirConnections=Math.max(maxAirConnections,++airConnections);
     observedAirAttachments=w.stats.airAttached;
    }
   }
   if(p.onGround)airConnections=0;
   if(lab.lastRelease&&prevRelease!==lab.lastRelease){prevRelease=lab.lastRelease;releaseCount++;releaseCounts[prevRelease.reason]=(releaseCounts[prevRelease.reason]??0)+1}
   if(w.anchor?.type==='MOVING_PLATFORM'){
    maxError=Math.max(maxError,w.error??0);
    anchorSpeed=Math.max(anchorSpeed,Math.hypot(w.anchor.vx,w.anchor.vy));
    relativeSpeed=Math.max(relativeSpeed,Math.hypot(p.vx-w.anchor.vx,p.vy-w.anchor.vy));
   }
   if(w.state==='ATTACHED'&&p.shootPose>.10)fireWhileAttached++;
   if(game.platforms.some(t=>t.active!==false&&p.x+7>t.x+1e-6&&p.x-7<t.x+t.w-1e-6&&p.y+32>t.y+1e-6&&p.y<t.y+t.h-1e-6))overlaps++;
   if(p.y<0||p.x<8||p.x>game.world.width-25)outside++;
   peakObjects=Math.max(peakObjects,game.enemies.length+game.shots.length+game.enemyShots.length+game.effects.length+game.arsenal.installations.length);
  }
  return {seconds:game.time,stats:w.stats,anchorIds:[...distinct],transferKinds,releaseCounts,releaseCount,maxAirConnections,
   maxError,anchorSpeed,relativeSpeed,overlaps,outside,peakObjects,switches,fireWhileAttached,fault:!!frameFault,counters:lab.counters,
   ...( ${analyze}?{maxGap,groundWait,airWait,steering,skips,stallExamples}:{} )};
 })()`);
 const result=r.json('f1Long');
 const passed=result.seconds>=599.99&&result.anchorIds.filter(x=>x!=='static').length>=3&&result.transferKinds['MOVING → MOVING']>=20&&
  result.transferKinds['STATIC → MOVING']>0&&result.transferKinds['MOVING → STATIC']>0&&result.overlaps===0&&
  result.outside===0&&!result.fault&&!result.stats.numericFaults&&r.writes.length===writes&&r.storage.get(SAVE_KEY)===save;
 rows.push({class:id,mode:'HYBRID',pass:passed,...result,...(analyze?{watchdog}:{}),normalSaveWrites:r.writes.length-writes,wallMs:Math.round(performance.now()-start)});
 console.log(id,passed?'PASS':'FAIL',result.stats.attached,result.transferKinds,result.overlaps,result.counters);
}
writeFileSync(new URL(analyze?'scout-analysis.json':'long-duration-results.json',out),JSON.stringify({version:VERSION,environment:process.version,dt:1/60,cases:rows},null,2)+'\n');
if(rows.some(row=>!row.pass))process.exitCode=1;
