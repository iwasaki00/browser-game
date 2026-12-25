'use strict';
// Compare matched successes only. Never use this subset to report success rates.
const fs=require('node:fs'),assert=require('node:assert/strict');
const dir=__dirname+'/feel-1.6.2/';
const {L,S,F,D}=new Function(['games/11-long-shot/shot-physics','games/11-long-shot/long-shot','replay','games/11-long-shot/review-data','games/11-long-shot/feel-physics'].map(n=>
  fs.readFileSync(__dirname+'/'+n+'.js','utf8')).join('\n')+'\nreturn {L:LongShot,S:ShotPhysics,F:Feel,D:ReviewData}')();
const prior=require('./feel-1.6.2/search.json');
let summary='# 同一入力での比較（v1.6.2）\n\n各ルート内で4条件とも成功した入力を使用。表は算術平均。未到達を含めた探索率と物理設定は [全体レポート](REPORT.md) を参照。縁は入口通過時の水平速度、直前は底との接触直前の速さ。時間は秒。\n';
for(const route of 'ABC'){
  const rows=prior.filter(r=>r.route===route);
  const rejected=new Set(rows.flatMap(r=>r.failed)),models=[S,...[1,2,3].map(id=>F.candidate(route,id))];
  let seed=1600,count=0;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const totals=models.map(()=>[]);
  for(let i=0;i<1024;i++){
    const a=i<32?i*Math.PI/4:random()*Math.PI*2;
    const d=i===0?0:i<32?[5,32,70,1e6][Math.floor(i/8)]:random()*100;
    if(rejected.has(i))continue;
    count++;
    const p=L.pull(d*Math.cos(a),d*Math.sin(a));
    for(const [id,model] of models.entries()){
      const result=model.search(route,p),shot=result.shot;
      assert(shot?.success);
      const s=D.read(route,shot,result),m=s.metrics;
      const b=s.events.filter(h=>h.kind.startsWith('deck')&&h.e>0);
      const values=[m.path,m.air,m.arrival,m.contacts,m.max,m.min,m.before,m.stall,
        ...(route==='B'?[b[1].t-b[0].t,...(b[2]?[b[2].t-b[1].t]:[])]:route==='C'?[shot.edgeSpeed]:[])];
      values.forEach((v,k)=>{
        assert(Number.isFinite(v));
        totals[id][k]=(totals[id][k]||0)+v;
      });
    }
  }
  const headings=['条件','距離','滞空','到達','衝突','最高速','最低速','直前','停滞',...(route==='B'?['反射間隔1','反射間隔2']:route==='C'?['縁']:[])];
  const table=[headings,headings.map(()=>'---'),...totals.map((row,id)=>{
    const cells=[route+id,...row.map(v=>(v/count).toFixed(2))];
    if(cells.length<headings.length)cells.push('—');
    return cells;
  })];
  summary+='\n## '+route+'　各'+count+'入力\n\n'+table.map(row=>'| '+row.join(' | ')+' |').join('\n')+'\n';
  console.log(route,count);
}
fs.writeFileSync(dir+'matched.md',summary);
