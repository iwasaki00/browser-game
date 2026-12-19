// Summarize the last completed, uninterrupted run. Do not concatenate logs.
const {readFileSync,readdirSync,existsSync,writeFileSync}=require('node:fs');
const path=require('node:path'),assert=require('node:assert/strict');
const dir=path.join(__dirname,'qa-1.3.0');
const read=f=>readFileSync(path.join(dir,f),'utf8');
const load=f=>JSON.parse(read(f+'.json'));
const soak=load('soak');
const journal=readdirSync(dir).find(f=>/^soak-\d+\.jsonl$/.test(f)&&JSON.parse(read(f).split('\n')[0]).start===soak.start);
const raw=read(journal).trim().split('\n').map(line=>JSON.parse(line));
const plays=raw.filter(r=>r.id),samples=soak.samples;
assert(soak.elapsed>=3600&&samples.length>=60&&plays.length===soak.completed);
assert(soak.errors.length===0&&samples.every(s=>Number.isFinite(s.fps)&&s.fps>0&&s.heapMiB>0&&!s.errors));
assert(plays.every((r,i)=>Number(r.id)===i%10+1&&r.ms>0));
const values=(list,key)=>list.map(x=>x[key]);
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
const pct=(a,p)=>[...a].sort((x,y)=>x-y)[Math.ceil(a.length*p)-1];
const stats=a=>({min:Math.min(...a),mean:mean(a),median:pct(a,.5),p95:pct(a,.95),max:Math.max(...a)});
const timings=stats(values(plays,'overhead'));
const result={start:soak.start,end:soak.end,seconds:soak.elapsed,plays:plays.length,checks:samples.length,
  errors:soak.errors.length,overheadMs:timings,early:stats(values(plays.slice(0,100),'overhead')),
  late:stats(values(plays.slice(-100),'overhead'))};
for(const k of ['fps','heapMiB','listeners','nodes','gap'])result[k]=stats(values(samples,k));
const csv=['min,elapsed_s,plays,raf_fps,max_gap_ms,heap_MiB,nodes,listeners,errors'];
samples.forEach((s,i)=>csv.push([i+1,s.seconds,s.completed,s.fps,s.gap,s.heapMiB,s.nodes,s.listeners,s.errors].join(',')));
writeFileSync(path.join(dir,'minutes.csv'),csv.join('\n')+'\n');
const frames=load('screens');
assert.equal(frames.length,336);
assert(frames.every(r=>!r.failures.length&&existsSync(path.join(dir,r.dir,r.name+'.png'))));
for(const folder of new Set(frames.map(r=>r.dir))) {
  const rows=frames.filter(r=>r.dir===folder);
  for(const [phase,state] of [['ready','ready'],['moving','playing'],['approach','playing'],['done','done']]){
    const set=rows.filter(r=>r.name.endsWith('-'+phase));
    assert(set.length===10&&set.every(r=>r.state===state&&r.id===r.name.slice(0,2)));
  }
}
const cycles=load('load');
assert(cycles.passes===1000&&cycles.replays===1000&&Object.keys(cycles.perGame).length===10);
for(const totals of Object.values(cycles.perGame))assert.equal(Object.values(totals).reduce((a,b)=>a+b),100);
assert.equal(load('controls').length,8);
assert.equal(load('scale').length,6);
assert.equal(load('audio').chromium.levels.exit.peak,0);
assert(load('audio').chromium.levels.overload.peak<.71);
assert.equal(load('lab').webkit.patterns,38);
assert.equal(load('lab').chromium.patterns,38);
result.captures=frames.length;
result.cycles=cycles.passes;
result.replays=cycles.replays;
writeFileSync(path.join(dir,'summary.json'),JSON.stringify(result,null,2)+'\n');
console.log(result);
