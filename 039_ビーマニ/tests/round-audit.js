import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Game } from '../player/game.js';

const folders = process.argv.slice(2);
assert.ok(folders.length);
for (const dir of folders) {
  const load = file => JSON.parse(readFileSync(file,'utf8'));
  const data = load(join(load(join(dir,'export.json')).Path,'song.json'));
  const notes = data.notes.map(n => ({id:n.id,lane:n.lane-1,judge:n.judgeSample+data.chartOffsetSamples,playback:n.playbackSample+data.chartOffsetSamples}));
  const initialKeys = (data.initialKeys ?? []).map(n=>({id:n.id,lane:n.lane-1}));
  const rounds = readFileSync(join(dir,'rounds.jsonl'),'utf8').trim().split(/\r?\n/).map(s=>JSON.parse(s));
  assert.equal(rounds.length,120);
  let inputs=0, freeHits=0;
  for (const r of rounds) {
    const game = new Game({rate:data.sampleRate,notes:notes.filter(n=>n.judge<r.end),initialKeys},r.start);
    const mode=r.auto?'auto':'manual';
    for (const e of r.events) {
      game.advance(e.frame,mode);
      const ids = a => a?.map(n=>n.id).sort((a,b)=>a-b) ?? [];
      const lane=e.lane-1;
      assert.deepEqual(ids(game.assigned(lane,e.frame)),e.assigned);
      if (r.auto) continue;
      const {result,free}=game.press(lane,e.frame,e.frame,r.free);
      assert.equal(result?.grade ?? null,e.grade);
      assert.deepEqual(ids(result?.notes),e.ids);
      assert.deepEqual(ids(free),e.sounds);
      inputs++;
      if(free.length)freeHits++;
    }
    game.advance(r.end,mode,true);
    assert.equal(game.score,r.Score);
    assert.equal(game.maxCombo,r.MaxCombo);
    assert.deepEqual(game.counts,r.Counts);
    for (const h of r.results) {
      const n=notes.find(n=>n.id===h.NoteId);
      assert.equal(n.judge,h.JudgeFrame);
      assert.equal(n.lane+1,h.Lane);
      if (r.auto) assert.equal(n.playback,h.ScheduledFrame);
      assert.equal(game.used.get(n.id),h.Grade);
    }
  }
  console.log(JSON.stringify({notes:notes.length,rounds:rounds.length,inputs,freeHits}));
}
