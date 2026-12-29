import { names, sequence, slotAt, paintScene } from './collection.js';
// Only static PNGs from the package. Bound both container bytes and decoded RGBA.
const MiB = 1024 * 1024;
export async function readVisuals(files, root) {
  const manifest = files.get(root + 'visuals.json');
  if (!manifest || manifest.size > 65536) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(await manifest.arrayBuffer()));
    const scenes = data.scenes ?? [], cues = data.judgments ?? {};
    if (data.version !== 1 || !Array.isArray(scenes) || scenes.length > 128 ||
        scenes.some((s,i) => !Number.isFinite(s.time) || s.time < 0 ||
          (i && scenes[i-1].time >= s.time) || !s.image)) return null;
    const paths = new Set([data.cover, ...scenes.map(s=>s.image), cues.bad, cues.miss].filter(Boolean));
    if (!paths.size || paths.size > 16) return null;
    let total = 0, pixels = 0;
    const images = new Map();
    for (const path of paths) {
      if (typeof path !== 'string' || !/^visuals\/[\p{L}\p{N}_ -]{1,100}\.png$/iu.test(path)) return null;
      const file = files.get(root + path);
      if (!file || file.size > 4*MiB || (file.packed ?? file.size) > 4*MiB ||
          (total += file.size) > 16*MiB) return null;
      const bytes = await file.arrayBuffer(), view = new DataView(bytes);
      if (view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a ||
          view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452) return null;
      const w = view.getUint32(16), h = view.getUint32(20);
      if (!w || !h || w > 2048 || h > 2048 || (pixels += w*h) > 8*MiB) return null;
      for (let at=8; at<bytes.byteLength; at+=12+view.getUint32(at)) {
        if (view.getUint32(at+4) === 0x6163544c) return null; // acTL
      }
      const image = new Image();
      const url = URL.createObjectURL(new Blob([bytes], {type:'image/png'}));
      try {
        image.src = url;
        await image.decode();
        images.set(path, image);
      } finally { URL.revokeObjectURL(url); }
    }
    const ms = cues.durationMs;
    return { images, cover:data.cover, scenes, bad:cues.bad, miss:cues.miss,
      seconds:Number.isFinite(ms) ? Math.max(.1,Math.min(ms/1000,1.5)) : .5 };
  } catch { return null; } // Optional art must never make a playable chart fail.
}

export function visualAt(art, time, cue) {
  if (!art) return;
  if (cue && time >= cue.start && time < cue.end && art[cue.kind]) return art[cue.kind];
  return art.scenes.findLast(s => s.time <= time)?.image ?? art.cover;
}

