import {VERSION} from './data.js?v=1.3.0-RC2';
import {createDiagnosticReport,finishDiagnosticReport,waitForDiagnostic} from './browser-diagnostics-report.js?v=1.3.0-RC2';
import {FINAL_CHECK_MENUS,FINAL_VARIANT_LABELS,validFinalCheck} from './wire-final-scenarios.js?v=1.3.0-RC2';

export function installWireFinalCheck({available,setActive,showReport}){
 const $=id=>document.getElementById(id);
 const panel=$('finalCheck'),setup=$('finalSetup'),actions=$('finalActions'),status=$('finalStatus');
 const menu=$('finalMenu'),variant=$('finalVariant'),classInput=$('finalClass'),slot=$('gameSlot');
 let report=null,current=null;
 $('finalBuild').textContent=VERSION+' / 実機受入 / 一時メモリ';

 function choice(){return {menu:menu.value,variant:variant.value,classId:classInput.value,assist:$('finalAssist').value==='ON',level:Number($('finalLevel').value)}}
 function syncMenu(reset=false){
  const definition=FINAL_CHECK_MENUS[menu.value];
  if(reset)variant.replaceChildren(...definition.variants.map(id=>new Option(FINAL_VARIANT_LABELS[id]??id,id)));
  const wing=[...classInput.options].find(option=>option.value==='WING');
  wing.disabled=!validFinalCheck({...choice(),classId:'WING'});
  if(wing.disabled&&wing.selected)classInput.value='RANGER';
  $('finalDurationRow').hidden=menu.value!=='PERFORMANCE';
  $('finalHelp').textContent=definition.help;
 }
 function row(id,state,actual){
  Object.assign(report.testResults.find(r=>r.testId===id),{status:state,actual});
 }
 function toMenu(){
  actions.hidden=true;setup.hidden=false;slot.classList.remove('final-game');
  $('finalStart').focus();
 }
 function finish(reason='FINISHED'){
  const run=current;
  if(!run)return;
  current=null;
  try{
   run.measured??=run.api?.finalMeasurement()??run.api?.finalMeasurement('STOPPED_'+reason);
   run.api?.stopTouchMonitor();
   const end=run.api?.snapshot(),observed=run.api?.finalObservation();
   if(end?.fault)report.exceptions.push({stage:'FINAL_CHECK_FRAME',message:end.fault});
   const attempt={choice:run.choice,initial:run.initial??null,elapsedMs:Math.round(performance.now()-run.started),
    reason,retry:run.retry,userResult:$('finalUser').value,events:run.events,eventCounts:run.eventCounts,truncatedEvents:run.truncated,
    observed,monitor:run.api?.touchReport(),performance:run.measured??null,storage:end?.storage??null,
    exceptions:report.exceptions.slice(run.exceptionStart)};
   report.attempts.push(attempt);
   report.inputResults=attempt.events;
   if(run.measured)report.performanceResults.push({scenario:run.choice.variant,...run.measured});
   if(run.initial){
    row('BOOT','PASS','隔離ゲームを起動');
    row('STORAGE',end?.storage.adapter==='MEMORY'?'PASS':'FAIL','隔離アダプター '+end?.storage.adapter);
    report.storageIsolation=end?.storage??null;
    report.environment.canvas=end?.resolution??null;
   }else row('BOOT',reason==='BOOT_ERROR'?'FAIL':'NOT RUN','ゲーム開始なし');
   row('MANUAL','NOT RUN','端末の自己申告は attempts[].userResult を参照');
   if(run.measured)row('FPS',run.measured.completed?'PASS':'CONDITIONAL','前景の実測を記録');
   row('ERRORS',report.exceptions.length?'FAIL':'PASS',`記録した例外 ${report.exceptions.length}件`);
   finishDiagnosticReport(report);
   showReport(report,`WIRE FINAL CHECK · ${report.attempts.length}件保存済み。コピーまたはJSON保存を選べます。`);
  }finally{
   run.controller.abort();clearInterval(run.timer);
   run.frame.remove();toMenu();
  }
 }
 function sample(run){
  const api=run.api,observed=api.finalObservation();
  const {state,player,wire,fault,direction,owners,buttons}=api.snapshot();
  const monitor=$('finalTouch').checked?` / 方向 ${direction.map(Number).join('')} / ポインター ${owners.length} / ${buttons.join(' ')||'未押下'}`:'';
  const damage=observed?.lastDamage;
  $('finalObserved').textContent=`${state} / LEVEL ${run.choice.level} / HP ${player?.hp??'—'} / 接続 ${observed?.attachments.length??0} / ${wire?.moving?.id??wire?.type??'—'}${monitor}${damage?` / 被弾 ${damage.cause} −${damage.amount}`:''}`;
  if(fault){status.textContent=fault;finish('FRAME_ERROR');return}
  if(!run.measureAt||run.measured)return;
  run.measured=api.finalMeasurement();
  if(run.measured){
   const p=run.measured,fps=p.fps?.toFixed(1)??'—';
   status.dataset.measurement=p.completed?'complete':'interrupted';
   status.textContent=`${p.completed?'計測完了':'中断または有効フレーム不足'} / ${fps} FPS / 有効 ${p.samples} / 除外 ${p.excluded}`;
  }else{
   const remaining=Math.max(0,Math.ceil((run.measureAt+run.duration+750-performance.now())/1000));
   status.textContent=`前景で計測中 / 残り約${remaining}秒`;
  }
 }
 async function start(options,retry=false){
  if(!validFinalCheck(options)||current)return;
  const controller=new AbortController(),{signal}=controller,frame=document.createElement('iframe');
  frame.title='WIRE FINAL CHECK 隔離ゲーム';
  frame.dataset.bossCampaignQa='1';frame.dataset.wireFinalCheck='1';
  const run=current={choice:options,controller,frame,events:[],eventCounts:{},truncated:0,
   started:performance.now(),retry,duration:Number($('finalDuration').value),exceptionStart:report.exceptions.length};
  setup.hidden=true;actions.hidden=false;slot.classList.add('final-game');delete status.dataset.measurement;
  $('finalUser').value='NOT RUN';$('finalRetry').disabled=true;$('finalMeasure').hidden=options.menu!=='PERFORMANCE';
  $('finalMeasure').disabled=true;status.textContent='隔離ゲームを起動中…';$('finalObserved').textContent='';
  frame.src='./index.html?debug=1&selftest=1';slot.replaceChildren(frame);
  const recordError=(event,stage)=>{if(report.exceptions.length<40)
   report.exceptions.push({stage,message:String(event.reason?.message??event.error?.message??event.message??event.reason??'error').slice(0,320)})};
  try{
   const win=frame.contentWindow;
   await waitForDiagnostic(()=>frame.contentDocument?.querySelector('#game'),signal,'ゲームDOM',12000);
   win.addEventListener('error',event=>recordError(event,'FINAL_CHECK_GAME'),{signal});
   win.addEventListener('unhandledrejection',event=>recordError(event,'FINAL_CHECK_PROMISE'),{signal});
   run.api=await waitForDiagnostic(()=>win.__PDF_SELFTEST__,signal,'隔離診断API',10000);
   await waitForDiagnostic(()=>{const s=run.api.snapshot();if(s.boot.error)throw Error(s.boot.error);return s.ready},signal,'ゲーム素材',15000);
   if(run.api.version!==VERSION)throw Error('診断ページとゲームの版が異なります');
   run.initial=run.api.startFinalCheck(options);
   if(!run.initial)throw Error('試験を開始できません');
   const track=event=>{
    const type=event.type,trusted=event.isTrusted;
    run.eventCounts[type]=(run.eventCounts[type]??0)+1;
    if(run.events.length>=512){run.truncated++;return}
    const input=run.api.snapshot();
    run.events.push({type,trusted,at:Math.round(performance.now()-run.started),key:event.key,
     pointerId:event.pointerId,pointerType:event.pointerType,orientation:matchMedia('(orientation: portrait)').matches?'portrait':'landscape',
     size:[innerWidth,innerHeight],target:event.target?.id??null,owners:input.owners,direction:input.direction,buttons:input.buttons});
   };
   for(const type of ['pointerdown','pointerup','pointercancel','lostpointercapture','keydown','keyup'])
    win.addEventListener(type,track,{signal,capture:true});
   window.addEventListener('resize',track,{signal});
   window.addEventListener('orientationchange',track,{signal});
   document.addEventListener('visibilitychange',track,{signal});
   $('finalRetry').disabled=false;$('finalMeasure').disabled=false;
   status.textContent=`${FINAL_CHECK_MENUS[options.menu].label} / ${options.classId} / 無敵 ${options.assist?'ON':'OFF'} / ${options.variant}`;
   if($('finalTouch').checked)run.api.startTouchMonitor();
   frame.scrollIntoView({block:'nearest'});
   run.timer=setInterval(()=>sample(run),250);
   sample(run);
  }catch(error){
   if(signal.aborted)return;
   recordError(error,'FINAL_CHECK_BOOT');finish('BOOT_ERROR');
  }
 }

 $('finalOpen').addEventListener('click',()=>{
  if(!available())return;
  setActive(true);panel.hidden=false;slot.replaceChildren();
  report=createDiagnosticReport(VERSION,'WIRE_FINAL_CHECK',{browserUA:navigator.userAgent,
   platformHint:navigator.userAgentData?.platform??navigator.platform,viewport:[innerWidth,innerHeight],
   dpr:devicePixelRatio,touchPoints:navigator.maxTouchPoints??0,visibility:document.visibilityState,
   kind:'環境情報 / 実機の結果は自己申告'});
  report.buildIdentifier=VERSION;report.attempts=[];
  syncMenu(true);toMenu();
 });
 $('finalClose').addEventListener('click',()=>{finish('CLOSED');panel.hidden=true;setActive(false);$('finalOpen').focus()});
 menu.addEventListener('change',()=>syncMenu(true));
 variant.addEventListener('change',()=>syncMenu());
 $('finalStart').addEventListener('click',()=>start(choice()));
 $('finalRetry').addEventListener('click',()=>{const previous=current?.choice;if(previous){finish('RETRY');start(previous,true)}});
 $('finalFinish').addEventListener('click',()=>finish());
 $('finalBack').addEventListener('click',()=>finish('BACK'));
 $('finalTouch').addEventListener('change',()=>{
  const api=current?.api;if(!api)return;
  if($('finalTouch').checked)api.startTouchMonitor();else api.stopTouchMonitor();
 });
 $('finalMeasure').addEventListener('click',()=>{
  const run=current;
  if(!run?.api?.startFinalMeasurement(run.duration))return;
  run.measureAt=performance.now();$('finalMeasure').disabled=true;
  status.dataset.measurement='running';
  run.frame.contentDocument.querySelector('#game')?.focus({preventScroll:true});
  sample(run);
 });
}
