'use strict';
// Outcomes under the normal rules. Original route tests still exercise legacy models.
const assert=require('node:assert/strict');
const fs=require('fs');const {Physical:P,Replay,Coin,Bottle,Pool}=new Function(['replay','games/01-block/block','games/02-paper/paper','games/03-coin/coin','games/04-bottle/bottle','games/05-hoops/hoops','games/06-pool/pool','games/09-darts/darts','physical','floor-play'].map(n=>fs.readFileSync(n+'.js','utf8')).join('\n')+';return {Physical,Replay,Coin,Bottle,Pool}')();
const aimed={'01':[0,1000],'02':[0,-1000],'03':[0,1000],'04':[0,-1640],
  '05':[0,-1000],'06':[500,-1200],'09':[0,-650]};
const kinds=t=>t.contacts.map(c=>c.kind);
const pos=p=>[p.x??p.x0,p.y??p.y0];
function check(id,x,y){
  const tape=P.launch(id,x,y),{frames,success,reason,length}=tape;
  const [a,b]=pos(frames[0]),[u,v]=pos(frames[1]);
  if(Math.hypot(x,y)>10&&!(id==='04'&&y>=0))
    assert((u-a)*x+(v-b)*y>0,id+' direction');
  assert(length>0&&length<7);
  assert.equal(success,reason==='goal');
  assert.equal(success,Number.isFinite(tape.impact));
  for(const [i,f] of frames.entries()){
    assert(tape.channels.every(k=>Number.isFinite(f[k])));
    if(i){
      const [x0,y0]=pos(frames[i-1]),[x1,y1]=pos(f);
      assert(Math.hypot(x1-x0,y1-y0)<5,id+' jump');
    }
    if(id==='04')assert(f.y+Bottle.support(f.angle)<=Bottle.floor+.01);
    if(id==='06')for(let j=0;j<4;j++)for(let k=0;k<j;k++)
      if(!f['sink'+j]&&!f['sink'+k])
        assert(Math.hypot(f['x'+j]-f['x'+k],f['y'+j]-f['y'+k])>=2*Pool.r-.01);
  }
  const f=frames.at(-1);
  if(success)switch(id){
    case '01':assert(f.depth===1&&Math.abs(f.x-170)<=2&&Math.abs(f.y-378)<=2);break;
    case '02':assert.deepEqual(kinds(tape).filter(k=>k!=='bin').slice(-2),['entry','bottom']);break;
    case '03':assert(f.depth===1&&Math.abs(f.x-170)+Coin.width(f.angle)/2<=7&&Math.abs(f.y-330)<=8);break;
    case '04':assert(kinds(tape).includes('floor')&&Math.abs(Math.sin(f.angle))<.012);break;
    case '05':assert.deepEqual(kinds(tape).slice(-2),['entry','net']);break;
    case '06':assert(tape.contacts.some(c=>c.kind==='pocket'&&c.i>0)&&kinds(tape).includes('ball'));break;
    case '09':assert(f.gap0===0&&f.depth0>7&&Math.hypot(f.x0-170,f.y0-151)<=14);
  }
  // Use the actual playback clock at both rates, including miss sound events.
  function play(rate){
    let tick,done=false;const log=[];
    global.requestAnimationFrame=fn=>{tick=fn;};
    Replay.play(tape,rate,p=>log.push(p),cue=>log.push(cue),()=>done=true);
    for(let i=0;i<=Math.ceil(length*60);i++)tick(i*1000/60/rate);
    assert(done);
    return log;
  }
  assert.deepEqual(play(.5),play(1));
  return tape;
}
for(const [id,[x,y]] of Object.entries(aimed)){
  const dir=Math.sign(y);
  const rows=[[x,y],[x+95,y],[1000,0],[0,-1000*dir],[0,dir],[0,dir*100000],[0,0],[-9000,dir*700]];
  const tests=rows.map(p=>check(id,...p));
  assert(tests[0].success);
  for(const i of [3,4,6])assert(!tests[i].success);
  assert.deepEqual(tests[0],P.launch(id,x,y));
  console.log(id,tests.map(t=>t.reason).join(' '));
}
for(const [id,x,y,path] of [
  ['03',0,-100000,'end opening'],['02',0,-960,'rim entry bottom'],
  ['05',0,-880,'rim rim rim entry net'],['06',68,-800,'rail ball pocket'],
  ['06',-500,1200,'rail rail rail ball pocket']]){
  const t=check(id,x,y);
  assert(t.success);
  assert.equal(kinds(t).join(' '),path);
}
assert.equal(check('09',0,-1000).reason,'outside-bull');
assert(!check('04',0,1640).success);
// Grazing the inner rim used to project the ball onto the outside of the bin.
const angle=-18*Math.PI/180;
check('02',1460*Math.sin(angle),-1460*Math.cos(angle));
console.log('PASS 56 + 8');
