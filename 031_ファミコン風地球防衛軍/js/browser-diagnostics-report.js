export const DIAGNOSTIC_SCHEMA=1;
export const DIAGNOSTIC_TESTS=Object.freeze({
 JAVASCRIPT:'JavaScript', DOM:'DOM', BOOT:'ゲーム初期化', CANVAS:'Canvas描画', RAF:'継続描画',
 INPUT:'DOM入力', FIXED:'固定ワイヤー', MOVING:'移動足場ワイヤー', CAMPAIGN_MOVING:'M04本編の輸送足場', CAMPAIGN_BOSS:'隔離キャンペーンのボス接続', BOSS:'ボスワイヤー',
 BREAK:'部位破壊', PHASE:'形態切替', DEFEAT:'ボス撃破', RETRY:'リトライ', EXIT:'LAB終了',
 STORAGE:'保存隔離', FPS:'前景フレーム計測', MANUAL:'人手入力', ERRORS:'例外監視'
});
export const STATUSES=Object.freeze(['NOT RUN','RUNNING','PASS','CONDITIONAL','FAIL','SKIPPED']);
export function diagnosticWait(ms,signal){
 return new Promise((resolve,reject)=>{
  signal.throwIfAborted();
  const abort=()=>{clearTimeout(timer);reject(signal.reason)};
  const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve()},ms);
  signal.addEventListener('abort',abort,{once:true});
 });
}
export async function waitForDiagnostic(check,signal,label,timeout=5000){
 const start=performance.now();
 while(performance.now()-start<timeout){
  signal.throwIfAborted();
  const result=check();
  if(result)return result;
  await diagnosticWait(25,signal);
 }
 throw Error(label+' timeout');
}
export function frameMetrics(samples,excluded=0){
 if(samples.length<5)return {samples:samples.length,excluded,status:'NOT AVAILABLE'};
 const times=samples.map(s=>s.dt).sort((a,b)=>a-b);
 const at=p=>times[Math.max(0,Math.ceil(times.length*p)-1)];
 const total=times.reduce((sum,n)=>sum+n,0),average=key=>samples.reduce((sum,s)=>sum+s[key],0)/samples.length;
 return {status:'MEASURED',samples:samples.length,excluded,observedMs:total,fps:times.length*1000/total,medianMs:at(.5),p95Ms:at(.95),p99Ms:at(.99),maxMs:times.at(-1),
  over33:times.filter(v=>v>33.3).length,over50:times.filter(v=>v>50).length,over100:times.filter(v=>v>100).length,
  averageUpdateMs:average('updateMs'),averageDrawMs:average('drawMs')};
}
export function createDiagnosticReport(gameVersion,mode,environment,executedAt=new Date().toISOString()){
 return {schemaVersion:DIAGNOSTIC_SCHEMA,gameVersion,executedAt,environment,diagnosticMode:mode,
  initializationStages:[],testResults:Object.entries(DIAGNOSTIC_TESTS).map(([testId,name])=>({testId,name,status:'NOT RUN'})),
  inputResults:[],performanceResults:[],exceptions:[],storageIsolation:null,skippedTests:[],
  knownLimitations:['DOM合成イベントと実機の指操作は別扱い','前景実測FPSは実行環境ごとの参考値'],overallStatus:'NOT RUN'};
}
export function finishDiagnosticReport(report){
 report.skippedTests=report.testResults.filter(t=>['NOT RUN','SKIPPED'].includes(t.status)).map(t=>t.testId);
 report.overallStatus=report.testResults.some(t=>t.status==='FAIL')?'FAIL':
  report.testResults.some(t=>t.status==='PASS')?'CONDITIONAL':'NOT RUN';
 return report;
}
export function validateDiagnosticReport(report,version){
 const failures=[],warnings=[];
 if(!report||typeof report!=='object'||Array.isArray(report))return {failures:['expected a JSON object'],warnings};
 if(report.schemaVersion!==DIAGNOSTIC_SCHEMA)failures.push('unsupported schemaVersion');
 if(report.gameVersion!==version)failures.push('gameVersion differs from current source');
 if(typeof report.executedAt!=='string'||!Number.isFinite(Date.parse(report.executedAt)))failures.push('invalid executedAt');
 if(!['QUICK','FULL','MANUAL','PERFORMANCE','WIRE_FINAL_CHECK'].includes(report.diagnosticMode))failures.push('invalid diagnosticMode');
 if(!report.environment||typeof report.environment!=='object'||Array.isArray(report.environment))failures.push('missing environment');
 if(!STATUSES.includes(report.overallStatus))failures.push('invalid overallStatus');
 for(const key of ['initializationStages','inputResults','performanceResults','exceptions','skippedTests','knownLimitations'])
  if(!Array.isArray(report[key]))failures.push('invalid '+key);
 if(!Array.isArray(report.testResults)){failures.push('missing testResults');return {failures,warnings}}
 const present=new Set();
 for(const r of report.testResults){
  if(!r||!Object.hasOwn(DIAGNOSTIC_TESTS,r.testId)||present.has(r.testId)||!STATUSES.includes(r.status))failures.push('invalid or duplicate test result');
  else present.add(r.testId);
 }
 for(const id of Object.keys(DIAGNOSTIC_TESTS))if(!present.has(id))warnings.push('missing test '+id);
 if(report.diagnosticMode==='PERFORMANCE'&&!report.performanceResults?.some(r=>r?.status==='MEASURED'&&Number.isFinite(r.fps)))warnings.push('no valid measured FPS');
 if(report.diagnosticMode==='WIRE_FINAL_CHECK'){
  if(typeof report.buildIdentifier!=='string'||!report.buildIdentifier||!Array.isArray(report.attempts)||!report.attempts.length)
   failures.push('missing final check build or attempts');
  else for(const attempt of report.attempts){
   if(!attempt||!['OK','NG','NOT RUN'].includes(attempt.userResult)||!attempt.choice||!Array.isArray(attempt.events))
    failures.push('invalid final check attempt');
  }
 }
 return {failures,warnings};
}
