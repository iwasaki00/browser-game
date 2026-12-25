const pw=require('playwright-core'),fs=require('node:fs'),path=require('node:path');
const out=path.join(__dirname,'qa-1.3.0');
fs.mkdirSync(out,{recursive:true});
const sizes=[[320,568],[375,667],[390,844],[430,932]];
const url='http://localhost/';
const save=(file,data)=>fs.writeFileSync(path.join(out,file),typeof data==='string'?data:JSON.stringify(data,null,2)+'\n');
const launch=engine=>pw[engine].launch(engine==='chromium'?{executablePath:process.env.LAB_CHROMIUM||pw.chromium.executablePath()}: {});
async function open(b,[width,height],dpr=1) {
  const page=await b.newPage({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:dpr});
  page.failures=[];
  page.on('pageerror',e=>page.failures.push(e.message));
  page.on('crash',()=>page.failures.push('crash'));
  await page.route('**/*',route=>{
    const u=new URL(route.request().url()),name=u.pathname.slice(1);
    return u.origin+'/'===url&&/^(?:games\/\d{2}-[a-z-]+\/)?[a-z-]+\.(html|js|css|svg)$/.test(name)?
      route.fulfill({path:path.join(__dirname,name)}):route.abort();
  });
  await page.goto(url+'index.html');
  return page;
}
async function point(page) {
  return page.evaluate(()=>{
    const r=current.target.getBoundingClientRect(),p=current.id==='07';
    return [r.x+r.width*(p?90/340:.5),r.y+r.height*(p?92/500:.5)];
  });
}
module.exports={launch,open,point,sizes,url,out,save};
