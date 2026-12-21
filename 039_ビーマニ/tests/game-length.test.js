import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSong } from '../player/song.js';
import { voiceGain } from '../player/audio.js';
import { Game } from '../player/game.js';

const entry = id => ({id, lane: 2, judgeSample: id===1?0:16000, playbackSample: id===1?0:16000,
  gain:1, keySoundId:'key-'+id, sliceStartSample:0, sliceLengthSamples:400});
const doc = {format:'rhythm-audio-lab-song', version:2, title:'trim', bpm:120, sampleRate:16000,
  channels:1, durationSamples:32000, chartOffsetSamples:0, background:'bg.wav', autoReference:'auto.wav',
  notes:[entry(2)],initialKeys:[entry(1)],keySounds:[1,2].map(id=>({id:'key-'+id,file:id+'.wav',frames:400}))};
test('cropped songs keep the free sound before the first judgement on retry and seek',()=>{
  const song=parseSong(doc);
  for(const start of [0,5000,0]) {
    const g=new Game(song,start);
    assert.equal(g.press(1,start,start,true).free[0].id,1);
    assert.equal(g.score,0);
    assert.equal(g.assigned(1,16000)[0].id,2);
    assert.equal(song.notes.length,1);
  }
});
test('manual voices respect the game envelope without fading an on-time hit twice',()=>{
  const game=parseSong({...doc,gameLength:{start:6000,end:38000,fadeIn:101,fadeOut:201,curve:0}}).gameLength;
  assert.equal(voiceGain(game,50,50),1);
  assert.equal(voiceGain(game,50,null),.5);
  assert.equal(voiceGain(game,31999,5000),0);
  assert.equal(voiceGain(game,31899,5000),.5);
  assert.throws(()=>parseSong({...doc,gameLength:{...game,end:6000}}));
});
test('initial keys cannot spoof a scored ID or reference missing audio',()=>{
  assert.throws(()=>parseSong({...doc,initialKeys:[{...entry(1),id:2}]}));
  assert.throws(()=>parseSong({...doc,initialKeys:[{...entry(1),keySoundId:'missing'}]}));
});
