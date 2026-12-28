import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {Game} from '../src/stage.ts'
import {defaults} from '../src/physics.ts'
import {Recorder,digest} from '../src/replay.ts'
const source=path=>execFileSync('git',['show','30dc30c:./'+path])
assert.deepEqual(source('dist/game.js'),readFileSync('benchmark/051/dist/game.js'))
mkdirSync('.tmp-compat',{recursive:true})
for(const key of ['stage','action','world','catalog','physics','replay','fox','chronicle','ecology','sprites'])
 writeFileSync('.tmp-compat/'+key+'.ts',source('src/'+key+'.ts'))
const old=await import('../.tmp-compat/stage.ts'),history=await import('../.tmp-compat/replay.ts')
const inputs=JSON.parse(readFileSync('benchmark/inputs.json','utf8'))
const a=new old.Game({...defaults},42),b=new Game({...defaults},42),r=new history.Recorder(),s=new Recorder()
for(const [i,u] of inputs.entries()){
 r.begin(a);s.begin(b)
 assert.equal(a.cpu(),u);assert.equal(b.cpu(),u)
 a.step(u,true);b.step(u,true);r.end(a,u);s.end(b,u)
 if(i%120===119){assert.equal(digest(a),digest(b));assert.equal(a.snapshot(),b.snapshot())}
}
assert.deepEqual(s.clips,r.clips)
console.log("match",inputs.length,"steps",a.score,b.score,"m",s.clips.length,"clips")