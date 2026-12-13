import {VERSION} from './data.js?v=1.3.0-RC2';
import {installWireFinalCheck} from './wire-final-check.js?v=1.3.0-RC2';
import {createDiagnosticReport,finishDiagnosticReport,frameMetrics,diagnosticWait as wait,waitForDiagnostic as until} from './browser-diagnostics-report.js?v=1.3.0-RC2';

const byId=id=>document.getElementById(id), progress=byId('progress'),slot=byId('gameSlot'), box=byId('report');
const controls=[...document.querySelectorAll('[data-mode]')];
let running=null,report=null,finalCheckActive=false;
progress.textContent='JavaScript起動済み。実行する診断を選んでください。';

function assert(ok,message){if(!ok)throw Error(message)}
function publish(){
 box.textContent=JSON.stringify(report,null,2);
 box.value=box.textContent;
 byId('copy').disabled=byId('download').disabled=false;
 byId('results').replaceChildren(...report.testResults.map(t=>{
  const row=document.createElement('li');row.textContent=`${t.name} · ${t.status}`;return row;
 }));
}
function recordError(error,stage){
 if(report.exceptions.length>=40)return;
 report.exceptions.push({stage,message:String(error?.message??error).slice(0,320),stack:String(error?.stack??'').replaceAll(location.origin,'').slice(0,800)});
}

