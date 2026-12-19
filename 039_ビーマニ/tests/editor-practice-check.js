import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Game } from '../player/game.js';
import { plannedEvents } from '../player/audio.js';

// Compare actual test-play traces with the player, without opening an audio device.
const [folder, whole, original] = process.argv.slice(2);
const read = path => JSON.parse(readFileSync(path, 'utf8'));
function chart(dir) {
  const data = read(join(read(join(dir, 'export.json')).Path, 'song.json'));
  return { rate: data.sampleRate, background: data.background, duration: data.durationSamples,
    notes: data.notes.map(n => ({
      id:n.id, lane:n.lane-1, judge:n.judgeSample+data.chartOffsetSamples,
      playback:n.playbackSample+data.chartOffsetSamples, gain:n.gain, key:{file:n.keySoundId},
      start:n.sliceStartSample, length:n.sliceLengthSamples
    })) };
}
const song = chart(folder);
const take = read(join(folder,'practice-input.json'));
const expected = read(join(folder,'manual.json'));
const manual = new Game({...song, notes:song.notes.filter(n => n.judge < take.capturedThroughFrame)},take.startFrame);
for(const input of take.inputs) {
  manual.advance(input.inputFrame,'manual');
  const lane=input.lane==='SCRATCH'?5:Number(input.lane.at(-1))-1;
  const result=manual.hit(lane,input.inputFrame);
  assert.equal(result.grade,input.grade);
  assert.deepEqual(result.notes.map(n=>n.id),input.noteIds);
}
manual.advance(take.capturedThroughFrame,'manual',true);
assert.equal(manual.score,take.summary.score);
assert.equal(manual.maxCombo,take.summary.maxCombo);
assert.deepEqual(manual.counts,take.summary.counts);
for(const hit of expected) assert.equal(manual.used.get(hit.NoteId),hit.Grade);
console.log('manual',manual.score,manual.counts);
const prior = chart(original);
const auto = new Game(prior);
auto.advance(prior.duration,'auto');
const result = read(join(whole,'full.json'));
const events=plannedEvents(prior,'auto').filter(e=>e.noteId);
assert.equal(result.Results.length,events.length);
assert.equal(result.Score,auto.score);
assert.equal(result.MaxCombo,auto.maxCombo);
for(const hit of result.Results) {
  const note=prior.notes.find(n=>n.id===hit.NoteId);
  assert.equal(note.judge,hit.JudgeFrame);
  assert.equal(note.lane+1,hit.Lane);
  assert.equal(auto.used.get(note.id),hit.Grade);
  assert.equal(events.find(e=>e.noteId===note.id).frame,hit.ScheduledFrame);
}
console.log('auto',auto.score,auto.maxCombo,events.length,'matching sample positions');
