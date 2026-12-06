import test from 'node:test';
import assert from 'node:assert/strict';
import {runtime} from './helpers/runtime.mjs';
import {deploy} from '../tools/campaign-integration.mjs';
import {DEFAULT_SAVE,SAVE_KEY} from '../js/data.js';

function start(classId='RANGER'){
 const r=runtime({...DEFAULT_SAVE,clearedMissions:['M01','M02','M03','M04']},{recordDraw:false});
 deploy(r,'M05',classId);
 return r;
}
const flags=r=>r.json('[input.left,input.right,input.up,input.down]');
const pack=(x,y,id=79)=>({clientX:x,clientY:y,pointerId:id,pointerType:'touch',isPrimary:false,
 stopImmediatePropagation(){},preventDefault(){}});

test('M05 pad survives a failed capture, follows its own pointer outside/re-entry and clears on window pointerup',()=>{
 const r=start(),pad=r.get('.touch-left');
 pad.getBoundingClientRect=()=>({left:205,top:120,width:150,height:80});
 pad.setPointerCapture=()=>{throw new Error('NotFoundError')};
 const move=(x,y,id)=>r.pointer('.touch-left','pointermove',pack(x,y,id));
 r.pointer('.touch-left','pointerdown',pack(330,160));
 assert.deepEqual(flags(r),[false,true,false,false]);
 r.run('var origin=game.player.x;for(let i=0;i<15;i++)update(1/60)');
 assert.ok(r.run('game.player.x-origin>12'));
 move(230,135,80);assert.deepEqual(flags(r),[false,true,false,false]);
 move(230,135);assert.deepEqual(flags(r),[true,false,true,false]);
 move(170,110);assert.deepEqual(flags(r),[false,false,false,false]);
 r.eventWith('pointermove',pack(331,186));assert.deepEqual(flags(r),[false,true,false,true]);
 move(280,160);assert.deepEqual(flags(r),[false,false,false,false]);
 move(230,160);assert.deepEqual(flags(r),[true,false,false,false]);
 r.eventWith('pointerup',pack(180,120));assert.deepEqual(flags(r),[false,false,false,false]);
});

for(const cls of ['RANGER','SCOUT','GUARDIAN'])test(`M05 ${cls} accepts eight directions, neutral and independent FIRE through cancel`,()=>{
 const r=start(cls),saved=r.storage.get(SAVE_KEY),pad=r.get('.touch-left');
 pad.getBoundingClientRect=()=>({left:127,top:85,width:123,height:71});
 r.pointer('aimPad','pointerdown',{pointerId:12,pointerType:'touch'});
 for(const [x,y] of [[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1],[0,0]]){
  const e=pack(188.5+40*x,120.5+24*y);
  r.pointer('.touch-left','pointerdown',e);
  assert.deepEqual(flags(r),[x<0,x>0,y<0,y>0]);
  r.pointer('.touch-left','pointercancel',e);
  assert.deepEqual(flags(r),[false,false,false,false]);
  assert.equal(r.run('input.fire'),true);
 }
 r.eventWith('pointerup',{pointerId:7,pointerType:'mouse'});
 assert.ok(r.run('input.fire'));r.pointer('aimPad','pointerup',{pointerId:12,pointerType:'touch'});
 assert.ok(r.run('!input.fire'));assert.equal(r.storage.get(SAVE_KEY),saved);
});

test('keyboard keyup and another finger do not release the pad; rotation clears both owners',()=>{
 const r=start();
 r.pointer('.touch-left','pointerdown',pack(290,90));
 r.key('keydown','d');r.key('keyup','d');assert.ok(r.run('input.right'));
 r.key('keydown','ArrowLeft');r.pointer('.touch-left','lostpointercapture',pack(290,90));
 assert.deepEqual(flags(r),[true,false,false,false]);
 r.pointer('aimPad','pointerdown',{pointerId:82,pointerType:'touch'});
 r.event('orientationchange');
 assert.deepEqual(flags(r),[false,false,false,false]);assert.ok(r.run('!input.fire&&wirePadOwner===null'));
});

test('WING retains separate move, FLY, HOLD and FIRE controls without a wire',()=>{
 const r=start('WING');
 for(const [i,id] of ['right','up','hover','aimPad'].entries())r.pointer(id,'pointerdown',{pointerId:i+21,pointerType:'touch'});
 assert.ok(r.run('!activeWire()&&input.right&&input.up&&input.hover&&input.fire'));
 r.run('var before=[game.player.x,game.player.y];for(let i=0;i<24;i++)update(1/60)');
 assert.ok(r.run('game.player.x>before[0]&&game.player.y<before[1]'));
 r.pointer('right','pointerup',{pointerId:21,pointerType:'touch'});
 assert.ok(r.run('!input.right&&input.up&&input.hover&&input.fire'));
 r.event('pagehide');assert.ok(r.run('!input.up&&!input.hover&&!input.fire'));
});