async function run(mode){
 if(running||finalCheckActive)return;
 const controller=new AbortController(),{signal}=controller;running=controller;
 report=createDiagnosticReport(VERSION,mode,{
  browserUA:navigator.userAgent||'UNKNOWN',platformHint:navigator.userAgentData?.platform||navigator.platform||'UNKNOWN',
  viewport:[innerWidth,innerHeight],orientation:matchMedia('(orientation: portrait)').matches?'portrait':'landscape',
  dpr:devicePixelRatio,touchPoints:navigator.maxTouchPoints??'UNKNOWN',visibility:document.visibilityState??'UNKNOWN',
  canvas:'UNKNOWN',kind:'PC / 実機は利用者確認',memory:'NOT AVAILABLE'
 });
 controls.forEach(b=>b.disabled=true);byId('stop').disabled=false;
 byId('finalOpen').disabled=true;
 let win,api,doc,canvas,shotHeld=false;
 const keys=new Set(),pausedReasons=new Set();
 const frame=document.createElement('iframe');frame.title='自己診断用ゲーム画面';
 frame.dataset.bossCampaignQa='1';
 const mark=(id,start,actual)=>report.initializationStages.push({id,startedMs:start,endedMs:performance.now(),actual});
 const pause=()=>{if(document.hidden)pausedReasons.add('visibility')};
 document.addEventListener('visibilitychange',pause,{signal});
 const key=(name,pressed)=>{
  if(pressed)keys.add(name);else keys.delete(name);
  win.dispatchEvent(new win.KeyboardEvent(pressed?'keydown':'keyup',{key:name,bubbles:true,cancelable:true}));
 };
 const click=action=>{
  const target=doc.querySelector(`[data-action="${action}"]`);
  assert(target,'ボタンが見つかりません '+action);target.click();
 };
 const stopFire=()=>{
  if(shotHeld)win.dispatchEvent(new win.PointerEvent('pointerup',{pointerType:'mouse'}));
  shotHeld=false;
 };
 const perform=async(id,conditions,expected,fn)=>{
  const row=report.testResults.find(t=>t.testId===id);
  Object.assign(row,{conditions,expected,status:'RUNNING',startedAt:new Date().toISOString()});
  progress.textContent=row.name+'を試験中';
  publish();const started=performance.now();
  try{
   const result=await fn();
   Object.assign(row,{status:result?.status??'PASS',actual:result?.actual??'期待条件を確認',metrics:result?.metrics,evidence:result?.evidence});
  }catch(error){
   if(signal.aborted)row.status='SKIPPED';
   else{row.status='FAIL';row.error=String(error.message??error)}
  }
  row.duration=Math.round(performance.now()-started);publish();
  return row.status==='PASS';
 };
 const snapshot=()=>api.snapshot();
 const testPad=async()=>{
  assert(api.openCourse('01'),'入力試験のコース開始失敗');
  const pad=doc.querySelector('#directionPad'),rect=pad.getBoundingClientRect();
  assert(rect.width>0&&rect.height>0,'方向パッドの寸法が無効');
  const center=[rect.left+rect.width/2,rect.top+rect.height/2];
  const hit=()=>doc.elementFromPoint(...center);
  // Recreate the old inherited hit-testing rule, then verify the real CSS.
  pad.style.pointerEvents='none';
  let oldBlocked;
  try{oldBlocked=hit()!==pad}finally{pad.style.removeProperty('pointer-events')}
  assert(oldBlocked&&hit()===pad,'中心のヒットテストに失敗');
  assert(win.getComputedStyle(pad).touchAction==='none','方向パッドのtouch-actionが無効');
  const table=[];
  api.startTouchMonitor();
  try{
   for(const [x,y] of [[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,0]]){
    const clientX=center[0]+x*rect.width*.34,clientY=center[1]+y*rect.height*.34;
    const el=doc.elementFromPoint(clientX,clientY);
    assert(el===pad,'方向領域が別の要素に遮られている');
    el.dispatchEvent(new win.PointerEvent('pointerdown',{pointerId:901,pointerType:'touch',isPrimary:false,clientX,clientY,bubbles:true,cancelable:true}));
    const active=snapshot().direction;
    assert(JSON.stringify(active)===JSON.stringify([x<0,x>0,y<0,y>0]),'方向判定が不一致 '+[x,y]);
    win.dispatchEvent(new win.PointerEvent('pointerup',{pointerId:901,pointerType:'touch'}));
    assert(snapshot().direction.every(v=>!v),'解放後も方向入力が残った');
    table.push({x,y,active});
   }
   report.touchInput=api.touchReport();
  }finally{api.stopTouchMonitor()}
  return {oldBlocked,hit:'directionPad',table};
 };
 const checks=async(course,classId,kind,full)=>{
  assert(api.openCourse(course,classId),'コース開始に失敗 '+course);
  await wait(170,signal);
  const before=snapshot();
  key('ArrowUp',true);
  assert(snapshot().direction[2],'ゲーム入力の上が反映されない');
  await until(()=>snapshot().wire?.type===kind,signal,classId+' '+kind,1600);
  key('ArrowUp',false);
  const attached=snapshot();
  if(kind==='MOVING_PLATFORM'){
   const position=attached.wire.moving.world;
   await until(()=>{const point=snapshot().wire?.moving?.world;return point&&Math.hypot(point[0]-position[0],point[1]-position[1])>2},
    signal,'動く接点の追従',1000);
  }
  if(full){
   key('ArrowDown',true);
   await until(()=>snapshot().wire?.length>attached.wire.length+3,signal,'繰り出し',1000);
   key('ArrowDown',false);
   key('ArrowUp',true);await wait(125,signal);key('ArrowUp',false);
   key('q',true);key('q',false);
   await until(()=>snapshot().player.slot!==before.player.slot,signal,'武器切替',700);
  }
  key(' ',true);
  await until(()=>snapshot().wire?.state!=='ATTACHED',signal,'解除',1000);
  key(' ',false);
  return {classId,course,type:kind,frames:snapshot().frame.sequence-before.frame.sequence,anchor:attached.wire.moving?.world??null};
 };
 const attack=async(which,predicate)=>{
  try{
   await until(()=>{
    const info=snapshot();if(predicate(info))return true;
    const point=api.aim(which);if(!point)return false;
    const kind=shotHeld?'pointermove':'pointerdown';
    canvas.dispatchEvent(new win.PointerEvent(kind,{pointerType:'mouse',button:0,buttons:1,clientX:point.x,clientY:point.y,bubbles:true}));
    shotHeld=true;return false;
   },signal,which+' shooting',6500);
  }finally{stopFire()}
 };
 try{
  mark('HTML',0,'親ページが解析された');
  await perform('JAVASCRIPT','親診断モジュール','Promiseと診断出力',async()=>{mark('MINIMAL_JS',performance.now(),'診断モジュール実行')});
  const dom=await perform('DOM','同一オリジンの子ゲーム','ゲームDOMとCanvas取得',async()=>{
   const start=performance.now();frame.src='./index.html?debug=1&selftest=1';slot.replaceChildren(frame);
   doc=await until(()=>{const d=frame.contentDocument;return d?.querySelector('#game')&&d},signal,'child DOM',10000);
   win=frame.contentWindow;canvas=doc.querySelector('#game');
   win.addEventListener('error',e=>recordError(e.error??e.message,'GAME'),{signal});
   win.addEventListener('unhandledrejection',e=>recordError(e.reason,'GAME_PROMISE'),{signal});
   mark('DOM',start,doc.readyState);assert(canvas.getContext('2d'),'Canvas 2D unavailable');mark('CONTEXT',start,'2d');
  });
  const boot=dom&&await perform('BOOT','実ゲームモジュールとPNG','同一版のゲーム初期化',async()=>{
   const start=performance.now();api=await until(()=>win.__PDF_SELFTEST__,signal,'game script',10000);
   mark('GAME_MODULE',start,api.version);assert(api.version===VERSION,'ゲーム版が不一致');
   const ready=await until(()=>{const s=snapshot();if(s.boot.error)throw Error(s.boot.error);return s.ready&&s},signal,'assets',10000);
   mark('GAME_INITIALIZATION',ready.boot.started,ready.boot.loadedAssets);
   report.environment.canvas=ready.resolution;
   report.storageIsolation=ready.storage;
  });
  if(!boot)return;
  const first=await perform('RAF','前景での実requestAnimationFrame','連続した描画フレーム',async()=>{
   const start=performance.now(),prior=snapshot().frame?.sequence??0;
   const r=await until(()=>{const s=snapshot();if(s.fault)throw Error(s.fault);return s.frame?.visible&&s.frame.sequence>=prior+8&&s},signal,'foreground RAF',5000);
   mark('CONTINUOUS_RAF',start,r.frame.sequence);
   return {metrics:{frameDelta:r.frame.sequence-prior}};
  });
  if(!first)return;
  await perform('CANVAS','COURSE15 実表示','描画画素とゲーム時刻が変化',async()=>{
   const start=performance.now();assert(api.openCourse('15'),'開始できません');
   const sample=()=>Array.from(canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data).filter((_,i)=>i%163===0).join(',');
   // Only two samples. Never read back the canvas in the performance run.
   await wait(160,signal);const t=snapshot().time,a=sample();
   key('ArrowRight',true);await wait(230,signal);key('ArrowRight',false);
   assert(snapshot().time>t&&a!==sample(),'更新による画素差を取得できません');
   mark('FIRST_UPDATE',start,snapshot().time);mark('GAME_DRAW',start,'Canvas pixel difference');
   return {evidence:'ゲームCanvasの二時点サンプル'};
  });
  mark('OPERATIONS',performance.now(),mode);
  if(mode==='MANUAL'){
   await perform('MANUAL','M05 AREA01 / TOUCH INPUT MONITOR','観測した信頼済み入力を記録',async()=>{
    assert(api.openTouchMission(byId('touchMonitorClass').value),'M05入力診断開始失敗');
    api.startTouchMonitor();
    const manual=event=>{
     if(report.inputResults.length>=150)return;
     const r=snapshot();
     report.inputResults.push({type:event.type,at:performance.now(),trusted:event.isTrusted,key:event.key,pointerId:event.pointerId,
      direction:r.direction,owners:r.owners,buttons:r.buttons,input:r.input});
    };
    for(const type of ['keydown','keyup','pointerdown','pointerup','pointercancel','lostpointercapture','resize','orientationchange','visibilitychange'])
     win.addEventListener(type,manual,{signal,capture:true});
    progress.textContent='TOUCH INPUT MONITOR · 45秒間の操作を記録します。停止で結果を確定できます。';
    try{for(let i=0;i<180;i++){
     await wait(250,signal);
     const r=snapshot(),monitor=api.touchReport();
     byId('inputSummary').textContent=JSON.stringify({events:monitor.counts,lastPad:monitor.lastPad,consumed:monitor.consumed,
      action:monitor.action,owners:r.owners,buttons:r.buttons},null,2);
    }}catch(error){if(!signal.aborted)throw error}
    const trusted=report.inputResults.filter(e=>e.trusted&&['pointerdown','keydown'].includes(e.type)).length;
    report.touchInput=api.touchReport();
    api.stopTouchMonitor();
    return {status:trusted?'CONDITIONAL':'NOT RUN',metrics:{trusted},evidence:'信頼済みイベントの観測。操作感は別途確認'};
   });
  }else if(mode==='PERFORMANCE'){
   await perform('FPS','前景のウォームアップ後、各3秒','RAFの実時間と処理時間',async()=>{
    for(const [name,course,required] of [['通常移動','01',null],['固定ワイヤー','01','STATIC'],['移動足場','16','MOVING_PLATFORM'],['ボス','27','BOSS_PART'],['200体',null,null]]){
     if(course){
      assert(api.openCourse(course),'性能コース開始失敗');await wait(100,signal);
      key(required?'ArrowUp':'ArrowRight',true);
      if(required){await until(()=>snapshot().wire?.type===required,signal,'性能計測の接続 '+required,1500);key('ArrowUp',false)}
     }
     else api.benchmark();
     await wait(750,signal);
     const start=performance.now(),samples=[];let prior=null,excluded=0;
     const before=snapshot();
     while(performance.now()-start<3000&&samples.length<700){
      await wait(8,signal);
      const f=snapshot().frame;
      if(!f||f.sequence===prior?.sequence)continue;
      if(prior){const dt=f.ts-prior.ts;if(f.visible&&prior.visible&&!document.hidden&&dt>0&&dt<1000)samples.push({...f,dt});else excluded++}
      prior=f;
     }
     const after=snapshot();
     report.performanceResults.push({scenario:name,...frameMetrics(samples,excluded),wallMs:performance.now()-start,
      before:{enemies:before.actors,shots:before.shots,effects:before.effects,anchors:before.anchors,wire:before.wire?.type},
      after:{enemies:after.actors,shots:after.shots,effects:after.effects,anchors:after.anchors,wire:after.wire?.type},
      resolution:after.resolution,orientation:matchMedia('(orientation: portrait)').matches?'portrait':'landscape',interruptions:[...pausedReasons]});
     for(const k of [...keys])key(k,false);
    }
    return {status:report.performanceResults.every(p=>p.status==='MEASURED'&&p.samples>=30)?'PASS':'CONDITIONAL',
     metrics:{scenarios:report.performanceResults.length}};
   });
  }else{
   const full=mode==='FULL';
   for(const [id,course,kind] of [['FIXED','01','STATIC'],['MOVING','16','MOVING_PLATFORM'],['BOSS','23','BOSS_PART']]){
    await perform(id,'合成KeyboardEventとRAF','実射出・接続・解除',async()=>{
     const cases=[];
     for(const c of full?['RANGER','SCOUT','GUARDIAN']:['RANGER']){
      try{cases.push(await checks(course,c,kind,full))}
      finally{for(const k of [...keys])key(k,false);api.resetInput()}
     }
     return {metrics:cases,evidence:'ゲーム固有のDOM入力リスナー'};
    });
   }
   await perform('INPUT','上・下・JUMP','DOM入力の結果が状態に反映',async()=>{
    assert(report.testResults.some(r=>['FIXED','MOVING','BOSS'].includes(r.testId)&&r.status==='PASS'),'ゲーム入力の証拠不足');
    return {evidence:'自動DOM入力と実ブラウザのヒットテスト。利用者の操作は未計測',metrics:await testPad()};
   });
   if(full){
    await perform('CAMPAIGN_MOVING','M04 AREA03 / 本編モード・隔離セーブ','2基に実射出・追従、伸縮、射撃、解除、再接続と区画遷移',async()=>{
     const cases=[];
     for(const id of ['transport-1','transport-2']){
      assert(api.openCampaignTransport(id),'本編M04を開始できない');
      await until(()=>snapshot().time>=2.02,signal,'M04の入力待機',1500);
      if(id==='transport-2')key('ArrowRight',true);
      key('ArrowUp',true);
      await until(()=>snapshot().wire?.moving?.id===id&&snapshot().wire.state==='ATTACHED',signal,id+' への接続',1500);
      key('ArrowUp',false);key('ArrowRight',false);
      const start=snapshot(),point=start.wire.moving.world;
      assert(start.mission==='M04'&&start.area===3&&!start.lab,'本編AREA03以外');
      const rect=canvas.getBoundingClientRect();
      canvas.dispatchEvent(new win.PointerEvent('pointerdown',{pointerType:'mouse',button:0,clientX:rect.right-30,clientY:rect.top+rect.height/2,bubbles:true}));
      shotHeld=true;key('ArrowDown',true);
      await until(()=>snapshot().wire?.length>start.wire.length+3&&snapshot().wire?.stats.wireShots>0,signal,'繰り出しと射撃',1000);
      key('ArrowDown',false);stopFire();
      const paid=snapshot().wire.length;
      key('ArrowUp',true);
      await until(()=>snapshot().wire?.length<paid-2,signal,'巻き取り',1000);
      key('ArrowUp',false);
      await until(()=>{
       const wire=snapshot().wire;
       return wire?.moving?.id===id&&wire.state==='ATTACHED'&&Math.abs(wire.moving.world[0]-point[0])>2;
      },signal,id+' の接続点追従',1000);
      const after=snapshot();
      key(' ',true);
      await until(()=>snapshot().wire?.state!=='ATTACHED',signal,'解除',1000);
      key(' ',false);
      cases.push({id,start:point,end:after.wire.moving.world,shots:after.wire.stats.wireShots});
     }
     assert(api.openCampaignTransport('transport-1'),'M04再出撃失敗');
     await until(()=>snapshot().time>=2.02,signal,'再出撃の入力待機',1500);
     key('ArrowUp',true);
     await until(()=>snapshot().wire?.moving?.id==='transport-1'&&snapshot().wire.state==='ATTACHED',signal,'再出撃後の接続',1500);
     key('ArrowUp',false);
     await wait(350,signal);
     assert(api.openCampaignTransport('exit'),'境界の開始失敗');
     key('ArrowRight',true);
     await until(()=>snapshot().area===4&&!snapshot().wire?.moving,signal,'AREA04で移動足場登録解除',2000);
     key('ArrowRight',false);
     return {metrics:cases,evidence:'通常M04の進行とCanvas、試験初期位置のみ指定'};
    });
    await perform('CAMPAIGN_BOSS','M04・M08 AREA05 / 本編モード・隔離セーブ','接続・射撃・解除',async()=>{
     const cases=[];
     for(const id of ['M04','M08']){
      assert(api.openCampaignBoss(id),'ボス戦開始 '+id);
      await until(()=>snapshot().time>=.04,signal,'中立入力の更新',1500);
      key('ArrowUp',true);
      const attached=await until(()=>{const s=snapshot();return s.wire?.type==='BOSS_PART'&&s},signal,'ボス接続 '+id,1700);
      key('ArrowUp',false);
      assert(!attached.lab&&attached.mission===id&&attached.area===5&&attached.storage.adapter==='MEMORY','隔離ボス戦の状態不一致');
      key('ArrowDown',true);
      const paid=await until(()=>{const s=snapshot();return s.wire?.type==='BOSS_PART'&&s.wire.length>attached.wire.length+2&&s},signal,'ボス接続の繰り出し',1200);
      key('ArrowDown',false);key('ArrowUp',true);
      await until(()=>snapshot().wire?.length<paid.wire.length-1,signal,'ボス接続の巻き取り',1200);
      key('ArrowUp',false);
      const rect=canvas.getBoundingClientRect();
      shotHeld=true;
      canvas.dispatchEvent(new win.PointerEvent('pointerdown',{pointerType:'mouse',button:0,clientX:rect.right-30,clientY:rect.top+rect.height/2,bubbles:true}));
      await until(()=>snapshot().wire?.stats.wireShots>0,signal,'接続中の射撃',1200);
      stopFire();key(' ',true);
      await until(()=>snapshot().wire?.moving?.lastRelease?.reason==='USER_RELEASE',signal,'ボスから解除',1200);
      key(' ',false);
      cases.push({mission:id,target:attached.wire.moving?.id,classId:attached.player.classId,frame:attached.frame});
     }
     return {metrics:cases,evidence:'本編のボス・地形・ダメージ処理を使用。開始位置のみ指定'};
    });
    await perform('BREAK','COURSE28 / A-01','部位破壊と解除',async()=>{
     api.openCourse('28');key('ArrowUp',true);
     await until(()=>snapshot().wire?.type==='BOSS_PART',signal,'armor attachment',1600);key('ArrowUp',false);
     await attack('armor',s=>s.wire?.moving?.lastRelease?.reason==='BOSS_PART_DESTROYED');
    });
    await perform('PHASE','COURSE35 / 3秒後','世代置換で解除',async()=>{
     api.openCourse('35');key('ArrowUp',true);
     await until(()=>snapshot().wire?.type==='BOSS_PART',signal,'phase attachment',1600);key('ArrowUp',false);
     await until(()=>snapshot().phase>=2&&snapshot().wire?.moving?.lastRelease?.reason==='BOSS_PART_REPLACED',signal,'phase replacement',4500);
    });
    await perform('DEFEAT','COURSE30 / 実弾','撃破後にアンカー参照なし',async()=>{
     api.openCourse('30');await attack('boss',s=>s.defeated&&!s.wire?.type);
    });
   }
   await perform('RETRY','COURSE15 / LAB操作','初期状態で同じコースに戻る',async()=>{
    assert(api.openCourse('15'),'リトライ試験を開始できません');await wait(250,signal);
    doc.querySelector('#labToggle').click();click('lab-reset');
    assert(snapshot().state==='play'&&snapshot().course==='15'&&snapshot().wire.attached===0,'リトライ後の状態が不正');
   });
   await perform('EXIT','LAB終了ボタン','タイトル・LAB状態破棄',async()=>{
    doc.querySelector('#labToggle').click();click('lab-exit');assert(snapshot().state==='title'&&!snapshot().wire,'LABを終了できません');
   });
  }
  await perform('STORAGE','起動前に選んだインメモリアダプター','通常保存・タブ保存に書き込まず実行',async()=>{
   report.storageIsolation=snapshot().storage;
   assert(report.storageIsolation.adapter==='MEMORY','保存領域がゲームと分離されていません');
   return {metrics:report.storageIsolation};
  });
  await perform('ERRORS','ゲーム・ブラウザ例外監視','未処理例外なし',async()=>{
   assert(!snapshot().fault&&!report.exceptions.length,'エラー一覧を参照');
  });
 }catch(error){if(!signal.aborted)recordError(error,'RUN')}
 finally{
  if(win){for(const k of [...keys])key(k,false);stopFire()}
  api?.resetInput();api?.exit();
  mark('OUTPUT',performance.now(),signal.aborted?'stopped':'finished');
  finishDiagnosticReport(report);publish();
  progress.textContent=(signal.aborted?'停止しました。':'診断終了。')+' '+report.overallStatus;
  controller.abort();running=null;controls.forEach(b=>b.disabled=false);byId('stop').disabled=true;
  byId('finalOpen').disabled=false;
 }
}
for(const button of controls)button.addEventListener('click',()=>run(button.dataset.mode));
byId('stop').addEventListener('click',()=>running?.abort());
byId('copy').addEventListener('click',async()=>{
 try{await navigator.clipboard.writeText(box.value);progress.textContent='診断JSONをコピーしました'}
 catch{box.focus();box.select();progress.textContent='テキスト欄を選択しました。ブラウザのコピー操作を使えます。'}
});
byId('download').addEventListener('click',()=>{
 const url=URL.createObjectURL(new Blob([box.value],{type:'application/json'})),link=document.createElement('a');
 const prefix=(report?.diagnosticMode==='WIRE_FINAL_CHECK'?'PIXEL_DEFENSE_FRONT_FINAL_CHECK_':'PIXEL_DEFENSE_FRONT_BROWSER_QA_')+VERSION;
 link.href=url;link.download=`${prefix}_${new Date().toISOString().replace(/[:.]/g,'-')}.json`;
 link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
installWireFinalCheck({
 available:()=>!running&&!finalCheckActive,
 setActive:active=>{finalCheckActive=active;controls.forEach(button=>button.disabled=active);byId('finalOpen').disabled=active},
 showReport:(result,message)=>{report=result;publish();progress.textContent=message}
});
if(new URLSearchParams(location.search).get('autorun')==='quick')run('QUICK');