export function stageController(canvas, toggle, speed) {
  const ctx = canvas.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let cue, previous, rotation=0, velocity=0, last=0;
  try {
    toggle.checked = localStorage.getItem('ral.visualCue') !== 'off';
    speed.value = localStorage.getItem('ral.speed') || '1';
    if (!speed.value) speed.value='1';
  } catch { /* private storage unavailable */ }
  toggle.onchange = speed.onchange = () => {
    cue = null;
    try {
      localStorage.setItem('ral.speed',speed.value);
      localStorage.setItem('ral.visualCue',toggle.checked?'on':'off');
    } catch { /* session only */ }
  };
  const panel = canvas.ownerDocument?.getElementById('visual-options');
  const controls = panel?.querySelectorAll('select') ?? [];
  const prefs={display:'on',mode:'auto',beats:'16',motion:'os'};
  let order, failed;
  function shuffle(seed=Math.floor(Math.random()*4294967296)){
    order=sequence(seed);
    failed=false;
    cue=previous=null;
  }
  shuffle();
  function apply(){
    for(const field of controls) prefs[field.name]=field.value;
    if(panel) canvas.parentElement.hidden=prefs.display==='off';
    previous=cue=null;
  }
  for(const field of controls){
    try {
      const saved=localStorage.getItem('ral.stage.'+field.name);
      if([...field.options].some(o=>o.value===saved)) field.value=saved;
    } catch { /* session only */ }
    field.onchange=()=>{
      apply();
      try { localStorage.setItem('ral.stage.'+field.name,field.value); } catch {}
    };
  }
  apply();
  const less=()=>prefs.motion==='on'||(prefs.motion==='os'&&reduced.matches);
  function draw(song, frame) {
    if(prefs.display==='off'||!canvas.clientHeight) return;
    const width = Math.min(1920,Math.max(1,Math.round(canvas.clientWidth*240/canvas.clientHeight)));
    if(width!==canvas.width){canvas.width=width;previous=null}
    const time=frame/song.rate;
    const motion=!less();
    const reaction=motion && cue && time>=cue.start && time<cue.end ? cue : null;
    const path=prefs.mode==='wave'?null:visualAt(song.visuals,time,reaction);
    const bpm=Number.isFinite(song.bpm)&&song.bpm>=20&&song.bpm<=400?song.bpm:120;
    const tick=motion?Math.floor(time*(canvas.clientWidth<350?15:24)):0;
    const beat=motion?tick*bpm/(60*(canvas.clientWidth<350?15:24)):0;
    const slot=slotAt(time,song.bpm,Number(prefs.beats));
    const auto=!path && !failed && prefs.mode!=='wave' && !(prefs.mode==='song' && song.visuals);
    const index=auto?order(slot):-1;
    const scene=path || names[index] || 'pulse';
    const key=path || scene+':'+tick+':'+(reaction?.start??'');
    if(previous===key) return;
    previous=key;
    if(canvas.dataset.scene!==scene) canvas.dataset.scene=scene;
    const kind=reaction?.kind || '';
    if(canvas.dataset.reaction!==kind) canvas.dataset.reaction=kind;
    const w=canvas.width, h=canvas.height;
    ctx.clearRect(0,0,w,h);
    if(path){
      const image=song.visuals.images.get(path);
      const scale=Math.max(w/image.width,h/image.height);
      ctx.drawImage(image,(w-image.width*scale)/2,(h-image.height*scale)/2,image.width*scale,image.height*scale);
      return;
    }
    if(auto){
      const amount=reaction?(reaction.end-time)/(reaction.end-reaction.start):0;
      try { paintScene(ctx,index,beat,kind,amount); return; }
      catch { failed=true; previous=null; canvas.dataset.scene='pulse'; }
    }
    // Twin spectrum reflected around the centre line.
    const phase = beat*2*Math.PI;
    const grad=ctx.createLinearGradient(0,0,w,0);
    grad.addColorStop(0,'#0795c9'); grad.addColorStop(.48,'#73ffff'); grad.addColorStop(.75,'#ffaf5a'); grad.addColorStop(1,'#fc6834');
    ctx.fillStyle=grad;
    for(let i=0;i<120;i++){
      const x=i/120;
      const a=5+Math.sin(Math.PI*x)*(62+18*Math.cos(phase))*
        Math.abs(Math.cos(i*.125+phase*.2)*Math.sin(i*.27-phase*.15));
      ctx.fillRect(i*w/120,h/2-a,w/180,2*a);
    }
  }
  return {
    shuffle,
    reset(){ cue=null; previous=null; velocity=rotation=0; },
    grade(song, frame, grade){
      const kind=grade.toLowerCase();
      if (toggle.checked && prefs.display==='on' && prefs.mode!=='wave' && !less() && ['bad','miss'].includes(kind)) {
        const start=frame/song.rate;
        const duration=song.visuals?.[kind]?song.visuals.seconds:(kind==='bad'?.3:.5);
        cue={kind,start,end:start+duration};
      }
    },
    drag(pointer,event){
      const dx=event.clientX-(pointer.lastX ?? pointer.x), dy=event.clientY-(pointer.lastY ?? pointer.y);
      pointer.lastX=event.clientX; pointer.lastY=event.clientY;
      if (reduced.matches) return;
      const delta=(Math.abs(dx)>Math.abs(dy)?dx:dy)*2;
      rotation+=delta;
      velocity=Math.max(-.8,Math.min(.8,delta/22));
      last=performance.now();
    },
    brake(){ velocity=0; },
    render(song, frame, disc, now, touching){
      try { draw(song,frame); } catch { failed=true; }
      if (!touching && velocity && !reduced.matches) {
        const dt=Math.max(0,Math.min(50,now-last));
        rotation+=velocity*dt;
        velocity*=Math.exp(-dt/80);
        if (Math.abs(velocity)<.01) velocity=0;
      } else if (touching && now-last>80) velocity=0;
      if (!touching) last=now;
      const transform='rotate('+rotation.toFixed(1)+'deg)';
      if (disc.style.transform!==transform) disc.style.transform=transform;
    }
  };
}
