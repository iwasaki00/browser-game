import {treasures,treasure} from './data';
import type {State,Plot} from './engine';
import {grainProfile} from './gold';
export const J_COLLECTION_START=60,J_COLLECTION_LIMIT=240;
export const J_COLLECTION_IDS=['R012','R100','G012','G100'] as const;
export interface JCollection {version:1;wait:Partial<Record<typeof J_COLLECTION_IDS[number],number>>;}
export function validateJCollection(s:State){
 const v=s.jCollection;if(v===undefined)return;
 if(!v||v.version!==1||!v.wait||typeof v.wait!=='object'||Array.isArray(v.wait)||Object.keys(v).some(k=>!['version','wait'].includes(k))||Object.entries(v.wait).some(([id,n])=>!J_COLLECTION_IDS.includes(id as any)||!Number.isSafeInteger(n)||n!<0||n!>J_COLLECTION_LIMIT))throw Error('収集進捗の保存が不正です');
}
// Called once for a newly generated normal plot, before its individual UID remap.
// A reload never calls this function. Counts are bounded and are not reward records.
export function applyJCollection(s:State,p:Plot,enabled=true){
 if(!enabled||!['R-D','G-D'].includes(p.areaId??'')||treasures.filter(t=>(s.discoveredTreasures[t.id]?.count??0)>0).length<295)return;
 const eligible=J_COLLECTION_IDS.filter(id=>id[0]===p.areaId![0]&&treasure(id).locations.includes(p.areaId!)&&!(s.discoveredTreasures[id]?.count>0));
 if(!eligible.length)return;
 const v=s.jCollection??={version:1,wait:{}};
 const pending=new Set(s.retainedFinds.filter(f=>['stored','batch','transit'].includes(f.state)).map(f=>f.id));
 for(const id of eligible)if(!pending.has(id))v.wait[id]=Math.min(J_COLLECTION_LIMIT,(v.wait[id]??0)+1);
 // Natural appearances count as an opportunity; missed collection starts a new
 // finite waiting cycle. Stored/unwashed individuals suppress extra offers.
 const natural=p.items.filter(f=>eligible.includes(f.id as any));
 if(natural.length&&!eligible.some(id=>!pending.has(id)&&!natural.some(f=>f.id===id)&&(v.wait[id]??0)>=J_COLLECTION_LIMIT)){
  for(const f of natural)v.wait[f.id as typeof eligible[number]]=0;return;
 }
 for(const f of natural)v.wait[f.id as typeof eligible[number]]=0;
 const candidates=eligible.filter(id=>!pending.has(id)&&!natural.some(f=>f.id===id)).sort((a,b)=>(v.wait[b]??0)-(v.wait[a]??0)||a.localeCompare(b));
 const id=candidates[0];if(!id)return;const n=v.wait[id]??0;
 const chance=n>=J_COLLECTION_LIMIT?1:n>=180?.02:n>=120?.01:n>=J_COLLECTION_START?.005:0;
 let h=(p.seed^0x42a1d39)>>>0;h=Math.imul(h^(h>>>16),0x45d9f3b)>>>0;h=Math.imul(h^(h>>>16),0x45d9f3b)>>>0;const roll=((h^(h>>>16))>>>0)/4294967296;
 if(roll>=chance)return;
 const source=p.items.at(-1);if(!source)return;
 // Keep every baseline individual and non-J draw unchanged. The opportunity is
 // an additional normal individual with a UID remapped by addPlot's ledger.
 const f={...source,uid:source.uid+':collection'};p.items.push(f);const t=treasure(id);
 Object.assign(f,{id:t.id,material:t.material,magnetic:t.magnetic,weight:t.weight*(p.areaId==='R-D'?(p.environment?.heavy??1):1),difficulty:t.difficulty});
 if(p.areaId==='G-D'){Object.assign(f,{...grainProfile[id],grain:t.grain??grainProfile[id]?.grain??2,density:t.density??grainProfile[id]?.density??2.7});p.goldSites?.find(site=>site.items.includes(source.uid))?.items.push(f.uid);}
 v.wait[id]=0;
}
