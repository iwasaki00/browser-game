import {mkdirSync,writeFileSync} from 'node:fs';
import {MISSIONS,VERSION,SAVE_KEY,WEAPONS,DEFAULT_SAVE} from '../js/data.js';
import {runtime} from '../tests/helpers/runtime.mjs';
import {deploy} from './campaign-integration.mjs';

const reportDir=process.argv.find(arg=>arg.startsWith('--output='))?.slice(9)??'reports/wire-campaign-e5';
const classes=['RANGER','SCOUT','GUARDIAN'],seed=11001008;
mkdirSync(reportDir,{recursive:true});
const save=(file,results)=>writeFileSync(reportDir+'/'+file+'.json',
 JSON.stringify({version:VERSION,seed,environment:`Node ${process.version} / ${process.platform}`,results},null,2)+'\n');
function sortie(mission,id){
 const clearedMissions=MISSIONS.slice(0,MISSIONS.findIndex(m=>m.id===mission)).map(m=>m.id);
 const r=runtime({...DEFAULT_SAVE,clearedMissions,unlocked:WEAPONS.map(w=>w.id)},{recordDraw:false,randomSeed:seed});
 deploy(r,mission,id);
 return r;
}

const contacts={
 M01:[[513,116,1],[1201,116,1],[2689,116,1],[3476,116,1],[4235]],
 M02:[[100],[950],[2175,40],[3450],[4650]],
 M03:[[650],[1593,116,1],[2761],[4026],[5534]],
 M04:[[586],[1574],[2868],[4272],[6254]],
 M05:[[650],[1520,92],[3200],[4720],[6920]],
 M06:[[350],[1550],[3250],[5000],[7070]],
 M07:[[575],[1810],[3530],[5420],[7850]],
 M08:[[380],[1830],[3775],[5820],[8480]]
};
function contactMatrix(){
 const results=[];
 for(const [mission,areas] of Object.entries(contacts))for(const id of classes)for(const [area,[x,y=116,side=0]] of areas.entries()){
  const r=sortie(mission,id),start=performance.now();
  r.run(`game.area=${area};const p=game.player;Object.assign(p,{x:${x},y:${y},invuln:3600,onGround:true});
   game.director.stopped=true;
   if(game.area===4&&p.x>({M01:4100,M02:4780,M03:5480,M04:6200,M05:6840,M06:7000,M07:7760,M08:8380})[game.missionId]){
    startBoss();update(1/60);
   }
   const w=game.campaignWire;input.up=true;input.right=${side===1};
   for(let i=0;i<44&&w.state!=='ATTACHED';i++)update(1/60);
   var hit=w.target?.wireId??null,initial=w.length??null;
   input.up=input.right=false;input.down=true;
   for(let i=0;i<10&&w.state==='ATTACHED';i++)update(1/60);
   var longer=w.length??null;input.down=false;input.up=true;
   for(let i=0;i<12&&w.state==='ATTACHED';i++)update(1/60);
   var shorter=w.length??null,attachedAtRelease=w.state==='ATTACHED';
   input.up=false;input.jump=true;update(1/60);input.jump=false;
   var released=attachedAtRelease&&w.state!=='ATTACHED';
   for(let i=0;i<65&&!p.onGround;i++)update(1/60);
   var ground=p.onGround,at=p.x;
   // Cast sites beside vertical faces leave room to move away from the wall.
   input.left=${side===1};input.right=${side!==1};
   for(let i=0;i<8;i++)update(1/60);
   var moved=Math.abs(p.x-at)>1;`);
  const a=r.json('({hit,initial,longer,shorter,ground,released,moved,horizontal:p.x,positionY:p.y})');
  const full=!!a.hit&&a.longer>a.initial&&a.shorter<a.longer&&a.released&&a.ground&&a.moved;
  results.push({testId:`CONTACT-${mission}-${area+1}-${id}`,mission,area:area+1,classId:id,mode:'HYBRID',
   profile:'CLASS SPECIFIC',wire:'ON',assist:'local position fixture and invulnerability',start:{x,y,side},
   status:a.hit?'PASS':'FAIL',full,elapsedMs:Math.round(performance.now()-start),...a});
 }
 save('qa-matrix',results);
 console.log('CONTACT',results.length,results.filter(a=>a.status==='PASS').length,
  'full',results.filter(a=>a.full).length,results.filter(a=>!a.full).map(a=>a.testId));
 if(results.some(a=>a.status==='FAIL'))process.exitCode=1;
}

