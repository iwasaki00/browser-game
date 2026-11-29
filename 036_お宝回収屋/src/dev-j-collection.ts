import {createState,addPlot,plot} from './engine';
import {treasures,tools} from './data';
import {J_COLLECTION_IDS} from './j-collection';
export function jCollectionFixture(field:'R'|'G',mode:string){
 const state=createState(4200),other=field==='R'?'G100':'R100';
 for(const t of treasures.filter(t=>!J_COLLECTION_IDS.includes(t.id as any)&&t.id!==other).slice(0,295))state.discoveredTreasures[t.id]={count:1,first:'DEBUG',best:0,locations:[...t.locations],tools:['hand']};
 state.ownedTools=tools.filter(t=>t.implementationStatus==='available').map(t=>t.id);
 state.jCollection={version:1,wait:{[field+'012']:mode==='start'?58:239,[field+'100']:mode==='start'?58:239}};
 addPlot(state,4201,false,field+'-D');
 if(mode==='retry'){const missed=plot(state).items.find(f=>J_COLLECTION_IDS.includes(f.id as any))!.id;for(let i=0;i<241;i++){addPlot(state,4300+i,false,field+'-D');if(plot(state).items.some(f=>f.id===missed))break;}}
 return {state,tool:field==='R'?'R203':'G101'};
}
