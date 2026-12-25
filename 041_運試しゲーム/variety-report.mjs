import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const read=f=>readFileSync(new URL(f+'.js',import.meta.url),'utf8');
const files=['games/01-block/block','games/02-paper/paper','games/03-coin/coin','games/04-bottle/bottle','games/05-hoops/hoops','games/06-pool/pool','games/07-puzzle/puzzle','games/08-usb/usb','games/09-darts/darts','games/10-cable/cable'];
const models=new Function(files.map(read).join('\n')+'\nreturn [Block,Paper,Coin,Bottle,Hoops,Pool,Puzzle,USB,Darts,Cable]')();
const V=process.argv.includes('--legacy')?null:new Function(read('variety')+';return Variety')();
function rng(s){return ()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);}
function profile(m,id) {
  const points=[];
  for(let i=1;i<=8;i++) {
    const p=m.pose(m.length*i/10),k=id==='10'?74:id==='07'?m.selected:0;
    if(id==='07'||id==='06')for(let j=0;j<4;j++)points.push([p['x'+j],p['y'+j]]);
    else points.push([p.x??p['x'+k],p.y??p['y'+k]]);
  }
  return points;
}
const percent=x=>(100*x).toFixed(2);
console.log('# MIRACLE VARIETY\n\n各作品・各モード10,000回。入力と特別枠は同じ乱数列。詳細は VARIETY.md を参照。');
for(const [i,model] of models.entries()) {
  const id=String(i+1).padStart(2,'0');
  console.log('\n## '+id+' '+files[i].split('/').at(-1)+'\n\n|方式|100回|1,000回|10,000回|最長連続|類似%|平均秒|経路別 出現% / 平均秒|\n|---|---|---|---|---|---|---|---|');
  let legacyRare;
  for(const mode of ['v1.1',...(V?V.modes:[])]) {
    const input=rng(1200),rare=rng(1201),choice=rng(1202);
    const counts={},history=[],row=[mode];
    let repeated=0,longest=0,run=0,total=0,similar=0,prev,prevLength,special=0;
    for(let j=1;j<=10000;j++) {
      const a=Math.floor(input()*16)*Math.PI/8,speed=[140,750,2200][Math.floor(input()*3)];
      const x=Math.cos(a)*speed,y=Math.sin(a)*speed,r=rare(),u=choice();
      const selected=i===6?0:i===9?{}:undefined;
      const m=mode==='v1.1'?model.launch(x,y,...(i===6||i===9?[selected]:[]),i<3?undefined:()=>r):
        V.choose({id,model},x,y,selected,mode,history,()=>r,()=>u);
      const {route,length}=m;
      if(i>=3&&r<(i===3?.04:.05)) {
        assert.equal(route,['cap','buzzer','long','together','wall','triple','ring'][i-3]);
        special++;
      }
      const stats=counts[route]??={n:0,seconds:0};
      stats.n++;stats.seconds+=length;total+=length;
      if(history.at(-1)===route) {run++;repeated++;} else run=1;
      longest=Math.max(longest,run);
      history.push(route);if(history.length>5)history.shift();
      if(j<=1000) {
        const points=profile(m,id);
        if(prev&&Math.abs(prevLength-length)<.25&&points.reduce((s,[x,y],k)=>s+Math.hypot(x-prev[k][0],y-prev[k][1]),0)/points.length<16)similar++;
        prev=points;prevLength=length;
      }
      if([100,1000,10000].includes(j))row.push(percent(repeated/(j-1))+'% · '+Object.keys(counts).length);
    }
    legacyRare??=special;assert.equal(special,legacyRare);
    if(V)assert.equal(Object.keys(counts).length,(i<3?3:4)+(i===6&&mode!=='v1.1'?1:0));
    row.push(longest,percent(similar/999),(total/10000).toFixed(2),
      Object.entries(counts).sort().map(([name,s])=>name+' '+percent(s.n/10000)+' / '+(s.seconds/s.n).toFixed(2)).join(' · '));
    console.log('|'+row.join('|')+'|');
  }
}