function circuit(){
 const results=[];
 for(const id of classes){
  const r=runtime(null,{debug:true,recordDraw:false,randomSeed:seed}),normal=r.storage.get(SAVE_KEY),writes=r.writes.length;
  r.click('test-lab');r.change('labPreset',id);r.change('labValidation','A');
  r.change('labStageMission','M01');r.change('labCampaignWire','',true);r.click('lab-stage-start');
  const start=performance.now();
  r.run(`const p=game.player,w=game.campaignWire,
    segments=wireCourse('08').platforms.slice(1,4).map((b,i)=>({...b,wireId:'COURSE08-'+i}));
   game.director.stopped=true;
   game.platforms=[{x:0,y:148,w:900,h:112,solid:true,wire:false},...segments];
   const order=[0,1,2,1],centers=segments.map(b=>b.x+b.w/2),found=new Set();
   Object.assign(p,{x:centers[0],y:116,onGround:true});
   var slot=0,phase='MOVE',at=0,t=0,previousAnchor=null,transfers=0,updates=0,swaps=0,maxError=0,
    payouts=0,reels=0,peak=0,penetrations=0,offscreen=0,misses=0,airLaunches=0,recaptured=false;
   input.aimMode='touch';input.touchDx=1;input.touchDy=0;input.fire=true;
   while(t<600){
    const dt=Math.min(1/60,600-t);if(dt<1e-8)break;
    const tile=segments[order[slot]],target=centers[order[slot]],dir=Math.sign(target-p.x),age=t-at;
    input.up=input.down=input.jump=input.left=input.right=false;
    if(phase==='MOVE'){
     if(Math.abs(p.x-target)>13){input.left=dir<0;input.right=dir>0}
     else {phase='CAST';at=t;if(!p.onGround)airLaunches++;}
    }else if(phase==='CAST'||phase==='RECAST'){
     input.up=age>.04;
     if(w.state==='ATTACHED'){
      const next=w.target.wireId;found.add(next);
      if(previousAnchor&&previousAnchor!==next)transfers++;
      previousAnchor=next;phase='PAYOUT';at=t;
     }else if(age>1){misses++;phase='MOVE';at=t;}
    }else if(phase==='PAYOUT'){
     if(w.state!=='ATTACHED'){phase='MOVE';at=t;}
     else if(age<.16)input.down=true;else{payouts++;phase='REEL';at=t;}
    }else if(phase==='REEL'){
     if(w.state!=='ATTACHED'){phase='MOVE';at=t;}
     else if(age<.62)input.up=true;else if(!recaptured&&!p.onGround){
      reels++;input.jump=true;phase='RECAST';at=t;recaptured=true;airLaunches++;
     }else{
      reels++;input.jump=true;recaptured=false;
      const next=(slot+1)%order.length;input.left=centers[order[next]]<p.x;input.right=!input.left;
      slot=next;phase='MOVE';at=t;switchWeapon();swaps++;
     }
    }
    update(dt);t+=dt;updates++;
    if(w!==game.campaignWire||!Number.isFinite(p.x+p.y+p.vx+p.vy))throw Error('Lost wire or invalid position');
    if(game.platforms.some(b=>p.x+7>b.x+.002&&p.x-7<b.x+b.w-.002&&p.y+32>b.y+.002&&p.y<b.y+b.h-.002))penetrations++;
    const v=viewBounds(game.camera,view.zoom);
    if(p.x<v.left||p.x>v.right||p.y>v.bottom||p.y+32<v.top)offscreen++;
    maxError=Math.max(maxError,w.error??0);
    peak=Math.max(peak,game.shots.length+game.enemyShots.length+game.effects.length);
   }`);
  const out=r.json('({t,updates,anchorIds:[...found],transfers,swaps,payouts,reels,airLaunches,maxError,peak,penetrations,offscreen,misses,stats:w.stats})');
  const isolated=r.storage.get(SAVE_KEY)===normal&&r.writes.length===writes;
  const status=out.anchorIds.length>=3&&out.transfers>=20&&out.stats.reHits>0&&!out.stats.numericFaults&&!out.penetrations&&!out.offscreen&&isolated?'PASS':'CONDITIONAL';
  results.push({testId:'CIRCUIT-'+id,classId:id,mode:'HYBRID',profile:'CLASS SPECIFIC',status,
   elapsedMs:Math.round(performance.now()-start),isolated,course:'08 bridge segments 1–3 with QA safety floor',...out});
 }
 save('long-duration-results',results);
 console.log('CIRCUIT',results.map(a=>[a.classId,a.status,a.anchorIds.length,a.transfers,a.stats.reHits,a.penetrations,a.offscreen]));
}

