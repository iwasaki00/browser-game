import {mkdirSync,writeFileSync} from 'node:fs';
import {runtime} from '../tests/helpers/runtime.mjs';
import {routeFor} from '../tests/helpers/campaign-routes.mjs';
import {deploy,drive} from './campaign-integration.mjs';
import {DEFAULT_SAVE,MISSIONS,WEAPONS,VERSION} from '../js/data.js';

const ids=MISSIONS.map(m=>m.id),seed=11001008,bindings=['RANGER','GUARDIAN','SCOUT','WING'];
const modes=['BASELINE','REACTIVE','REACTIVE_WIRE','NO_WIRE','WING'];
const results=[],directory='reports/wire-campaign-e5';
mkdirSync(directory,{recursive:true});

// Reads simulation state solely to decide which existing input to press.
const reactive=`
const weaponOriginX=p.x+(p.face>0?18:-3),weaponOriginY=p.y+13;
const urgent=nearestEnemy(game.enemies.filter(e=>!e.fixedDevice&&!isBoss(e)&&e.active!==false),p.x,p.y+16,82);
const designated=game.enemies.find(e=>!e.dead&&isBoss(e));
if(urgent&&!designated&&!game.midbossAlive){
 const dx=urgent.x-weaponOriginX,dy=urgent.y+urgent.h/2-weaponOriginY,length=Math.hypot(dx,dy)||1;
 input.touchDx=dx/length;input.touchDy=dy/length;
 if(Math.abs(urgent.x-p.x)<45&&Math.abs(urgent.y-p.y)<24){
  const toward=Math.sign(urgent.x-p.x)||1;
  input.right=toward<0;input.left=toward>0;
 }
}
const shot=game.enemyShots.find(s=>{
 const dx=s.x-p.x,dy=s.y-p.y-16;
 if(dx*s.vx>=0||Math.abs(s.vx)<1)return false;
 const t=-dx/s.vx;
 return t<=.34&&Math.abs(dy+s.vy*t)<22;
});
const plan=designated?.attackPlan;
const zone=plan?.zones?.find(z=>Math.abs(z.x-p.x)<z.w/2+9&&z.y<p.y+32&&p.y<z.y+z.h);
if(zone&&designated.warningLeft>.1){
 if(zone.y>=116&&p.onGround){input.jump=true;input.up=p.classId==='WING'}
 else if(zone.y<116){input.left=p.x<zone.x;input.right=!input.left;}
}
if(shot||urgent&&Math.abs(urgent.x-p.x)<25&&Math.abs(urgent.y-p.y)<20){
 if(p.onGround){input.jump=true;input.up=p.classId==='WING'}
 else if(p.classId==='WING'&&p.y>65&&p.energy>8)input.up=true;
}
`;
const useWire=`
if(p.classId!=='WING'&&game.campaignWire){
 const w=game.campaignWire;
 if(w.state==='ATTACHED'){input.up=!zone||zone.y>=116;input.jump=tick%360===180||!!zone&&zone.y<116;}
 else if(w.state==='READY'&&shot&&!zone&&tick%60<10&&game.platforms.some(b=>b.wire&&b.active!==false&&
  p.x>b.x+4&&p.x<b.x+b.w-4&&p.y+12>b.y+b.h&&p.y+12-b.y-b.h<w.settings.max)){
  input.up=true;input.left=input.right=false;
 }
}
`;
const audit=`
tick++;
const fault=!!frameFault;
if(fault)faultFrames++;
if(Math.abs(p.x-lastX)<.1&&Math.abs(p.y-lastY)<.1)still++;else still=0;
maxStill=Math.max(maxStill,still);if(still===180)stallCount++;
lastX=p.x;lastY=p.y;
if(p.vy>0&&p.y>160)fallFrames++;
lastAction={up:input.up,down:input.down,left:input.left,right:input.right,jump:input.jump,fire:input.fire};
`;

