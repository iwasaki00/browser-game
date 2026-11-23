import {LAYERS,layerAt} from './digging';
import {plotDepthScale,BEACH_ADDED,detectorTool} from './beach-tools';
import {exposure,MAX_DEPTH,type Plot} from './engine';
import {CONFIG,treasure} from './data';
export type CameraMode='standard'|'portrait';
export const VIEW={width:360,height:325};
let camera:CameraMode='standard';
const cameraProjection=()=>camera==='portrait'?{top:58,depthScale:1.4,height:480}:{top:48,depthScale:.88,height:325};
export function setCameraMode(mode:CameraMode){camera=mode;VIEW.height=cameraProjection().height;return VIEW;}
export function cameraMode(){return camera;}
export function project(x:number,y:number){const view=cameraProjection();return {x:180+(x-180)*(.8+.2*y/280),y:view.top+view.depthScale*y};}
export function unproject(x:number,y:number){const view=cameraProjection(),v=(y-view.top)/view.depthScale;return {x:180+(x-180)/(.8+.2*v/280),y:v};}
export const onSurface=(p:{x:number;y:number})=>p.x>=0&&p.x<360&&p.y>=0&&p.y<280;
const paths:Record<string,string>={
 G101:'<path d="M8 3l10 14M4 4l5-3 5 5-6 5M15 16l14 13c-9 7-19 0-14-13z" fill="#92a390"/>',
 G102:'<ellipse cx="18" cy="18" rx="15" ry="9" fill="#6e9f8d"/><ellipse cx="18" cy="17" rx="10" ry="5"/><path d="M3 18v3c4 14 26 14 30 0v-3M13 18l2 2M22 16h1"/>',
 G103:'<rect x="3" y="6" width="30" height="24" rx="6" fill="#ddd4aa"/><path d="M5 13h26M5 21h26M12 7v22M20 7v22M28 7v22"/>',
 G105:'<circle cx="14" cy="13" r="10" fill="#c7e9df"/><path d="M21 21l11 11M9 11l6-4"/>',
 G110:'<path d="M15 4h10l-2 10h-6z" fill="#6e9f8d"/><path d="M17 14h6v13l-5 7-1-7z" fill="#cbe8dd"/>',
 G201:'<ellipse cx="18" cy="16" rx="17" ry="10" fill="#568d7b"/><ellipse cx="18" cy="15" rx="12" ry="6"/><path d="M1 16v5c4 17 30 17 34 0v-5M10 14l16 5M10 19l15-8"/>',
 G203:'<path d="M5 3h26l-3 30H8z" fill="#7b9b8a"/><path d="M6 9h24M7 15h22M8 21h20M9 27h18M15 4v28M23 4v28"/>',
 R101:'<path d="M8 3l15 23 6-3M8 3l6 28 6-1"/>',
 R106:'<path d="M6 3l15 18c14 15-8 17-5 5"/>',
 R103:'<path d="M8 8v14a10 10 0 0020 0V8h-7v14a3 3 0 01-6 0V8z" fill="#bd7155"/>',
 R104:'<path d="M3 2c26 0 0 10 15 12M10 15v9a8 8 0 0016 0v-9h-6v9a2 2 0 01-4 0v-9z" fill="#bd7155"/>',
 R110:'<circle cx="18" cy="18" r="10"/><circle cx="18" cy="18" r="4"/><path d="M18 18l13 10M6 32h24M11 27v5M24 27v5"/>',
 R201:'<path d="M6 7v15a12 12 0 0024 0V7h-9v15a3 3 0 01-6 0V7z" fill="#6b9590"/><path d="M4 4l-2 4M32 4l2 4"/>',
 R206:'<circle cx="18" cy="15" r="9"/><circle cx="18" cy="15" r="3"/><path d="M9 15v18M27 15v18M18 6V2M14 33h17"/>',
 hand:'<path d="M10 16V9a2 2 0 014 0v6-9a2 2 0 014 0v9-7a2 2 0 014 0v8-4a2 2 0 014 0v10c0 6-4 9-9 9-5 0-7-3-10-8l-3-5a2 2 0 013-2l3 3z" fill="#e7b77b"/>',
 B101:'<path d="M9 5l5 5M9 5L5 9l5 5 4-4 9 9"/><path d="M19 17l9 9c-8 6-14 0-9-9z" fill="#b4c8c2"/>',
 B102:'<path d="M8 3l14 19M13 27l15-10M13 27l3 4M18 24l3 4M23 21l3 4M28 17l3 4"/>',
 B104:'<ellipse cx="16" cy="14" rx="13" ry="8" fill="#e5d6a9"/><path d="M3 14v6c4 11 22 11 26 0v-6M7 10l17 10M9 8l18 9M6 17L20 7M12 21L26 11"/>',
 B105:'<path d="M5 3l9 9M5 3L2 7l8 8 4-3 8 8"/><path d="M18 17l12 12c-11 7-20-2-12-12z" fill="#70968b"/>',
 B201:'<path d="M7 3l5 7 5 12M9 6l7-4 4 6-7 4"/><ellipse cx="21" cy="25" rx="10" ry="5" fill="#5aaba3"/><ellipse cx="21" cy="25" rx="5" ry="2"/>',
};
for(const [i,id] of BEACH_ADDED.entries()){const n=i%5;paths[id]=id==='B106'?'<path d="M5 3l17 17M15 22l7-7 10 11-7 7z" fill="#cab889"/>':id==='B109'?'<path d="M5 3l19 21 7-4M5 3l12 28 9-2"/>':id==='B108'?'<path d="M5 12h26l-4 20H9zM8 12C8-1 28-1 28 12" fill="#b0c7bb"/>':id==='B110'?'<path d="M3 4l6 4 3 17h18l3-14H10M14 32h1M27 32h1"/>':id==='B208'?paths.B104+'<path d="M3 30h28M8 27v6M15 27v6M22 27v6"/>':id==='B209'?'<ellipse cx="18" cy="22" rx="15" ry="8"/><path d="M5 16l25 12M9 29l16-14M18 14V3"/>':(detectorTool(id)?paths.B201:paths.B105)+`<circle cx="${4+n*6}" cy="3" r="2" fill="#957342"/><path d="M${3+n} 33h${8+i}"/>`;}
paths.B302='<path d="M3 7h12v14H3zM7 7V3h5v4M15 12c21-9 1 26 15 13M27 23l6 6-8 4-4-5z" fill="#94b3a2"/>';
paths.B203='<path d="M4 3l16 17M17 17l15 10c-10 11-23 4-15-10z" fill="#9cbcb0"/><path d="M19 24l8 6M23 22l8 5M17 28l10-5"/>';
paths.B107='<path d="M5 3l17 20M3 5l5-4 5 5-6 5M19 20l11 12c-10 0-16-4-11-12z" fill="#bad0c4"/>';
paths.B207='<path d="M3 3l17 18M8 31l24-16M8 31l2 3M13 28l2 3M18 25l2 3M23 22l2 3M28 19l2 3M32 15l2 3"/>';

