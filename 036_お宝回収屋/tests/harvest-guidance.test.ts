import test from 'node:test';
import assert from 'node:assert/strict';
import {addPlot,createState,plot,previousScanReading,scan,type Find} from '../src/engine';
import {detectorDecision,goldDecision,riverDecision} from '../src/harvest-guidance';
import {harvestFixture} from '../src/dev-harvest';
import {availableGrains} from '../src/gold';

test('PHASE3 探知の変化と深さを既存読取値から道具判断へ変換する',()=>{
 const previous={strength:.2,band:'弱',depthHint:'深そう',character:'小さな金属'};
 const current={strength:.55,band:'中',depthHint:'深そう',character:'小さな金属'};
 const decision=detectorDecision(current,previous,['B101','B105']);
 assert.equal(decision.trend,'up');
 assert.match(decision.trendLabel,/強く/);
 assert.match(decision.toolHint,/大型砂用スコップ|届く深さ/);
 assert.equal(detectorDecision({...current,strength:.1,band:'なし'},current,[]).trend,'none');
});

test('PHASE3 走査比較は保存データを増やさず直前の実読取値を保持する',()=>{
 const s=createState(3030),f:Find={uid:'phase3-target',id:'B007',x:180,y:150,depth:210,quality:1,state:'buried',tool:'hand'};
 plot(s).items=[f];s.ownedTools.push('B201');
 scan(s,240,150,'B201');const first={...s.lastScan!};scan(s,185,150,'B201');
 assert.deepEqual(previousScanReading(s),first);
 assert.equal('previousScan' in s,false);
 addPlot(s,3031);scan(s,180,150,'B201');assert.equal(previousScanReading(s),undefined);
});

test('PHASE3 川底判断は既存の距離・重量判定と持替え候補だけを表示する',()=>{
 const {state:s,tool}=harvestFixture('R-heavy'),f=plot(s).items.filter(f=>f.state==='buried').sort((a,b)=>(b.weight??0)-(a.weight??0))[0];
 const before=JSON.stringify(s),decision=riverDecision(s,tool,f.uid)!;
 assert.ok(['余裕あり','ぎりぎり','不足'].includes(decision.reach));
 assert.equal(decision.lift,'不足');
 assert.match(decision.reason,/重く/);
 assert.equal(JSON.stringify(s),before);
});

test('PHASE3 河原工程表示は既存在庫・進捗・回収可能粒からのみ算出する',()=>{
 const {state:s}=harvestFixture('G-pan'),b=s.gravelBatches![0],before=JSON.stringify(s);
 const decision=goldDecision(b,s.goldWork,availableGrains(s,b).length,'G102');
 assert.deepEqual(decision.stages.map(x=>x.id),['gather','screen','separate','recover']);
 assert.ok(decision.stages.every(x=>x.progress>=0&&x.progress<=1));
 assert.equal(JSON.stringify(s),before);
 assert.match(goldDecision(undefined,undefined,0,'hand').next,/砂利/);
});
