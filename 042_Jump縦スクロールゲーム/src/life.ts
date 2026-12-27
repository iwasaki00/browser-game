import {foxes,openLots,rank,type Town} from "./fox.ts"
export const phases=["早朝","昼","夕方","夜"]
export function period(clock:number,elapsed:number,hour=new Date().getHours()){
 return clock===0?(1+Math.floor(elapsed/50))%4:clock>1?clock-2:hour<5||hour>=20?3:hour<9?0:hour<17?1:2
}
export const sites=[[180,291],[86,376],[274,376],[86,286],[274,286],[180,467],[180,199],[86,463],[274,463],[180,377]]
export const temper=["活発","のんびり","好奇心旺盛","恥ずかしがり屋","芸術家","冒険好き"]
export const jobs=["散歩","帰宅","睡眠","食事","水やり","花の観察","水族館","楽器演奏","会話","遊び","施設訪問"]
export function person(id:number,i:number){
 return {id,x:158+i%4*16,y:326+Math.floor(i%8/4)*17,dx:180,dy:320,dir:1,wait:i*.27,moving:false,action:0,trait:temper.indexOf(foxes[id][2]),hobby:jobs.indexOf(foxes[id][3]),active:[1,0,1,1,2,0,2,3][id],site:[0,3,3,1,8,4,5,6][id],history:[] as number[],cycles:0,travel:0,peer:-1,speech:"",chat:0}
}
export type Citizen=ReturnType<typeof person>
export function residents(v:Town,count=0){
 const ids=v.joined.flatMap((d,i)=>d?[i]:[])
 return Array.from({length:count||ids.length},(_,i)=>person(ids[i%ids.length],i))
}
export function simulate(v:Town,people:Citizen[],phase:number,delta:number,level=rank(v),lots=openLots(v)){
 const radius=[0,53,95,108,114][level]
 for(const [i,p] of people.entries()){
 p.chat=Math.max(0,p.chat-delta)
 if(p.moving){
 const x=p.dx-p.x,y=p.dy-p.y,d=Math.hypot(x,y),step=delta*(p.action===9?53:p.trait===1?19:29)
 p.travel+=delta
 if(Math.abs(x)>1)p.dir=Math.sign(x)
 if(d>step){p.x+=x/d*step;p.y+=y/d*step;continue}
 p.x=p.dx;p.y=p.dy;p.moving=false;p.wait=p.action===2?11:3+(i+p.cycles)%4
 if(p.action===8&&p.peer>=0){
 const q=people[p.peer]
 if(Math.hypot(p.x-q.x,p.y-q.y)<51){
 p.dir=Math.sign(q.x-p.x)||1;q.dir=-p.dir
 p.speech=phase===3?"星がきれい！":"いい風だね";q.speech="うん！";p.chat=q.chat=2
 for(const [a,b] of [[p.id,q.id],[q.id,p.id]])v.friend[a][b]=Math.min(999,v.friend[a][b]+1)
 }}
 continue
 }
 p.wait-=delta
 if(p.wait>0)continue
 const n=++p.cycles+i*7, r=(n*71+phase*29+p.id*17)%101
 const options=[0,1,3,9,10,[9,0,10,1,7,0][p.trait],p.hobby,p.hobby]
 if(people.length>1) options.push(8,8)
 if(phase===3&&p.active!==3)options.push(2,2,2,1,2,2)
 if(phase===p.active)options.push(p.hobby,9)
 if(phase===0)options.push(4,4)
 const valid=options.filter(a=>a!==p.action&&(!(a===4||a===5)||lots[3])&&(a!==6||lots[4])&&(a!==7||lots[5])&&(a!==8||people.length>1))
 p.action=valid[r%valid.length];p.peer=-1
 let site=[-1,0,0,0,3,3,4,5,-1,-1,lots[p.site]?p.site:0][p.action]
 if(p.action===10&&n%2){const ids=lots.flatMap((ok,k)=>ok?[k]:[]);site=ids[n%ids.length]}
 const angle=n*2.4
 p.dx=site<0?180+Math.cos(angle)*radius:sites[site][0]+r%33-16
 p.dy=site<0?339+Math.sin(angle)*radius*.71:sites[site][1]+26+r%12
 if(p.action===8){
 p.peer=(i+1+r%(people.length-1))%people.length
 const q=people[p.peer]
 p.dx=q.dx+(q.dx>180?-25:25);p.dy=q.dy
 if(!q.moving)q.wait=Math.max(q.wait,Math.min(9,Math.hypot(q.x-p.x,q.y-p.y)/22+2))
 }
 p.history.push(p.action);if(p.history.length>12)p.history.shift()
 p.moving=true;p.travel=0
 }
}
export function diagnose(count:number,seconds:number,v:Town){
 const people=residents(v,count),lots=openLots(v),level=rank(v)
 let stalled=0,unreachable=0,repeats=0
 for(let i=0;i<seconds*4;i++){
 simulate(v,people,period(0,i/4),.25,level,lots)
 for(const p of people) {
 if(!Number.isFinite(p.x+p.y)||p.travel>20)unreachable++
 if(p.wait>15)stalled++
 if(p.history.length>1&&p.history.at(-1)===p.history.at(-2))repeats++
 }}
 return {count,seconds,stalled,unreachable,repeats,extra:people.length-count,minCycles:Math.min(...people.map(p=>p.cycles))}
}
