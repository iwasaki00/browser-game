export const INTEGRATION_COURSES=Object.freeze({
 '32':'TRI-ANCHOR CHAIN','33':'DYNAMIC CRUSH','34':'BREAK & RECOVERY',
 '35':'PHASE & COMBAT','36':'ENDURANCE LOOP'
});

const ground=(x,w)=>({x,y:148,w,h:72,wire:false,solid:true});
const block=(id,x,y,w,h,more={})=>({id,x,y,w,h,wire:false,solid:true,...more});

export function extendIntegrationCourse(id,platforms,movers){
 if(id==='33'){
  platforms.push(block('crush-wall',431,88,9,60),block('crush-ceiling',387,40,53,9));
  const target=block('crush-lift',394,94,30,10,{moving:true,wire:true});
  platforms.push(target);movers.push({target,x:target.x,y:target.y,pattern:'VERTICAL',loss:'NEVER'});
 }
 if(id==='33'||id==='36'){
  platforms.push(block('timed-shutter',id==='33'?325:228,73,8,40,{integrationGate:true,active:false}));
 }
 if(id==='34'||id==='36'){
  platforms.push(ground(600,500),
   block('recovery-west-step',527,169,22,51),block('recovery-east-step',576,169,26,51),
   block('recovery-beam',540,64,45,8,{wire:true}),
   block('recovery-overhead',25,18,76,8,{wire:true}));
 }
}

export function createIntegrationTrial(course){
 return {course,events:[],lastRelease:null,previousConnections:0,previousAirContacts:0,stage:null,tick:0,counters:{
  partLosses:0,obstructions:0,pressure:0,ropeBlocked:0,fallRecoveries:0,chains:0,
  lossReconnectionsOnGround:0,lossReconnectionsInAir:0,regenerations:0,phases:0
 }};
}

function note(trial,time,event,detail){
 trial.events.push({tick:trial.tick,time,event,detail});
 if(trial.events.length>48)trial.events.shift();
}

export function updateIntegrationGate(game){
 for(const b of game.platforms){
  if(!b.integrationGate)continue;
  const p=game.player;
  const occupied=p.x+7>b.x&&p.x-7<b.x+b.w&&p.y+32>b.y&&p.y<b.y+b.h;
  b.active=game.time%4>=2.6&&!occupied;
 }
}

export function recordIntegrationStep(game,w){
 const trial=w.movingLab.integration,c=trial.counters,newRelease=w.movingLab.lastRelease;
 const p=game.player;
 trial.tick++;
 const phaseChanges=w.movingLab.boss.phaseChanges;
 if(c.phases!==phaseChanges){
  c.phases=phaseChanges;
  note(trial,game.time,'PHASE',w.movingLab.boss.phase);
 }
 if(newRelease&&trial.lastRelease!==newRelease){
  trial.lastRelease=newRelease;
  note(trial,game.time,'RELEASE',newRelease.reason);
  if(['BOSS_PART_DESTROYED','BOSS_PART_LOST','BOSS_PART_REPLACED','BOSS_PHASE_INVALIDATED'].includes(newRelease.reason)){
   c.partLosses++;trial.stage={time:game.time,air:!p.onGround,landed:p.onGround};
  }
  if(newRelease.reason==='CRUSH_RISK'){c.pressure++;c.obstructions++}
  if(newRelease.reason==='ROPE_OBSTRUCTED'){c.ropeBlocked++;c.obstructions++}
 }
 if(trial.stage&&game.time-trial.stage.time>5)trial.stage=null;
 if(trial.stage&&p.onGround)trial.stage.landed=true;
 if(trial.stage&&!p.onGround){
  trial.stage.air=true;
  if(p.vy>0)trial.stage.descended=true;
 }
 if(p.y>149)trial.inRecovery=true;
 if(trial.inRecovery&&p.onGround&&p.y<=116){
  c.fallRecoveries++;trial.inRecovery=false;note(trial,game.time,'LOWER_ROUTE_EXIT',Math.round(p.x));
 }
 if(w.stats.attached!==trial.previousConnections){
  trial.previousConnections=w.stats.attached;
  if(trial.stage){
   // Keep the F3A chain count as a comparison series. Grounded and
   // uninterrupted airborne connections are separate in the F3A2 series.
   if(trial.stage.air)c.chains++;
   const airborne=!trial.stage.landed&&w.stats.airAttached>trial.previousAirContacts;
   if(airborne)c.lossReconnectionsInAir++;
   else c.lossReconnectionsOnGround++;
   note(trial,game.time,airborne?'LOSS_AIR_REATTACH':'LOSS_GROUND_REATTACH',w.anchor?.type??'UNKNOWN');
   trial.stage=null;
  }
 }
 trial.previousAirContacts=w.stats.airAttached;
}
