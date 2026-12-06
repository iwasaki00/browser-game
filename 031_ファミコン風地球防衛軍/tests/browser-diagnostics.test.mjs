import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runtime} from './helpers/runtime.mjs';
import {SAVE_KEY,VERSION} from '../js/data.js';
import {createDiagnosticReport,validateDiagnosticReport,frameMetrics,diagnosticWait,waitForDiagnostic,finishDiagnosticReport} from '../js/browser-diagnostics-report.js';
import {publicGameSource} from '../tools/public-candidate.mjs';

test('self-test boot selects memory before save normalization and URL modes remain distinct',()=>{
 const seed={version:2,clearedMissions:['M01'],selectedClass:'SCOUT'};
 const r=runtime(seed,{search:'?debug=1&selftest=1',recordDraw:false});
 assert.equal(r.run('window.__PDF_SELFTEST__.snapshot().storage.adapter'),'MEMORY');
 assert.equal(r.run('save.selectedClass'),'RANGER');
 r.run("save.selectedClass='WING';storeSave();startLab(true);wireMode='HYBRID'");
 r.click('wire-save');r.run('window.__PDF_SELFTEST__.exit()');
 assert.deepEqual(JSON.parse(r.storage.get(SAVE_KEY)),seed);assert.equal(r.writes.length,0);
 for(const search of ['?selftest=1','?debug=2&selftest=1','?debug=1&selftest=2'])
  assert.equal(runtime(null,{search}).run('typeof window.__PDF_SELFTEST__'),'undefined');
});

test('public debug-off bootstrap also prevents the diagnostics bridge',()=>{
 const s=readFileSync(new URL('../js/game.js',import.meta.url),'utf8');
 const r=runtime(null,{search:'?debug=1&selftest=1',sourceText:publicGameSource(s)});
 assert.equal(r.run('typeof window.__PDF_SELFTEST__'),'undefined');
 assert.equal(r.run('diagnosticStorage'),null);
});

test('diagnostic jobs are cancellable and initialisation timeout is reported',async()=>{
 const controller=new AbortController(),job=diagnosticWait(300,controller.signal);
 controller.abort();
 await assert.rejects(job,{name:'AbortError'});
 await assert.rejects(waitForDiagnostic(()=>false,new AbortController().signal,'game-init',20),/game-init timeout/);
 assert.equal(await waitForDiagnostic(()=>42,new AbortController().signal,'answer'),42);
});

test('diagnostic JSON distinguishes failures, skipped cases and absent measured fps',()=>{
 const result=createDiagnosticReport(VERSION,'FULL',{viewport:[800,600]});
 result.testResults[0].status='PASS';
 result.testResults[1].status='FAIL';
 finishDiagnosticReport(result);
 assert.equal(result.overallStatus,'FAIL');
 assert.ok(result.skippedTests.includes('FPS'));
 assert.deepEqual(validateDiagnosticReport(JSON.parse(JSON.stringify(result)),VERSION).failures,[]);
 assert.ok(validateDiagnosticReport(result,'old').failures.length>0);
 result.testResults.pop();
 assert.ok(validateDiagnosticReport(result,VERSION).warnings.length>0);
 assert.equal(frameMetrics([],3).status,'NOT AVAILABLE');
 const sample=frameMetrics([16,16,16,51,120].map(dt=>({dt,updateMs:1,drawMs:2})),2);
 assert.equal(sample.p95Ms,120);assert.equal(sample.over50,2);assert.equal(sample.excluded,2);
});
