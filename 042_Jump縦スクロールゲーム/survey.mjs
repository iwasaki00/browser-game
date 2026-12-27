import {Game} from './src/stage.ts'
import {defaults as c} from './src/physics.ts'
import {techs,pairs} from './src/action.ts'
for(let policy=0;policy<8;policy++){
 let falls=0,complete=0,best=0,peak=0,events={},count=0
 for(let seed=42;seed<62;seed++){
  const g=new Game(c,seed);g.policy=policy
  for(let j=0;j<2400&&!g.over;j++){
   const serial=g.a.serial
   g.step(g.cpu(),true)
   if(serial!==g.a.serial)for(const e of g.a.events){
    if(e.id<=serial||(!techs.includes(e.name)&&!pairs.some(pair=>pair[2]===e.name)))continue
    events[e.name]??=[seed,e.time.toFixed(2)]
   }
  }
  falls+=Number(g.over);complete+=g.a.complete;best=Math.max(best,g.maxCombo);peak=Math.max(g.score,peak);count+=g.a.activations
 }
 console.log(policy,falls,complete,best,peak,count,JSON.stringify(events))
}
