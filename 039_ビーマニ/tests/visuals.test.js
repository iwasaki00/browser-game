import test from 'node:test';
import assert from 'node:assert/strict';
import {readVisuals,visualAt,stageController} from '../player/visuals.js';
import {Game,noteY,WINDOWS} from '../player/game.js';

const art={cover:'cover',scenes:[{time:1,image:'a'},{time:2,image:'b'}],bad:'bad',miss:'miss',seconds:.5};
test('cue crosses scene boundary, expiry uses current clock, backward seek',()=>{
  const cue={start:1.9,end:2.4,kind:'bad'};
  assert.equal(visualAt(art,1.5, cue),'a');
  assert.equal(visualAt(art,2.2, cue),'bad');
  assert.equal(visualAt(art,2.4, cue),'b');
  assert.equal(visualAt(art,0, cue),'cover');
  assert.equal(visualAt({...art,bad:null},2, cue),'b');
});
test('untrusted path, oversized and invalid PNG fall back without fetching',async()=>{
  for(const path of ['https://host/image.png','visuals/../a.png','visuals/%2e%2e.png','visuals/a.png']){
    let reads=0;
    const files=new Map([['visuals.json',new Blob([JSON.stringify({version:1,cover:path})])],
      [path,{size:10,arrayBuffer:async()=>{reads++;return new ArrayBuffer(10)}}]]);
    assert.equal(await readVisuals(files,''),null);
    assert.equal(reads,path==='visuals/a.png'?1:0);
    files.get(path).size=5*1024*1024;
    assert.equal(await readVisuals(files,''),null);
    assert.ok(reads<=1);
  }
});
test('repeat, pause, BAD/MISS override, reset, disabled, speed preference',()=>{
  const prefs=new Map();
  globalThis.localStorage={getItem:k=>prefs.get(k),setItem:(k,v)=>prefs.set(k,v)};
  globalThis.matchMedia=()=>({matches:false});
  const canvas={clientWidth:960,clientHeight:240,dataset:{},getContext:()=>({drawImage(){},clearRect(){}})};
  const song={rate:1000,visuals:{...art,images:{get:()=>({width:10,height:10})}}};
  const toggle={},speed={};
  const stage=stageController(canvas,toggle,speed);
  const show=frame=>{stage.render(song,frame,{style:{}},0,false);return canvas.dataset.scene};
  for(const grade of ['PERFECT','GREAT','GOOD']){stage.grade(song,1200,grade);assert.equal(show(1200),'a')}
  stage.grade(song,1800,'BAD');
  assert.equal(show(2000),'bad');
  assert.equal(show(2000),'bad');
  stage.grade(song,2050,'MISS');
  assert.equal(show(2500),'miss');
  assert.equal(show(2550),'b');
  stage.reset();
  assert.equal(show(2000),'b');
  toggle.checked=false;speed.value='6';speed.onchange();
  stage.grade(song,1200,'MISS');
  assert.equal(show(1200),'a');
  stageController(canvas,toggle,speed);
  assert.equal(toggle.checked,false);
  assert.equal(speed.value,'6');
  for(const s of [1,2,6]) assert.equal(noteY(800,800,48000,500,1.7/s),500);
});
test('groove updates by grade and clamps at zero',()=>{
  const game=new Game({rate:48000,notes:[]});
  assert.equal(game.gauge,50);
  for(const [i,[grade,,points,delta]] of WINDOWS.entries()){
    const previous=game.gauge;
    game.add([{id:i}],grade,points,delta);
    assert.equal(game.gauge-previous,[2,1,.5,-4][i]);
  }
  for(let i=0;i<10;i++) game.add([{id:20+i}],'MISS',0,-6);
  assert.equal(game.gauge,0);
});
