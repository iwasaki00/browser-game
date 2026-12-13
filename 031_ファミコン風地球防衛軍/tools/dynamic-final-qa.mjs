import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {runtime} from '../tests/helpers/runtime.mjs';
import {VERSION,SAVE_KEY,DEFAULT_SAVE} from '../js/data.js';
import {routeFor} from '../tests/helpers/campaign-routes.mjs';
import {deploy} from './campaign-integration.mjs';

const directory=process.argv.find(arg=>arg.startsWith('--output='))?.slice(9);
const bossCampaign=process.argv.includes('--f3c-campaign');
const campaign=bossCampaign||process.argv.includes('--f3b-campaign');
const invincible=!campaign||!process.argv.includes('--unassisted');
const output=directory?pathToFileURL(resolve(directory)+sep):new URL(bossCampaign?'../reports/boss-campaign-f3c/':campaign?'../reports/moving-platform-f3b/':'../reports/dynamic-integration-f3a2/',import.meta.url);
mkdirSync(output,{recursive:true});
const classes=['RANGER','SCOUT','GUARDIAN'];
const cases=classes.map(classId=>{
 const seed=campaign?{...DEFAULT_SAVE,clearedMissions:['M01','M02','M03']}:null;
 const r=runtime(seed,{debug:!campaign,search:bossCampaign?'?debug=1&selftest=1':undefined,bossCampaignQaFrame:bossCampaign,recordDraw:false,randomSeed:10417});
 if(bossCampaign)r.run(`save=sanitizeSave(${JSON.stringify(seed)})`);
 if(campaign){
  deploy(r,'M04',classId);
  r.run(`Object.assign(game.player,{x:3008,y:140,onGround:true,invuln:${invincible?3600:0}});
   game.time=2;advanceSkyPlatforms({...game,player:{dead:true}},1/60);announceArea(2)`);
 }else{
  r.click('test-lab');r.change('wireClass',classId);r.change('wireProfile','CLASS SPECIFIC');
  r.change('movingCourse','M04-TRANSPORT');r.click('moving-start');
 }
 const base=r.storage.get(SAVE_KEY),writes=r.writes.length;
 r.run(`var transferResult=(()=>{
  const g=game,p=g.player,w=activeWire(),dt=1/60;
  const rows=[],areas=new Set(),releases={};let frames=0,overlaps=0,transientConnections=0,lastRelease,releaseFrame=null,
    touchedGround=false,weaponSwitches=0,tracked=0,lastLength=null,paid=0,reeled=0;
  if(g.lab)g.lab.run=new MissionLabRun(g,findCheckpoint('M04',2,'DEFAULT',false),'C');
  const tick=(dir=0,up=false,down=false,jump=false,fire=true)=>{
   Object.assign(input,{left:dir<0,right:dir>0,up,down,jump,fire,hover:fire});
   const count=w.stats.attached,oldSlot=p.weaponSlot;
   update(dt);frames++;
   if(oldSlot!==p.weaponSlot)weaponSwitches++;
   areas.add(g.area+1);
   if(g.platforms.some(t=>t.active!==false&&t.solid!==false&&p.x+7>t.x+.01&&p.x-7<t.x+t.w-.01&&p.y+32>t.y+.01&&p.y<t.y+t.h-.01))overlaps++;
   if(w.movingLab?.lastRelease&&w.movingLab.lastRelease!==lastRelease){
    lastRelease=w.movingLab.lastRelease;releaseFrame=frames;touchedGround=false;
    const reason=lastRelease.reason;releases[reason]=(releases[reason]??0)+1;
   }
   if(p.onGround)touchedGround=true;
   if(w.stats.attached>count&&!w.anchor)transientConnections++;
   if(w.stats.attached>count&&w.anchor){
    const a=w.anchor;
    rows.push({frame:frames,id:a.targetId,type:a.type,point:[a.x,a.y],vx:a.vx,playerVx:p.vx,relativeVx:p.vx-a.vx,
     releaseFrame,airAtContact:!p.onGround,viaGround:touchedGround,position:[p.x,p.y]});
    lastLength=w.length;
   }else if(w.state==='ATTACHED'){
    if(w.anchor.type==='MOVING_PLATFORM')tracked++;
    if(lastLength!=null){if(down&&w.length>lastLength+.001)paid++;if(up&&w.length<lastLength-.001)reeled++}
    lastLength=w.length;
   }
  };
  const blockedAhead=(dir,includeMoving=false)=>p.onGround&&dir!==0&&g.platforms.some(t=>(includeMoving||!t.moving)&&t.active!==false&&t.solid!==false&&
   p.y+32>t.y+.5&&p.y<t.y+t.h&&(dir>0?p.x+7<=t.x+.05&&p.x+12>=t.x:p.x-7>=t.x+t.w-.05&&p.x-12<=t.x+t.w));
  const aimFor=(id,limit=1200)=>{
   const platform=(g.wireGeometry??g.platforms).find(t=>(t.id??t.wireId)===id);
   for(let i=0;i<limit&&!p.dead;i++){
    if(w.state==='ATTACHED'){
     if(w.anchor?.targetId===id)return true;
     tick(0,false,false,true);tick();continue;
    }
    const center=platform.x+platform.w/2;
    const side=p.x<center?1:-1,edge=side>0?platform.x:platform.x+platform.w;
    const sideCast=platform.moving&&p.y<platform.y;
    const delta=(sideCast?edge-side*8:center)-p.x;
    const ready=sideCast?(edge-p.x)*side>=5&&(edge-p.x)*side<=11:
     p.y+12>platform.y+platform.h&&p.x>platform.x+8&&p.x<platform.x+platform.w-8;
    const eclipsed=!platform.moving&&g.platforms.some(t=>t.moving&&p.x>=t.x-2&&p.x<=t.x+t.w+2&&p.y+12>t.y);
    const dir=w.state==='FIRING'?input.right?1:input.left?-1:0:ready?sideCast?side:0:Math.abs(delta)>1?Math.sign(delta):0;
    tick(dir,ready&&!eclipsed&&['READY','RELEASED','FIRING'].includes(w.state),false,blockedAhead(dir));
   }
   return w.anchor?.targetId===id;
  };
  const operate=()=>{
   for(let i=0;i<8;i++)tick(0,false,true);
   for(let i=0;i<9;i++)tick(0,true);
   const old=p.weaponSlot;switchWeapon();if(old!==p.weaponSlot)weaponSwitches++;
  };
  const release=()=>{tick(0,false,false,true);tick()};
  const first=aimFor('transport-1');
  if(first)operate();
  release();
  const fixed=aimFor('sky-transfer-east',450);
  if(w.anchor)release();
  const second=aimFor('transport-2');
  if(second)operate();
  release();
  const reverse=aimFor('transport-1',1400);
  if(w.anchor)release();
  for(let i=0;i<3500&&!g.bossStarted&&!p.dead;i++)
   tick(1,false,false,blockedAhead(1,true));
  let bossAnchor=null;
  if(${bossCampaign}&&g.bossStarted&&!p.dead){
   tick(0,false,false,false,false);
   for(let i=0;i<600&&!p.dead;i++){
    const bossWire=activeWire(),part=bossWire?.movingLab?.boss?.parts[0];
    if(!part)break;
    if(bossWire.anchor?.type==='BOSS_PART'){
     bossAnchor={target:bossWire.target.partId,x:p.x,y:p.y,hp:p.hp};
     tick(0,false,false,true);
     break;
    }
    const offset=part.x-p.x,aligned=Math.abs(offset)<2;
    const direction=Math.sign(offset);
    tick(aligned?0:direction,aligned&&['READY','RELEASED','FIRING'].includes(bossWire.state),false,blockedAhead(direction,true),false);
   }
  }
  for(let i=0;i<18000&&state==='play'&&!g.player.dead&&!g.bossDefeat;i++){
   ${routeFor('M04')}
   update(dt);frames++;
  }
  for(let i=0;i<210&&state==='play'&&g.bossDefeat&&g.bossDefeat.elapsed<2.8;i++){update(dt);frames++}
  return {classId:p.classId,profile:w.profile,mode:w.mode,frames,gameTime:g.time,first,fixed,second,reverse,
   sameState:game===g,areas:[...areas],position:[p.x,p.y],rows,tracked,paid,reeled,weaponSwitches,
   fires:w.stats.wireShots,failures:w.stats.failed,climbs:w.stats.climbs,falls:w.stats.falls,rescues:g.sky.rescues,transientConnections,
   reachedArea04:areas.has(4),bossStarted:g.bossStarted,defeated:!!g.bossDefeat,
   collapseElapsed:g.bossDefeat?.elapsed,collapseBursts:g.bossDefeat?.bursts,bossAnchor,
   hp:p.hp,hits:w.stats.hits,dead:p.dead,releases,overlaps,fault:!!frameFault,numeric:w.stats.numericFaults};
 })()`);
 r.flush();r.flush();
 if(campaign){
  const result=r.json(`({state,cleared:save.clearedMissions.includes('M04'),unlocked:save.unlockedMissions.includes('M05'),
   achievements:Object.keys(save.achievements??{}).length})`);
  let next=null;
  if(result.state==='result'){
   r.click('mission-select');r.click('select-mission','M05');r.click('deploy');
   next=r.json(`(()=>{
   const initial=game.player.x;input.right=input.fire=true;for(let i=0;i<12;i++)update(1/60);
   return {mission:game.missionId,state,dx:game.player.x-initial,shots:game.shots.length,fault:!!frameFault};
   })()`);
  }
  if(result.state==='gameover'){
   r.click('retry');
   next=r.json(`(()=>{
    const initial=game.player.x;input.right=input.fire=true;for(let i=0;i<12;i++)update(1/60);
    return {mission:game.missionId,state,dx:game.player.x-initial,shots:game.shots.length,
     area:game.area+1,freshHp:game.player.hp===game.player.maxHp,pending:!!activeWire()?.pending,fault:!!frameFault};
   })()`);
  }
  return {...r.json('transferResult'),result,next,normalSaveWrites:r.writes.length-writes,normalSaveUnchanged:base===r.storage.get(SAVE_KEY)};
 }
 const labResult=r.run('game.lab.run.outcome'),resultState=r.run('state');
 r.click('lab-reset');
 const retry=r.json(`(()=>{
  const wire=activeWire(),p=game.player;input.up=input.fire=true;
  for(let i=0;i<18;i++)update(1/60);
  const id=wire?.anchor?.targetId,shots=wire?.stats.wireShots,x=p.x;
  input.up=input.fire=false;input.jump=input.right=true;update(1/60);
  input.jump=false;for(let i=0;i<18;i++)update(1/60);
  return {state,course:wire?.course,id,shots,dx:p.x-x,fault:!!frameFault};
 })()`);
 return {...r.json('transferResult'),labResult,resultState,retry,
  normalSaveWrites:r.writes.length-writes,normalSaveUnchanged:base===r.storage.get(SAVE_KEY)};
});
writeFileSync(new URL(invincible?'m04-platform-transfer-results.json':'m04-live-encounters.json',output),JSON.stringify({version:VERSION,invincible,cases},null,2)+'\n');
for(const row of cases)console.log(row.classId,row.rows.map(s=>s.id),row.reachedArea04,row.overlaps,row.position);
if(campaign){
 if(cases.some(row=>row.overlaps||row.fault||!invincible&&row.dead&&(row.result.state!=='gameover'||row.next?.mission!=='M04'||
  row.next.area!==1||!row.next.freshHp||row.next.pending||row.next.dx<=0||!row.next.shots||row.next.fault)||
  bossCampaign&&(!row.normalSaveUnchanged||row.normalSaveWrites)||
  invincible&&(!row.first||!row.second||!row.fixed||!row.reachedArea04||!row.defeated||bossCampaign&&!row.bossAnchor||
   !row.result.cleared||!row.result.unlocked||row.result.state!=='result'||row.next?.mission!=='M05'||row.next.dx<=0||!row.next.shots||row.next.fault)))
  process.exitCode=1;
 process.exit();
}
if(cases.some(row=>!row.first||!row.fixed||!row.second||!row.reverse||!row.sameState||
 !row.reachedArea04||!row.bossStarted||row.labResult!=='BOSS_DEFEATED'||row.retry.id!=='transport-1'||
 row.collapseElapsed<2.8||!row.retry.shots||row.retry.dx<=5||row.retry.fault||row.overlaps||row.numeric||
 row.fault||row.normalSaveWrites||!row.normalSaveUnchanged))
 process.exitCode=1;