paths.R102='<path d="M3 3l25 25M10 10l3-3M18 18l3-3M24 24l7-1 2 7-7 2"/>';
paths.R202='<path d="M5 10h26v16H5zM11 10V5h14v5M11 26v5h14v-5" fill="#bc7655"/><path d="M10 18h16"/>';
paths.R203='<path d="M3 2l17 19c16 19-4 17-5 7M20 21c-1 14 14 15 12 2"/>';
paths.R204='<rect x="3" y="9" width="24" height="19" rx="4" fill="#91b9a8"/><circle cx="15" cy="18" r="7"/><path d="M27 13l6-3v16l-6-3M8 9V5h9v4"/>';
paths.R205='<path d="M3 3l15 15 5-4M18 18l8 10 6-5M23 14l8 3 2-6"/><circle cx="18" cy="18" r="3"/>';
paths.R210='<path d="M15 2v6M8 9h15v17H8zM15 26v5c0 5 9 4 8-1" fill="#a2beac"/><path d="M12 15h7M12 21h7"/>';
paths.G104='<path d="M6 3l15 28M6 3l23 21M20 31l3-4M29 24l-5 1"/>';
paths.G106=paths.B207+'<path d="M1 33h8"/>';
paths.G108=paths.B108+'<path d="M13 19h10M13 25h10"/>';
paths.G202=paths.G103+'<path d="M3 2h30M3 34h30M8 1v4M24 32v3"/>';
paths.G204=paths.G110+'<path d="M4 12h6v14l-3 6-3-6zM29 13h5v13l-3 6-2-6z"/>';
paths.G205=paths.R103+'<path d="M2 32h5M11 34h4M24 33h5M31 30h3"/>';
export function toolIcon(id:string){return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36" fill="none" stroke="#244e47" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths[id]??paths.hand}</svg>`;}
export function toolCursor(id:string){return `url("data:image/svg+xml,${encodeURIComponent(toolIcon(id))}") 8 26, crosshair`;}
export function visibleFinds(p:Plot){return p.items.filter(f=>f.state==='buried'&&exposure(p,f)>.1);}
function polygon(ctx:CanvasRenderingContext2D,points:{x:number;y:number}[]){ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();}
export function renderSurface(ctx:CanvasRenderingContext2D,p:Plot,time:number,detector?:{x:number;y:number;signal:number},tutorialHint=false,mode:'full'|'light'|'off'='full'){
 ctx.setTransform(2,0,0,2,0,0);ctx.clearRect(0,0,VIEW.width,VIEW.height);
 const sea=ctx.createLinearGradient(0,0,0,Math.max(100,VIEW.height*.3));sea.addColorStop(0,'#77bbb5');sea.addColorStop(1,'#c8e0cf');ctx.fillStyle=sea;ctx.fillRect(0,0,VIEW.width,VIEW.height);
 ctx.strokeStyle='#e6efe0';ctx.lineWidth=2;for(let n=0;n<3;n++){ctx.beginPath();for(let x=0;x<=360;x+=4){const y=12+n*12+Math.sin(x/37+time*.4+n)*2;x?ctx.lineTo(x,y):ctx.moveTo(x,y);}ctx.stroke();}
 const corners=[project(0,0),project(360,0),project(360,280),project(0,280)];
 ctx.save();ctx.shadowColor='#4c684d55';ctx.shadowBlur=13;ctx.shadowOffsetY=8;polygon(ctx,corners);ctx.fillStyle='#cfb07d';ctx.fill();ctx.restore();
 ctx.save();polygon(ctx,corners);ctx.clip();const sand=ctx.createLinearGradient(0,35,100,VIEW.height);sand.addColorStop(0,'#e7d2a6');sand.addColorStop(.5,'#ebd4a5');sand.addColorStop(1,'#d3b57f');ctx.fillStyle=sand;ctx.fillRect(0,0,VIEW.width,VIEW.height);
 // Perspective ripples and stable grain texture; no depth bands or numeric labels.
 ctx.lineWidth=.6;for(let row=0;row<28;row++){ctx.strokeStyle='rgba(149,112,61,.065)';ctx.beginPath();for(let x=0;x<=360;x+=12){const q=project(x,row*10+Math.sin(x/34+row)*2);x?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y);}ctx.stroke();}
 for(let y=0;y<28;y++)for(let x=0;x<36;x++){const h=((x*71+y*43+p.seed)%97)/97,q=project(x*10+2+h*5,y*10+3);ctx.fillStyle=`rgba(109,79,37,${.07+h*.11})`;ctx.fillRect(q.x,q.y,1,1);}
 drawPits(ctx,p);
 for(const m of p.surveyMarks??[]){if(!m.targets.some(uid=>p.items.some(f=>f.uid===uid&&f.state==='buried')))continue;const q=project(m.x,m.y);ctx.save();ctx.strokeStyle=m.strength>.7?'#9f7139aa':'#2c827b99';ctx.lineWidth=1.1;ctx.setLineDash([3,5]);ctx.beginPath();ctx.ellipse(q.x,q.y,m.precise?9:24,m.precise?6:16,0,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle='#365f54';ctx.font='7px sans-serif';ctx.fillText(m.deep?'深そう':'金属反応',q.x-14,q.y-19);ctx.restore();}

 if(tutorialHint){const q=project(50,150);ctx.strokeStyle='rgba(255,251,215,.55)';ctx.lineWidth=1;ctx.setLineDash([2,5]);ctx.beginPath();ctx.ellipse(q.x,q.y,29,18,0,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle='#7e6845';ctx.font='8px sans-serif';ctx.textAlign='left';ctx.fillText('この辺りを掘ってみよう',Math.max(8,q.x-20),q.y-25);}
 for(const f of visibleFinds(p)){
  const ex=exposure(p,f),q=project(f.x,f.y);ctx.globalAlpha=Math.min(1,ex*1.6);ctx.shadowColor='#fff3a8';const rarity=treasure(f.id).rarity;ctx.shadowBlur=ex>=CONFIG.exposure&&mode!=='off'?(mode==='light'?4:rarity==='J'?20:rarity==='SR'?16:12):0;ctx.fillStyle=ex>=CONFIG.exposure?({C:'#ffed9b',U:'#e4efbf',R:'#bfeadd',SR:'#f4c66a',J:'#ffe682'}[rarity]??'#ffed9b'):'#9c8050';
  polygon(ctx,[{x:q.x,y:q.y-6},{x:q.x+6,y:q.y},{x:q.x,y:q.y+6},{x:q.x-6,y:q.y}]);ctx.fill();ctx.shadowBlur=0;ctx.globalAlpha=1;
  if(ex>=CONFIG.exposure){ctx.strokeStyle=`rgba(255,244,193,${.5+(mode==='full'?Math.sin(time*3):0)*.2})`;ctx.beginPath();ctx.ellipse(q.x,q.y,11+Math.sin(time*3),7,0,0,Math.PI*2);ctx.stroke();}
 }
 if(detector&&onSurface(detector)){
  const q=project(detector.x,detector.y);ctx.strokeStyle=`rgba(136,255,224,${.3+detector.signal*.7})`;ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(q.x,q.y,20+detector.signal*13,12+detector.signal*8,0,0,Math.PI*2);ctx.stroke();ctx.fillStyle='#1b665a';ctx.beginPath();ctx.arc(q.x,q.y,2,0,Math.PI*2);ctx.fill();
 }
 ctx.restore();
}

export function depthAppearance(depth:number){
 const d=Math.max(0,Math.min(600,depth));
 const stops:[number,number[]][]=[[0,[233,207,160]],[40,[224,193,140]],[80,[215,179,119]],[130,[190,150,95]],[180,[164,119,72]],[230,[128,89,55]],[280,[100,66,43]],[350,[82,61,44]],[420,[69,57,45]],[510,[51,46,39]],[600,[38,37,35]]];
 let i=1;while(i<stops.length-1&&d>stops[i][0])i++;
 const [a,ca]=stops[i-1],[b,cb]=stops[i],t=(d-a)/(b-a),color=ca.map((n,k)=>Math.round(n+(cb[k]-n)*t));
 return {color:color as [number,number,number],wall:2+15*Math.pow(d/280,.75),shadow:.2+.6*d/600};
}
function drawPits(ctx:CanvasRenderingContext2D,p:Plot){
 const visited=new Set<number>();
 for(let start=0;start<1008;start++){
  if(p.mask[start]<.0001||visited.has(start))continue;
  const cells:number[]=[],todo=[start];visited.add(start);
  while(todo.length){const i=todo.pop()!;cells.push(i);const x=i%36,y=Math.floor(i/36);for(const [xx,yy]of [[x-1,y],[x+1,y],[x,y-1],[x,y+1]]){const n=yy*36+xx;if(xx<0||xx>=36||yy<0||yy>=28||visited.has(n)||p.mask[n]<.0001)continue;visited.add(n);todo.push(n);}}
  const members=new Set(cells),edges=new Map<string,[number,number]>();
  const edge=(x:number,y:number,xx:number,yy:number)=>edges.set(x+','+y,[xx,yy]);
  for(const i of cells){const x=i%36,y=Math.floor(i/36);if(y===0||!members.has(i-36))edge(x,y,x+1,y);if(x===35||!members.has(i+1))edge(x+1,y,x+1,y+1);if(y===27||!members.has(i+36))edge(x+1,y+1,x,y+1);if(x===0||!members.has(i-1))edge(x,y+1,x,y);}
  const path=new Path2D();
  while(edges.size){const key=edges.keys().next().value!,vertices:{x:number;y:number}[]=[];let current=key;
   for(let count=0;count<=cells.length*4;count++){const next=edges.get(current);if(!next)break;const [x,y]=current.split(',').map(Number);vertices.push(project(x*10,y*10));edges.delete(current);current=next[0]+','+next[1];if(current===key)break;}
   if(vertices.length<3)continue;const first=vertices[0],last=vertices.at(-1)!;path.moveTo((last.x+first.x)/2,(last.y+first.y)/2);
   vertices.forEach((v,i)=>{const n=vertices[(i+1)%vertices.length];path.quadraticCurveTo(v.x,v.y,(v.x+n.x)/2,(v.y+n.y)/2);});path.closePath();
  }
  // Each floor patch uses the same local depth as digging and treasure exposure.
  // Averaging a connected hole would wash out its deep center when a wider tool adds shallows.
  ctx.fillStyle='#4a311f';ctx.fill(path);ctx.save();ctx.clip(path);
  for(const i of cells){const x=i%36*10,y=Math.floor(i/36)*10,depth=p.mask[i]*plotDepthScale(p),look=depthAppearance(depth);
   const patch=new Path2D(),corners=[project(x,y),project(x+10,y),project(x+10,y+10),project(x,y+10)];
   corners.forEach((q,j)=>j?patch.lineTo(q.x,q.y):patch.moveTo(q.x,q.y));patch.closePath();
   ctx.save();ctx.translate(0,look.wall*.28);ctx.fillStyle=`rgb(${look.color.join(',')})`;ctx.fill(patch);ctx.restore();const layer=layerAt(depth);if(layer>=3){const grain=project(x+3+(i%3),y+3);ctx.fillStyle=layer>=8?'#a69a8255':'#d2bb8a44';ctx.fillRect(grain.x,grain.y+look.wall*.28,layer>=8?2:1,1);}
   const above=y>0?p.mask[i-36]*plotDepthScale(p):0;
   if(depth>above+1){const left=project(x,y),right=project(x+10,y);ctx.strokeStyle=`rgba(64,39,23,${look.shadow})`;ctx.lineWidth=Math.min(5,look.wall-depthAppearance(above).wall+1);ctx.beginPath();ctx.moveTo(left.x,left.y+1);ctx.lineTo(right.x,right.y+1);ctx.stroke();}
  }
  ctx.restore();
  ctx.strokeStyle='rgba(248,224,172,.7)';ctx.lineWidth=.8;ctx.stroke(path);
 }
}
