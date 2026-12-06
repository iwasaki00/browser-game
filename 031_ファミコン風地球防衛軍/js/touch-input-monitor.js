const events=['pointerdown','pointermove','pointerup','pointercancel','gotpointercapture','lostpointercapture',
 'touchstart','touchmove','touchend','touchcancel','mousedown','mousemove','mouseup'];
const limit=160;
const label=el=>el?.id?'#'+el.id:el?.tagName??null;

export function createTouchInputMonitor(doc,win){
 let controller,marker,pad,sequence=0,lastPad,consumed,action,counts={},ring=[],next=0;
 function add(stage,detail){
  ring[next]={sequence:++sequence,stage,ms:Math.round(performance.now()),...detail};
  next=(next+1)%limit;
  counts[stage]=(counts[stage]??0)+1;
  return sequence;
 }
 function browser(e){
  const p=e.changedTouches?.[0]??e;
  add(e.type,{target:label(e.target),hit:Number.isFinite(p.clientX)?label(doc.elementFromPoint(p.clientX,p.clientY)):null,
   pointerId:e.pointerId,pointerType:e.pointerType,isPrimary:e.isPrimary,client:[p.clientX,p.clientY],
   touchIds:e.changedTouches&&Array.from(e.changedTouches,t=>({id:t.identifier,x:t.clientX,y:t.clientY})),
   touches:e.touches?.length,trusted:e.isTrusted,cancelable:e.cancelable,defaultPrevented:e.defaultPrevented,
   capture:e.pointerId!=null&&(pad.hasPointerCapture?.(e.pointerId)??false)});
 }
 return {
  get enabled(){return !!controller},
  start(element){
   if(controller)return;
   sequence=next=0;counts={};ring=[];lastPad=consumed=action=null;pad=element;
   controller=new AbortController();
   for(const name of events)win.addEventListener(name,browser,{capture:true,passive:true,signal:controller.signal});
   marker=doc.createElement('span');marker.className='touch-input-marker';marker.hidden=true;
   marker.setAttribute('aria-hidden','true');doc.body.append(marker);
  },
  stop(){controller?.abort();controller=null;marker?.remove();marker=null},
  pad(event,rect,{x,y,nx,ny,valid,inside,d}){
   lastPad={id:event.pointerId,client:[event.clientX,event.clientY],relative:[x,y],
    center:[rect.left+rect.width/2,rect.top+rect.height/2],rect:[rect.left,rect.top,rect.width,rect.height],
    normalized:[nx,ny],distance:Math.hypot(nx,ny),angle:Math.atan2(ny,nx)*180/Math.PI,
    valid,inside,deadzone:inside&&d.sector===null,direction:[d.x,d.y],sector:d.sector,applied:true,
    capture:pad.hasPointerCapture?.(event.pointerId)??false,defaultPrevented:event.defaultPrevented};
   lastPad.sequence=add('pad',lastPad);
   if(valid){marker.style.left=event.clientX+'px';marker.style.top=event.clientY+'px';marker.hidden=false}
  },
  release(id,reason){add('release',{id,reason});if(marker)marker.hidden=true},
  consume(input,p,wire,switchHeld){
   consumed={sequence,padSequence:lastPad?.sequence,direction:[input.left,input.right,input.up,input.down],
    x:Number(input.right)-Number(input.left),y:Number(input.down)-Number(input.up),jump:input.jump,
    fire:input.fire,hold:input.hover,switch:switchHeld,before:[p.x,p.y],wire:wire?.state??null};
   counts.update=(counts.update??0)+1;
  },
  finish(p,wire){
   action={position:[p.x,p.y],velocity:[p.vx,p.vy],wire:wire?.state??null,slot:p.weaponSlot,
    delta:[p.x-consumed.before[0],p.y-consumed.before[1]]};
  },
  snapshot(canvas){
   const box=canvas.getBoundingClientRect(),vv=win.visualViewport;
   return {counts:{...counts},events:ring.length<limit?ring.slice():[...ring.slice(next),...ring.slice(0,next)],
    lastPad,consumed,action,geometry:{viewport:[win.innerWidth,win.innerHeight],dpr:win.devicePixelRatio,
     visualViewport:vv&&{width:vv.width,height:vv.height,scale:vv.scale,x:vv.offsetLeft,y:vv.offsetTop},
     canvas:[canvas.width,canvas.height,box.left,box.top,box.width,box.height]}};
  }
 };
}