function stability(){
 const results=[];
 for(const id of classes)for(const inputKind of ['neutral','shoot','hit']){
  const r=sortie('M02',id);
  r.run(`const p=game.player,w=game.campaignWire,rad=28*Math.PI/180,len=84,ax=400,ay=38;
   game.director.stopped=true;game.platforms=[{x:260,y:28,w:280,h:10,wireId:'matched-anchor',wire:true,solid:true}];
   Object.assign(p,{x:ax,y:116,onGround:false});input.up=true;
   for(let i=0;i<35&&w.state!=='ATTACHED';i++)update(1/60);
   if(w.state!=='ATTACHED')throw Error('Initial real attachment failed');
   // The fixture sets identical release conditions once, then only engine frames run.
   Object.assign(p,{x:ax+len*Math.sin(rad),y:ay+len*Math.cos(rad)-12,
    vx:40*Math.cos(rad),vy:-40*Math.sin(rad),onGround:false});
   w.length=len;input.up=false;
   input.aimMode='touch';input.touchDx=1;input.touchDy=0;input.fire=${inputKind==='shoot'};
   if('${inputKind}'==='hit')hurtPlayer(10,ax-80);
   const x0=p.x,y0=p.y,windows=Array.from({length:5},()=>({angle:0,rms:0,count:0}));
   var stable=null,streak=0,maxTangent=0,sum=0;
   for(let i=0;i<600;i++){update(1/60);
    if(w.state!=='ATTACHED')throw Error('Detached in matched test');
    const ang=Math.abs(Math.atan2(p.x-ax,p.y+12-ay))*180/Math.PI;
    const velocity=Math.hypot(p.vx,p.vy),d=(p.x-ax)**2;
    if(i<300){const bin=windows[Math.floor(i/60)];bin.angle=Math.max(bin.angle,ang);bin.rms+=d;bin.count++}
    if(ang<=2&&velocity<=5){streak++;if(stable===null&&streak===30)stable=(i-29)/60;}else streak=0;
    maxTangent=Math.max(maxTangent,Math.abs(w.tangent??0));sum+=(p.x-x0)**2+(p.y-y0)**2;
   }
   var metrics={initialAngle:28,initialTangentialSpeed:40,ropeLength:len,stableSeconds:stable,
    maxTangent,positionRms:Math.sqrt(sum/600),windows:windows.map(b=>({maxAngle:b.angle,lateralRms:Math.sqrt(b.rms/b.count)})),shots:w.stats.wireShots,hp:p.hp};`);
  results.push({testId:`STABILITY-${id}-${inputKind}`,classId:id,inputKind,...r.json('metrics')});
 }
 save('class-stability-results',results);
 console.log('STABILITY',results.map(x=>[x.classId,x.inputKind,x.stableSeconds,x.windows[4].maxAngle.toFixed(2)]));
}

const mode=process.argv.slice(2).find(arg=>!arg.startsWith('--'));
if(!mode||mode==='contacts')contactMatrix();
if(!mode||mode==='circuit')circuit();
if(!mode||mode==='stability')stability();
