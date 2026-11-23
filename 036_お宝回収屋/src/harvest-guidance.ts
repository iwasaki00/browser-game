import {beachProfiles} from './beach-tools';
import {tool} from './data';
import type {State} from './engine';
import type {GravelBatch,GoldWork} from './gold';
import {riverCapabilities,riverCheck,riverSuggestion} from './river';
import type {ScanReading} from './tool-value';

export interface DetectorDecision {
 strength:number;
 trend:'up'|'down'|'steady'|'none';
 trendLabel:string;
 depthLabel:string;
 toolHint:string;
}

export function detectorDecision(reading:ScanReading|undefined,previous:ScanReading|undefined,owned:string[]):DetectorDecision {
 const strength=Math.max(0,Math.min(1,reading?.strength??0));
 const delta=previous?strength-previous.strength:0;
 const trend=!reading||!previous||reading.band==='なし'?'none':delta>.07?'up':delta<-.07?'down':'steady';
 const trendLabel=trend==='up'?'▲ 反応が強くなった':trend==='down'?'▼ 反応が弱くなった':trend==='steady'?'＝ 反応は同程度':'';
 const required=reading?.depthHint==='かなり深そう'?421:reading?.depthHint==='深そう'?181:1;
 const candidates=['hand',...owned].filter(id=>(beachProfiles[id]?.limit??0)>=required&&beachProfiles[id]?.kind==='掘削').sort((a,b)=>(beachProfiles[a]?.limit??0)-(beachProfiles[b]?.limit??0));
 const id=candidates[0];
 const toolHint=!reading||reading.band==='なし'?'位置をずらして走査':id?`${tool(id)?.name??'素手'}で届く深さ`:(reading.depthHint==='浅そう'?'浅掘り道具を確認':'より深く掘れる道具が必要');
 return {strength,trend,trendLabel,depthLabel:reading?.depthHint??'',toolHint};
}

export interface RiverDecision {
 reach:'余裕あり'|'ぎりぎり'|'不足';
 lift:'余裕あり'|'ぎりぎり'|'不足';
 resistance:'軽い'|'重い'|'非常に重い';
 reason:string;
 suggestion:string;
 progress:number;
}

export function riverDecision(s:State,id:string,uid?:string):RiverDecision|undefined {
 const f=s.explorationAreas[0].items.find(f=>f.uid===(uid??s.riverSession?.uid));
 if(!f)return undefined;
 const c=riverCapabilities(s,id),distance=c.rope?Math.hypot(f.x-180,278-f.y):280-f.y,weight=f.weight??1;
 const reachRatio=distance/Math.max(.001,c.reach),liftRatio=weight/Math.max(.001,c.lift);
 const band=(ratio:number):'余裕あり'|'ぎりぎり'|'不足'=>ratio>1?'不足':ratio>.78?'ぎりぎり':'余裕あり';
 const reason=riverCheck(s,id,f);
 return {reach:band(reachRatio),lift:band(liftRatio),resistance:liftRatio>.8?'非常に重い':liftRatio>.35?'重い':'軽い',reason,suggestion:reason?riverSuggestion(s,reason,f.uid):'',progress:s.riverSession?.uid===f.uid?s.riverSession.progress:0};
}

export interface GoldDecision {
 stages:{id:'gather'|'screen'|'separate'|'recover';label:string;progress:number;state:'done'|'active'|'waiting'}[];
 status:string;
 next:string;
}

export function goldDecision(batch:GravelBatch|undefined,work:GoldWork|undefined,available:number,selected:string):GoldDecision {
 if(!batch)return {stages:[
  {id:'gather',label:'採取',progress:0,state:'active'},
  {id:'screen',label:'粒径',progress:0,state:'waiting'},
  {id:'separate',label:'比重',progress:0,state:'waiting'},
  {id:'recover',label:'回収',progress:0,state:'waiting'},
 ],status:'砂利袋なし',next:'採取地点の輪をなぞって砂利を集めよう'};
 const amount=Math.max(.001,batch.amount),screen=Math.min(1,batch.screened/amount),separate=Math.min(1,batch.processed/amount),active=work?.batchId===batch.id;
 const recoverable=available>0,recovered=batch.recovered.length,contents=Math.max(1,batch.contents.length),recovery=Math.min(1,recovered/contents);
 const stages:GoldDecision['stages']=[
  {id:'gather',label:'採取',progress:1,state:'done'},
  {id:'screen',label:'粒径',progress:screen,state:screen>=1?'done':active&&work?.mode==='screen'?'active':screen>0?'active':'waiting'},
  {id:'separate',label:'比重',progress:separate,state:separate>=1?'done':active&&['pan','sluice','magnet'].includes(work?.mode??'')?'active':separate>0?'active':'waiting'},
  {id:'recover',label:'回収',progress:recovery,state:recovery>=1?'done':recoverable?'active':'waiting'},
 ];
 const status=active?`${stages.find(x=>x.state==='active')?.label??'選別'}を処理中`:recoverable?`回収可能な粒 ${available}個`:separate<1?'選別途中':'残渣を確認';
 const precision=['hand','G104','G110','G204'].includes(selected);
 const next=recoverable&&!precision?'粒が見えている。吸引瓶などの精密回収へ':recoverable?'光る粒を選んで回収':screen<1?'ふるいで大石を除くと皿の処理が軽くなる':separate<1?'皿またはスルースで比重選別':'残渣を再確認するか別の砂利袋へ';
 return {stages,status,next};
}
