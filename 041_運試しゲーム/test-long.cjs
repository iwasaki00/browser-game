'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {LongShot:L,Replay}=new Function(['games/11-long-shot/long-shot','replay'].map(n=>
  fs.readFileSync(__dirname+'/'+n+'.js','utf8')).join('\n')+'\nreturn {LongShot,Replay}')();
for(const route of 'ABC'){
  let min=12,max=0,step=0,pan=0;
  for(let i=0;i<1024;i++){
    const a=i*Math.PI/64,r=i===0?0:i>=1016?1e6:1+i%97;
    const p=L.pull(Math.cos(a)*r,Math.sin(a)*r),m=L.launch(route,p);
    const tape=Replay.record(m);
    min=Math.min(min,m.length);max=Math.max(max,m.length);
    assert(m.length>=7&&m.length<=12);
    const start=m.pose(0),end=m.pose(m.impact);
    assert(start.x===p.x&&start.y===p.y);
    assert(Math.abs(end.x-L.goal)<1e-6&&Math.abs(end.y-424)<1e-6);
    assert.deepEqual(m.pose(m.length),end);
    const contacts=m.cues.slice(1).map(c=>c.time);
    if(route==='A'){
      assert.equal(contacts.length,0);
      assert(m.pose(m.flight/2).y<205);
    }else if(route==='B'){
      assert.equal(contacts.length,4);
      contacts.forEach((t,k)=>{
        const {x,y,pad}=m.pose(t),sign=k===1?-1:1;
        assert(Math.abs(y-(k===1?256:388))<1e-8);
        if(k===1)assert(Math.abs(x-pad)<1e-8);
        assert(sign*(y-m.pose(t-.001).y)>0&&sign*(m.pose(t+.001).y-y)<0);
      });
    }else{
      assert.equal(contacts.length,1);
      const at=m.pose(m.flight),before=m.pose(m.flight-.1);
      assert.equal(at.y,388);assert.equal(before.y,388);
      assert(Math.abs(at.x-L.lip)<1e-6&&at.x-before.x<1);
      assert(m.pose(m.flight+.5).y>388);
    }
    let prev=start,v;
    for(let j=1;j<=Math.ceil(m.length*120);j++){
      const t=j/120,b=m.pose(t);
      const d=[b.x-prev.x,b.y-prev.y,b.angle-prev.angle,b.camera-prev.camera];
      step=Math.max(step,Math.hypot(d[0],d[1]));pan=Math.max(pan,d[3]);
      assert(step<5&&d[0]>=-1e-8&&pan<3.5&&d[3]>=-1e-8&&Math.abs(d[2])<.27);
      assert(b.x-b.camera>=12&&b.x-b.camera<=328&&b.y>=90&&b.y<=424.001);
      assert(Math.hypot(Math.max(0,b.x-L.lip),Math.max(0,400-b.y))>=11.999);
      if(b.pad&&Math.abs(b.x-b.pad)<=56)assert(b.y>=256-1e-8);
      if(v){
        const contact=contacts.some(c=>Math.abs(t-c)<.018)||Math.abs(t-m.impact)<.018;
        assert(Math.abs(d[0]-v[0])<.08&&Math.abs(d[2]-v[2])<.01&&Math.abs(d[3]-v[3])<.31);
        if(!contact)assert(Math.abs(d[1]-v[1])<.09);
      }
      if(j%13===0&&t<m.length){
        const slow=Replay.sample(tape,(j/60)*.5);
        for(const k of tape.channels)assert(Math.abs(slow[k]-b[k])<1e-7);
      }
      v=d;prev=b;
    }
  }
  console.log({route,passed:1024,min,max,step,pan});
}
