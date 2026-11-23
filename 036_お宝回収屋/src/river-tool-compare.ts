import {tool} from './data';
import type {Find,State} from './engine';
import {isRiver,riverCapabilities} from './river';

export interface RiverToolRow {
 id:string;name:string;current:boolean;method:string;reach:number;lift:number|null;magnetic:string;obstacle:string;
 improvements:string[];tradeoffs:string[];targetStatus:string;recommended:boolean;
}
export interface RiverToolComparison {hasTarget:boolean;currentReady:boolean;targetNote:string;rows:RiverToolRow[];}

const method=(c:ReturnType<typeof riverCapabilities>)=>!c.valid?'補助・観察':c.magnetic?(c.rope?'磁石を投げて吸着':'近距離で磁力吸着'):c.hook?'隙間へ掛けて引く':'つかんで引く';
const target=(s:State)=>s.riverSession?.uid?s.explorationAreas[0].items.find(f=>f.uid===s.riverSession!.uid):undefined;
const distance=(f:Find,c:ReturnType<typeof riverCapabilities>)=>c.rope?Math.hypot(f.x-180,278-f.y):280-f.y;

function targetStatus(s:State,id:string,f:Find|undefined){
 if(!f)return '対象選択後に条件を照合';
 const c=riverCapabilities(s,id),magneticKnown=!!f.riverObserved||!!s.riverSession?.magnetic,obstacleKnown=!!f.riverObserved||!!f.riverCameraObserved,weightKnown=!!f.riverLoadMeasured,weight=f.weight??0;
 if(distance(f,c)>c.reach)return '距離不足';
 if(obstacleKnown&&f.obstacle&&!c.hook)return '障害物に非対応';
 if(magneticKnown&&c.magnetic&&!f.magnetic)return '磁性が合わない';
 if(weightKnown&&c.magnetic&&weight>c.adhesion)return '吸着力不足';
 if(weightKnown&&c.valid&&weight>c.lift)return '引上げ能力不足';
 if(s.riverSession?.tool===id&&s.riverSession.uid===f.uid)return s.riverSession.progress>0?'現在の道具で回収可能':'接続済み・引いて確認';
 return magneticKnown&&obstacleKnown&&weightKnown?'判明条件では回収可能':'未判明条件あり';
}

export function riverToolComparison(s:State,current:string):RiverToolComparison {
 const base=riverCapabilities(s,current),f=target(s),ids=['hand',...s.ownedTools.filter(id=>tool(id)?.category==='R')].filter((id,i,a)=>a.indexOf(id)===i&&riverCapabilities(s,id).valid);
 const rows=ids.map(id=>{
  const c=riverCapabilities(s,id),improvements:string[]=[],tradeoffs:string[]=[];
  if(c.reach>base.reach+1)improvements.push(`到達 +${Math.round(c.reach-base.reach)}`);else if(c.reach<base.reach-1)tradeoffs.push(`到達 ${Math.round(c.reach-base.reach)}`);
  if(c.lift>base.lift+.05)improvements.push(`引上げ +${(c.lift-base.lift).toFixed(1)}kg`);else if(c.lift<base.lift-.05)tradeoffs.push(`引上げ ${(c.lift-base.lift).toFixed(1)}kg`);
  if(c.magnetic&&!base.magnetic)improvements.push('磁性体へ吸着');if(!c.magnetic&&base.magnetic)tradeoffs.push('磁力なし');
  if(c.hook&&!base.hook)improvements.push('障害物へ対応');if(!c.hook&&base.hook)tradeoffs.push('隙間は不得意');
  const status=targetStatus(s,id,f);return {id,name:id==='hand'?'素手':tool(id)?.name??id,current:id===current,method:method(c),reach:c.reach,lift:c.valid?c.lift:null,magnetic:c.magnetic?`対応（吸着 ${c.adhesion}kg）`:'非磁力',obstacle:c.hook?'対応':'非対応',improvements,tradeoffs,targetStatus:status,recommended:false};
 });
 const currentStatus=rows.find(r=>r.current)?.targetStatus??'',currentReady=currentStatus==='現在の道具で回収可能'||currentStatus==='判明条件では回収可能';
 if(!currentReady){const candidates=rows.filter(r=>!r.current&&!/不足|合わない|非対応/.test(r.targetStatus)&&r.improvements.length);if(candidates.length)candidates.sort((a,b)=>b.improvements.length-a.improvements.length)[0].recommended=true;}
 const targetNote=!f?'対象未選択。公称能力を比較します。':f.riverLoadMeasured?'荷重計測済み。判明条件を照合します。':f.riverObserved?'観察済み情報だけで照合します。重量は未公開です。':'対象の重量・正体は未判明。距離と公称能力だけを比較します。';
 return {hasTarget:!!f,currentReady,targetNote,rows};
}

export function validateRiverComparisonInvariant(s:State,current:string){if(!isRiver(s))return false;const before=JSON.stringify(s),result=riverToolComparison(s,current);return before===JSON.stringify(s)&&result.rows.every(r=>Number.isFinite(r.reach)&&r.lift!==null&&Number.isFinite(r.lift));}
