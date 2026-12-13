import {createServer} from 'node:http';
import {createReadStream,existsSync,mkdirSync,mkdtempSync,realpathSync,writeFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {resolve,join,relative,sep,extname,basename} from 'node:path';
import {tmpdir,networkInterfaces} from 'node:os';
import {fileURLToPath} from 'node:url';

const root=realpathSync(fileURLToPath(new URL('../',import.meta.url)));
const probe=process.argv.includes('--probe'),open=probe||process.argv.includes('--open');
const chrome=(process.env.ProgramW6432??process.env.ProgramFiles??'')+'/Google/Chrome/Application/chrome.exe';
const edge=(process.env['ProgramFiles(x86)']??'')+'/Microsoft/Edge/Application/msedge.exe';
const exe=process.argv.includes('--edge')?edge:chrome;
const types={'.html':'text/html;charset=utf-8','.js':'application/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const server=createServer((req,res)=>{
 try{
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  if(!['GET','HEAD'].includes(req.method)||!/^\/(?:selftest\.html|index\.html|styles\.css|js\/[\w.-]+\.js|assets\/.+)$/.test(pathname))
   return res.writeHead(404).end();
  const file=realpathSync(resolve(root,'.'+pathname));
  if(!file.startsWith(root+sep)||!types[extname(file)])return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':types[extname(file)],'Cache-Control':'no-store'});
  if(req.method==='HEAD')res.end();else createReadStream(file).on('error',()=>res.destroy()).pipe(res);
 }catch{res.writeHead(404).end()}
});
const lan=process.argv.find(arg=>arg.startsWith('--lan='))?.slice(6);
const host=lan??'127.0.0.1';
if(lan!==undefined&&(!/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(lan)||
 !Object.values(networkInterfaces()).flat().some(entry=>entry?.address===lan&&!entry.internal)))
 throw Error('--lan= にこのPCのプライベートIPv4アドレスを指定してください');
server.listen(0,host);await once(server,'listening');
const url='http://'+host+':'+server.address().port+'/selftest.html';
console.log(url+' — 終了は Ctrl+C');
let child,profile;
try{
 if(open){
  if(!existsSync(exe))throw Error('ブラウザ実行ファイルが見つかりません。--openなしで起動できます');
  profile=mkdtempSync(join(tmpdir(),'pdf-f3a-selftest-'));
  const args=['--user-data-dir='+profile,'--no-first-run','--no-default-browser-check'];
  if(probe)args.push('--headless=new','--disable-gpu','--dump-dom','--virtual-time-budget=20000');
  child=spawn(exe,[...args,url+(probe?'?autorun=quick':'')],{windowsHide:probe,stdio:probe?['ignore','pipe','pipe']:'ignore'});
 }
 if(!probe){
  await new Promise(resolve=>{process.once('SIGINT',resolve);process.once('SIGTERM',resolve);if(child){child.once('error',error=>{console.error(error.message);process.exitCode=1;resolve()});child.once('exit',resolve)}});
 }else{
  let dom='',errors='';
  child.stdout.setEncoding('utf8').on('data',chunk=>{if(dom.length<2_000_000)dom+=chunk});
  child.stderr.setEncoding('utf8').on('data',chunk=>{if(errors.length<2000)errors+=chunk});
  const finish=await Promise.race([once(child,'close').then(([code])=>({code})),new Promise(resolve=>{const timer=setTimeout(()=>resolve({timeout:true}),30000);timer.unref()})]);
  const path=join(root,'reports','final-acceptance-rc2');mkdirSync(path,{recursive:true});
  const output=dom.match(/<textarea\b[^>]*id="report"[^>]*>([\s\S]*?)<\/textarea>/)?.[1]?.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&').trim();
  let report=null;try{if(output)report=JSON.parse(output)}catch{}
  if(report)writeFileSync(join(path,'browser-selftest-'+(process.argv.includes('--edge')?'edge':'chrome')+'.json'),JSON.stringify(report,null,2)+'\n');
  const result={method:'native --dump-dom, virtual time; no CDP and no real FPS',browser:basename(exe),
   documentReturned:!!dom,reportReturned:!!report,...finish,errorPreview:errors.replace(/(?:[A-Za-z]:[\\/][^\r\n]*?)[\r\n]/g,'[local path]\n').split('\n').slice(0,5).join('\n')};
  writeFileSync(join(path,'browser-probe-'+(process.argv.includes('--edge')?'edge':'chrome')+'.json'),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result));if(!report)process.exitCode=1;
 }
}catch(error){console.error(error.message);process.exitCode=1}
finally{
 if(child&&child.exitCode===null){child.kill();await Promise.race([once(child,'exit').catch(()=>{}),new Promise(resolve=>setTimeout(resolve,2000))])}
 server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
 if(profile){const rel=relative(tmpdir(),profile);if(rel.startsWith('pdf-f3a-selftest-')&&!rel.includes(sep))await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(error=>console.error(error.code))}
}
