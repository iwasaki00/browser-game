// Horizontal geometry is expressed in CSS pixels, then scaled for the canvas.
const white = {kind:'white', track:'#182638', light:'166, 244, 255', fill:'#fffbea', edge:'#fff', stripe:'#d1e5fa', fraction:.89};
const black = {kind:'black', track:'#0a1323', light:'43, 142, 255', fill:'#1877ff', edge:'#53b6ff', stripe:'#a0efff', fraction:.74};
const scratch = {kind:'scratch', track:'#261d21', light:'255, 154, 62', fill:'#ff8b29', edge:'#ffbb62', stripe:'#fff0bd', fraction:.84};
export const keys = [white,black,white,black,white,scratch];

export function keyboardLayout(cssWidth, pixelWidth=cssWidth, mode='piano') {
  const unit=cssWidth/6.8;
  // Keep a full-height touch target even where a raised black key ends.
  const narrow=Math.min(unit,Math.max(44,unit*.82));
  const wide=(5*unit-2*narrow)/3;
  const scale=pixelWidth/cssWidth;
  let offset=0;
  return keys.map(key=>{
    const cssSize=key===scratch ? 1.8*unit : mode==='equal' ? unit : key===white ? wide : narrow;
    const left=offset*scale;
    offset+=cssSize;
    const width=cssSize*scale;
    return {key,cssSize,left,width,center:left+width/2,noteWidth:width*key.fraction};
  });
}

export function paintBar(ctx,lane,y,dpr) {
  const {center,noteWidth:w,key}=lane;
  const x=center-w/2, h=9*dpr, top=y-h/2;
  ctx.fillStyle=key.edge;
  ctx.fillRect(x,top,w,h);
  ctx.fillStyle=key.fill;
  ctx.fillRect(x+dpr,top+dpr,w-2*dpr,h-2*dpr);
  ctx.fillStyle=key.stripe;
  ctx.fillRect(x+dpr,y+(key===white?2:-1)*dpr,w-2*dpr,2*dpr);
  if(key===scratch){
    ctx.fillStyle=key.stripe;
    for(const side of [-1,1]){
      const end=center+side*(w/2-4*dpr);
      ctx.fillRect(end-dpr,top-1*dpr,2*dpr,h+2*dpr);
    }
  }
}