function run(mission,classId,mode,randomSeed){
 const r=runtime({...DEFAULT_SAVE,clearedMissions:ids,unlocked:WEAPONS.map(w=>w.id)},
  {recordDraw:false,randomSeed,debug:mode==='NO_WIRE'});
 if(mode==='NO_WIRE'){
  r.click('start');r.click('select-mission',mission);r.click('select-class',undefined,classId);
  r.get('campaignWireSwitch').listeners.change[0]({target:{checked:false}});r.click('deploy');
 }else deploy(r,mission,classId,['A-01','S-02']);
 r.run(`var tick=0,maxStill=0,still=0,stallCount=0,fallFrames=0,faultFrames=0,lastX=64,lastY=116,lastAction=null;
  var hitsGiven=0,uses=0,damageGiven=0,hitEvents=[];
  const previousHit=CampaignRun.prototype.hit,previousUse=CampaignRun.prototype.use;
  CampaignRun.prototype.hit=function(save,id,dmg){hitsGiven++;damageGiven+=dmg;return previousHit.apply(this,arguments)};
  CampaignRun.prototype.use=function(){uses++;return previousUse.apply(this,arguments)};
  const gameHurt=hurtPlayer;
  hurtPlayer=function(amount,sourceX){const hp=game.player.hp;gameHurt(amount,sourceX);
   if(game.player.hp<hp&&hitEvents.length<64)hitEvents.push({x:game.player.x,y:game.player.y,sourceX,amount:hp-game.player.hp,
    contacts:game.enemies.filter(e=>!e.dead&&Math.abs(e.x-game.player.x)<32).map(e=>e.type),
    threats:game.enemyShots.filter(s=>Math.hypot(s.x-game.player.x,s.y-game.player.y-16)<26).map(s=>s.kind??'projectile')});
  };`);
 const start=performance.now();
 const controller=routeFor(mission)+(mode==='BASELINE'?'':reactive)+(mode==='REACTIVE_WIRE'?useWire:'')+audit;
 let output;
 try{
  output=drive(r,mission,{maxSeconds:600,controller});
 }catch(error){
  return {testId:`NORMAL-${mission}-${mode}`,mission,classId,mode,seed:randomSeed,status:'FAIL',endingReason:'ENGINE_ERROR',error:error.message};
 }
 const raw=r.json(`({vx:game.player.vx,vy:game.player.vy,hitEvents,uses,hitsGiven,damageGiven,fallFrames,
  faultFrames,stallCount,maxStill,lastAction,phase:game.enemies.find(isBoss)?.form??game.enemies.find(isBoss)?.hpPhase??null,
  wireStats:game.campaignWire?.stats??game.wireSummary??null,
  rescueCount:(game.coast??game.sky??game.mobile??game.living??game.mothership??game.finalDefense)?.rescues??0,
  gates:game.platforms.filter(b=>b.gate).map(b=>({id:b.gate,closed:b.active!==false}))})`);
 const p=output.lastHit;
 const endingReason=output.bossDefeated?'CLEARED':raw.faultFrames?'ENGINE_ERROR':output.hp<=0?'HP_DEPLETED':
  raw.maxStill>600?'STUCK':output.bossReached?'BOSS_NOT_DEFEATED':output.seconds>=599?'TIMEOUT':'UNKNOWN';
 const last=raw.hitEvents.at(-1);
 const inferred=endingReason!=='HP_DEPLETED'?null:last?.threats.length?'projectile overlap':
  last?.contacts.length?'enemy within 32px at last hit':'unknown attack source';
 return {testId:`NORMAL-${mission}-${mode}-${randomSeed}`,mission,classId,mode,seed:randomSeed,settings:{density:'STANDARD',
  weapons:['A-01','S-02'],initialInvulnerability:0,maxSeconds:600,assist:false},status:output.bossDefeated?'PASS':'NOT_CLEARED',
  endingReason,inferred,deathAt:p,elapsedMs:Math.round(performance.now()-start),...output,...raw};
}

const seeds=process.argv.includes('--second-seed')?[seed,27182818]:[seed];
for(const key of seeds)for(const [i,mission] of ids.entries())for(const mode of modes){
 if(key!==seed&&mode!=='REACTIVE_WIRE')continue;
 const row=run(mission,mode==='WING'?'WING':bindings[i%4],mode,key);
 results.push(row);
 console.log(row.testId,row.endingReason,row.area,row.kills,row.hp,row.inferred);
 writeFileSync(directory+'/normal-sim-comparison.json',JSON.stringify({version:VERSION,results},null,2)+'\n');
}
if(results.some(r=>r.endingReason==='ENGINE_ERROR'))process.exitCode=1;
