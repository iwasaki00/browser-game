import test from 'node:test';
import assert from 'node:assert/strict';
import {createState} from '../src/engine';
import {harvestFixture} from '../src/dev-harvest';
import {riverCapabilities} from '../src/river';
import {riverToolComparison,validateRiverComparisonInvariant} from '../src/river-tool-compare';
import {acknowledgeGoldGuide,ensureGoldGuide,goldGuidePrompt,resetGoldGuideForDebug,setGoldGuideVisible} from '../src/gold-guide';
import {migrate} from '../src/save';

test('Phase 3.1 川底比較は既存能力値だけを読み、状態と回収判定を変更しない',()=>{
 const {state:s,tool}=harvestFixture('R-rope'),before=structuredClone(s),comparison=riverToolComparison(s,tool);
 assert.ok(validateRiverComparisonInvariant(s,tool));assert.deepEqual(s,before);assert.ok(comparison.rows.length>=2);
 for(const row of comparison.rows){const c=riverCapabilities(s,row.id);assert.equal(row.reach,c.reach);assert.equal(row.lift,c.lift);assert.equal(row.obstacle,c.hook?'対応':'非対応');}
 assert.doesNotMatch(comparison.targetNote,/R\d{3}|kg|工具箱|チェーン/);
});

test('Phase 3.1 回収可能な現在道具では不必要な候補を推薦しない',()=>{
 const {state:s,tool}=harvestFixture('R-rope');if(s.riverSession)s.riverSession.progress=.2;
 const comparison=riverToolComparison(s,tool);if(comparison.hasTarget){assert.equal(comparison.currentReady,true);assert.equal(comparison.rows.some(r=>r.recommended),false);}
});

test('Phase 3.1 河原ガイドは閉じる・再表示・確認済みを互換保存する',()=>{
 const {state:s}=harvestFixture('G-guide-new'),guide=ensureGoldGuide(s),prompt=goldGuidePrompt(s);
 assert.equal(guide.dismissed,false);assert.ok(prompt);acknowledgeGoldGuide(s,prompt!.step);setGoldGuideVisible(s,false);assert.equal(goldGuidePrompt(s),undefined);
 const restored=migrate(structuredClone(s));assert.deepEqual(restored.goldGuide,s.goldGuide);setGoldGuideVisible(restored,true);assert.ok(goldGuidePrompt(restored,undefined,true));
 const legacy=createState(9);delete legacy.goldGuide;assert.equal(migrate(legacy).goldGuide,undefined);
});

test('Phase 3.1 DEBUGで未確認・確認済みガイドを再現し、不正状態を拒否する',()=>{
 const fresh=harvestFixture('G-guide-new').state,seen=harvestFixture('G-guide-seen').state;
 assert.deepEqual(fresh.goldGuide,{version:1,dismissed:false,seen:[]});assert.equal(seen.goldGuide?.dismissed,true);assert.equal(seen.goldGuide?.seen.length,4);
 const bad=createState(2);resetGoldGuideForDebug(bad);bad.goldGuide!.seen=['gather','gather'];assert.throws(()=>migrate(bad),/河原ガイド/);
});
