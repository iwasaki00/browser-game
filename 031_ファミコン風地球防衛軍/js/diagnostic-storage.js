export function createDiagnosticStorage(){
 const values=new Map(),counts={reads:0,writes:0};
 return {counts,getItem(key){counts.reads++;return values.get(key)??null},setItem(key,value){counts.writes++;values.set(key,String(value))}};
}
