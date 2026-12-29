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

import {sequence,slotAt,names} from '../player/collection.js';

test('seeded 100 bags, no repeats across boundaries, reverse seek and retry',()=>{
  const next=sequence(42), replay=sequence(42);
  const slots=Array.from({length:1000},(_,i)=>next(i));
  for(let i=0;i<slots.length;i+=10){
    assert.equal(new Set(slots.slice(i,i+10)).size,10);
    assert.notEqual(slots[i-1],slots[i]);
  }
  for(let i=999;i>=0;i--) assert.equal(replay(i),slots[i]);
  assert.notEqual(sequence(9)(1),sequence(29)(1));
});
test('clock boundaries at 8/16/32 beats and fallback',()=>{
  for(const beats of [8,16,32]){
    assert.equal(slotAt(beats/2-.001,120,beats),0);
    assert.equal(slotAt(beats/2,120,beats),1);
  }
  for(const bpm of [0,NaN,undefined,-3,Infinity]){
    assert.equal(slotAt(7.99,bpm,8),0);
    assert.equal(slotAt(8,bpm,32),1);
  }
});
test('clock, pause, repeated cues, reduced motion, storage restoration and OFF',()=>{
  const prefs=new Map();
  globalThis.localStorage={getItem:k=>prefs.get(k),setItem:(k,v)=>prefs.set(k,v)};
  const os={matches:false};
  globalThis.matchMedia=()=>os;
  const fields=[['display','on','off'],['mode','auto','wave'],['beats','16','8'],['motion','os','on']].map(([name,value,alt])=>({name,value,options:[{value},{value:alt}]}));
  const canvas={width:800,height:240,clientWidth:800,clientHeight:240,dataset:{},parentElement:{},
    ownerDocument:{getElementById:()=>({querySelectorAll:()=>fields})}};
  let draws=0;
  const gradient={addColorStop(){}};
  const ctx=new Proxy({canvas,clearRect(){draws++},createLinearGradient:()=>gradient},{get:(o,key)=>o[key]??(()=>{})});
  canvas.getContext=()=>ctx;
  const song={rate:1000,bpm:120};
  const toggle={};
  let stage=stageController(canvas,toggle,{});
  stage.shuffle(7);
  const show=f=>{stage.render(song,f,{style:{}},0,false);return canvas.dataset.scene};
  const initial=show(0);
  assert.ok(names.includes(initial));
  assert.equal(show(0),initial);assert.equal(draws,1);
  assert.notEqual(show(8000),initial);
  stage.reset();assert.equal(show(0),initial);
  stage.grade(song,0,'BAD');show(299);assert.equal(canvas.dataset.reaction,'bad');
  show(300);assert.equal(canvas.dataset.reaction,'');
  for(let i=0;i<500;i++) stage.grade(song,400+i,'MISS');
  show(1398);assert.equal(canvas.dataset.reaction,'miss');
  show(1399);assert.equal(canvas.dataset.reaction,'');
  os.matches=true;show(1500);
  const fixed=draws;show(1800);assert.equal(draws,fixed);
  fields[1].value='wave';fields[1].onchange();fields[1].value='auto';
  stage=stageController(canvas,toggle,{});
  assert.equal(show(3000),'pulse');
  fields[0].value='off';fields[0].onchange();
  const stopped=draws;show(9000);assert.equal(draws,stopped);
  assert.ok(canvas.parentElement.hidden);
});
