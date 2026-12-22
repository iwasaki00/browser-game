const {open,launch,url}=require('./qa-browser.cjs');
const fs=require('node:fs'),out=__dirname+'/feel-1.6.2/';
(async()=>{
  const browser=await launch('chromium'),rows=[];
  try{
    const p=await open(browser,[390,844]);
    await p.goto(url+'review.html?feel=1');
    for(const route of 'ABC')for(const id of [1,2,3]){
      await p.selectOption('#route',route);
      await p.selectOption('#preset',String(id));
      const {image,stats,fps}=await p.evaluate(async()=>{
        if(document.querySelector('#results').hidden)throw Error(document.querySelector('#error').textContent);
        const pair=Review.tracks;
        const stats=pair.map(s=>{
          const cameras={};
          for(const type of Object.keys(FeelView.modes)){
            const {frames,channels,...v}=FeelView.camera(s,type);
            cameras[type]=v;
          }
          const {id,metrics,beats,gaps,energy,beforeEnergy,peakAcceleration,warnings,initial,delta,degrees,ms}=s;
          return {id,metrics,beats,gaps,energy,beforeEnergy,peakAcceleration,warnings,initial,delta,degrees,ms,cameras};
        });
        const sheet=document.createElement('canvas'),tile=document.createElement('canvas');
        sheet.width=1280;sheet.height=4*324;tile.width=1280;tile.height=576;
        const c=sheet.getContext('2d');
        c.fillStyle='#153e48';c.fillRect(0,0,sheet.width,sheet.height);
        c.fillStyle='white';c.font='20px sans-serif';
        const s=pair[1],contact=s.events[0].t;
        const times=[contact-.12,contact,s.beats[1]??s.impact-.16,s.impact];
        times.forEach((t,j)=>pair.forEach((shot,i)=>{
          const time=Math.min(t,shot.length);
          Review.stage(tile,shot,Review.views[i],time);
          c.fillText(shot.name+'   '+time.toFixed(3)+' s',i*640+16,j*324+25);
          c.drawImage(tile,i*640,j*324+36,640,288);
        }));
        document.querySelector('#play').click();
        await new Promise(resolve=>{
          function check(){if(document.querySelector('#play').textContent==='再生')resolve();else requestAnimationFrame(check);}
          requestAnimationFrame(check);
        });
        return {image:sheet.toDataURL(),stats,fps:parseFloat(document.querySelector('#fps').textContent)};
      });
      fs.writeFileSync(out+route+id+'.png',Buffer.from(image.split(',')[1],'base64'));
      rows.push({route,id,stats,fps});console.log(route,id,fps);
      fs.writeFileSync(out+'motion.json',JSON.stringify(rows,null,2)+'\n');
    }
    if(p.failures.length)throw Error(p.failures.join());
  }finally{await browser.close();}
})();
