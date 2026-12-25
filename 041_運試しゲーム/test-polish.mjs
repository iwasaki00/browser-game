import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';

const cwd=fileURLToPath(new URL('.',import.meta.url));
const source=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const old=process.argv.includes('--baseline');
const target={addEventListener(){},setPointerCapture(){}};
const input=old?execFileSync('git',['show','bd7f0a0:./input.js'],{cwd,encoding:'utf8'}):source('input.js');
const bind=runInNewContext(input+'\nbindFlick',{window:target,document:target});
function flick(type,step,speed,pause=0) {
  const handlers={};
  let result;
  bind({...target,getBoundingClientRect:()=>({width:272})},
    {...target,addEventListener:(n,f)=>handlers[n]=f},()=>true,
    (x,y)=>result=[x,y],()=>assert.fail('unexpected cancel'));
  const send=(name,t,timeStamp=t)=>handlers['pointer'+name]({
    timeStamp,button:0,pointerType:type,pointerId:1,isPrimary:true,
    clientX:speed*t*.0008,clientY:-speed*t*.0004,preventDefault(){}
  });
  send('down',0);
  for(let t=step;t<120;t+=step)send('move',t);
  send('move',120);
  send('up',120,120+pause);
  return result;
}
for(const speed of [0,140,750,2200]) {
  const mouse=flick('mouse',5,speed),touch=flick('touch',30,speed);
  console.log({speed,mouse,touch});
  if(!old)for(const [x,y] of [mouse,touch]) {
    assert(Math.abs(x-speed)<1e-6&&Math.abs(y+speed/2)<1e-6);
  }
  assert(flick('touch',30,speed,100).every(v=>v===0));
}
if(!old) {
  let tick;
  const {Block,Paper,Coin,Replay,withContacts}=runInNewContext(
    ['games/01-block/block.js','games/02-paper/paper.js','games/03-coin/coin.js','replay.js','sound.js'].map(source).join('\n')+
    '\n;({Block,Paper,Coin,Replay,withContacts})',{requestAnimationFrame:fn=>tick=fn});
  for(const [game,id,vx,vy,name] of [
    [Block,'01',800,0,'wood'],[Block,'01',0,1800,'wood'],
    [Paper,'02',800,0,'paperWall'],[Paper,'02',0,-1800,'lip'],
    [Coin,'03',1800,0,'coinWall'],[Coin,'03',0,-800,'rim']
  ]) {
    const m=game.launch(vx,vy);
    const tape=Replay.record(withContacts(id,m));
    for(const rate of [1,.5]) {
      let ms=0,done=false;
      const events=[];
      const emit=n=>events.push([n,ms]);
      Replay.play(tape,rate,()=>{},emit,()=>done=true,()=>emit('rim'));
      for(;!done&&ms<15000;ms+=5)tick(ms);
      assert(done);
      assert.deepEqual(events.map(e=>e[0]),[name,undefined]);
      [m.hit,m.impact].forEach((t,i)=>assert(Math.abs(events[i][1]-t*1000/rate)<=5.001));
    }
  }
  console.log('contact cues at 1x and 0.5x OK');
}
