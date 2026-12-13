import test from 'node:test';
import assert from 'node:assert/strict';
import {WORLD} from '../js/data.js';
import {createBattleCamera,updateBattleCamera,worldToScreen} from '../js/camera.js';
import {modeWire,moveWire,clearWireInput,drawWireSupportMarks} from '../js/wire.js';
import {drawDangerRect} from '../js/readability.js';
import {runtime} from './helpers/runtime.mjs';

test('a fresh tap during failed-shot retraction fires once; pause discards it',()=>{
 for(const interrupted of [false,true]){
  const wire=modeWire('HYBRID',{max:80});
  const player={classId:'RANGER',x:80,y:116,vx:0,vy:0,onGround:true};
  const floor={x:0,y:148,w:300,h:12};
  const tick=input=>moveWire(player,input,[floor],wire,1/60);
  for(let i=0;i<40&&wire.state!=='RETRACTING';i++)tick({up:true});
  assert.equal(wire.state,'RETRACTING');
  tick({});tick({up:true,right:true});assert.ok(wire.pending);
  if(interrupted)clearWireInput(wire);
  for(let i=0;i<40;i++)tick({});
  assert.equal(wire.stats.shots,interrupted?1:2);
 }
});

test('prospective contact marker respects occlusion and eligible terrain',()=>{
 const wire=modeWire('HYBRID'),player={x:80,y:116};
 const beam={x:48,y:54,w:64,h:8},blocker={x:50,y:86,w:60,h:8,wire:false};
 const calls=[],ctx={save(){},restore(){},fillRect(...p){calls.push(p)}};
 drawWireSupportMarks(ctx,player,wire,[beam]);
 assert.ok(calls.some(p=>p[2]===9));
 calls.length=0;drawWireSupportMarks(ctx,player,wire,[beam,blocker]);
 assert.ok(!calls.some(p=>p[2]===9));
});

test('camera favors a long attached rope without changing zoom or boss framing',()=>{
 const player={x:2000,y:116,face:1,vx:1};
 const battle={world:WORLD,bossStarted:false},a=createBattleCamera(player),b=createBattleCamera(player);
 const anchor={x:1720,y:58};
 for(let i=0;i<60;i++){
  updateBattleCamera(a,player,[],battle,1/60);
  updateBattleCamera(b,player,[],battle,1/60,anchor);
 }
 assert.equal(a.zoom,b.zoom);
 assert.ok(worldToScreen(anchor,b.x,b.zoom).x>=19.5);
 assert.ok(b.x<a.x);
 const boss={x:2200,y:70,w:110,h:70,type:'overmind',hp:100};
 const framed=createBattleCamera(player),wireFramed=createBattleCamera(player);
 updateBattleCamera(framed,player,[boss],{...battle,bossStarted:true},.2);
 updateBattleCamera(wireFramed,player,[boss],{...battle,bossStarted:true},.2,anchor);
 assert.equal(wireFramed.x,framed.x);
});

test('imminent danger adds a chevron inside the existing swept area',()=>{
 const fills=[],strokes=[],ctx={save(){},restore(){},fillRect(...p){fills.push(p)},strokeRect(...p){strokes.push(p)}};
 const zone={x:90,y:72,w:64,h:72},bounds={left:0,right:320,top:0,bottom:180};
 drawDangerRect(ctx,zone,bounds,.5,false,1);
 const count=fills.length;const outline=strokes.splice(0);
 fills.length=0;drawDangerRect(ctx,zone,bounds,.5,false,.3);
 assert.deepEqual(strokes,outline);
 assert.equal(fills.length,count+2);
 assert.ok(fills.every(([x,y,w,h])=>x>=58&&x+w<=122&&y>=72&&y+h<=144));
});

test('accepted damage keeps its source and a blocked repeat does not replace it',()=>{
 const r=runtime(null,{recordDraw:false});
 r.click('start');r.click('select-mission','M01');r.click('deploy');
 r.run('hurtPlayer(10,42,"PROJECTILE:standard");hurtPlayer(90,55,"CONTACT:crawler")');
 assert.equal(r.run('game.lastDamage.cause'),'PROJECTILE:standard');
 assert.equal(r.run('game.lastDamage.amount'),10);
 r.run('game.player.invuln=0;hurtPlayer(100,24,"STAGE_HAZARD:04")');
 assert.equal(r.run('game.lastDamage.fatal'),true);
});
