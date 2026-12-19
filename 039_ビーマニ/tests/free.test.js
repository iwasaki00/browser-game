import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../player/game.js';
import { AudioTransport } from '../player/audio.js';

function fixture() {
  const notes = [2,4,6].map((s,i)=>({ id:i+1, lane:0, judge:10000*s, playback:10000*s-80,
    key:{id:'ABC'[i],file:'ABC'[i]+'.wav'}, gain:1, start:31, length:2000 }));
  return { notes, duration:80000, rate:10000, background:'bed.wav' };
}

test('free sequence uses the song clock and never consumes MISS or doubles a hit', () => {
  const g = new Game(fixture());
  const keys = [10000,20000,25000,30000,39800,45000,65000].map(frame=>{
    g.advance(frame,'manual');
    const {result,free} = g.press(0,frame,frame,true);
    assert.ok(!result || free.length===0);
    return result?.grade ?? free[0]?.key.id ?? 'silent';
  });
  assert.deepEqual(keys,['silent','PERFECT','A','A','PERFECT','B','C']);
  assert.equal(g.score,2000);
  assert.equal(g.maxCombo,2);
  assert.equal(g.used.get(3),'MISS');
});

test('range start, loop, backwards seek, OFF and correction', () => {
  for (const at of [65000,25000,45000,45000]) {
    const g=new Game(fixture(), at);
    assert.equal(g.press(0,19900,at,true).free[0].id, Math.floor(at/20000));
    assert.deepEqual(g.press(0,at,at,false).free,[]);
    assert.equal(g.score,0);
  }
  const g=new Game(fixture());
  assert.equal(g.press(0,38700,39000,true).result.grade,'BAD');
  assert.equal(g.press(0,39800,39999,true).free[0].id,1);
  assert.equal(g.press(0,39999,40000,true).free[0].id,2);
});

test('six keys and same-time layers', () => {
  const song=fixture();
  for(let lane=0;lane<6;lane++) song.notes.push({...song.notes[0],lane,id:lane+4});
  song.notes.sort((a,b)=>a.judge-b.judge);
  const g=new Game(song);
  for(let lane=0;lane<6;lane++) {
    assert.deepEqual(g.press(lane,25000,25000,true).free.map(n=>n.id),lane?[lane+4]:[1,4]);
  }
  assert.equal(g.used.size,0);
});

test('free voice limit, safe master, same slice, resume and restart',async()=>{
  const song=fixture(), starts=[];
  const ctx={currentTime:0,state:'running',sampleRate:10000,createGain:()=>({gain:{},connect(){},disconnect(){}}),
    createWaveShaper:()=>({connect(){},disconnect(){}}),
    createBufferSource:()=>({connect(){},disconnect(){},stop(){},start(...args){starts.push(args);}})};
  const t=new AudioTransport(ctx,song,()=>{},new Map());
  t.seek(25000);
  await t.play('manual',true);
  ctx.currentTime=t.anchor;
  assert.ok(t.limiter.curve.every(x=>Math.abs(x)<=1));
  const group=new Game(song,25000).assigned(0,t.frame);
  for(let i=0;i<32;i++) {
    const [extra]=t.hit(group,true);
    assert.equal(extra.keySoundId,'A');
    assert.ok(extra.gain>0 && extra.gain<=.7);
    assert.equal(starts.at(-1)[1],.0031);
  }
  assert.deepEqual(t.hit(group,true),[]);
  assert.equal(t.hit(group).length,1);
  ctx.currentTime+=.05;
  t.pause();
  assert.deepEqual(t.hit(group,true),[]);
  await t.play('manual',true);
  assert.ok(starts.at(-1)[1]>.0031);
  ctx.currentTime=t.anchor+.3;
  assert.equal(t.hit(group,true).length,1);
  assert.equal(t.manual.length,1);
  t.reset();
  await t.play('manual');
  ctx.currentTime=t.anchor;
  assert.deepEqual(t.hit(group,true),[]);
  t.reset();
  await t.play('auto',true);
  ctx.currentTime=t.anchor;
  assert.deepEqual(t.hit(group,true),[]);
  t.dispose();
});