const guardianRoutes=['STATIC_TO_STATIC','BOSS_TO_MOVING'].map(route=>{
 const r=runtime(null,{debug:true,recordDraw:false,randomSeed:10417});
 r.click('test-lab');r.change('wireClass','GUARDIAN');r.change('integrationCourse','32');r.click('integration-start');
 return r.json(`(()=>{
  const route='${route}',p=game.player,w=activeWire(),dt=1/60,connections=[];
  const phase=(targetX,expected)=>{
   let release=null,grounded=false;
   for(let frame=0;frame<1000;frame++){
    const target=targetX();
    const before=w.stats.attached;
    const already=w.state==='ATTACHED';
    if(already){input.up=input.left=input.right=false;input.jump=true}
    else{
     input.jump=false;
     const offset=target-p.x,aligned=Math.abs(offset)<3;
     input.left=!aligned&&offset<0;input.right=!aligned&&offset>0;
     input.up=aligned&&w.state!=='RETRACTING'&&w.wait===0;
    }
    update(dt);
    if(already&&w.state!=='ATTACHED'){release=game.time;grounded=p.onGround}
    if(release!=null&&p.onGround)grounded=true;
    if(w.stats.attached>before){
     connections.push({id:w.anchor.targetId,type:w.anchor.type,tick:Math.round(game.time/dt),
      groundSinceRelease:release==null?null:grounded,inAir:!p.onGround,position:[p.x,p.y]});
     return w.anchor.targetId.includes(expected);
    }
   }
   return false;
  };
  const deck=game.platforms.find(t=>t.id==='boss-lab-deck');
  const first=route==='STATIC_TO_STATIC'?phase(()=>248,'boss-lab-beam'):phase(()=>64,':WEST');
  const next=first&&(route==='STATIC_TO_STATIC'?phase(()=>606,'boss-lab-beam-east'):phase(()=>deck.x+deck.w/2,'boss-lab-deck'));
  return {route,first,next,connections,position:[p.x,p.y],fault:!!frameFault,numeric:w.stats.numericFaults};
 })()`);
});
writeFileSync(new URL('guardian-routes.json',output),JSON.stringify({version:VERSION,guardianRoutes},null,2)+'\n');
console.log(guardianRoutes.map(x=>[x.route,x.first,x.next,x.connections]));
if(guardianRoutes.some(row=>!row.first||!row.next||row.fault||row.numeric||row.connections[1]?.groundSinceRelease!==true))
 process.exitCode=1;

