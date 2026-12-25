'use strict';
// Run without arguments to list URLs only. Never serve the repository root.
const os=require('node:os');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const net=require('node:net');
const port=8041;
const privateIP=ip=>net.isIPv4(ip)&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
const candidates=Object.entries(os.networkInterfaces()).flatMap(([name,entries])=>
  entries.filter(a=>!a.internal&&privateIP(a.address)).map(a=>({...a,name})));
const mime={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css',svg:'image/svg+xml'};
const assets=new Map();
for(const file of ['index.html','lab.html','review.html','cinema.html','miracle.html','style.css','game.js',
  'games/11-long-shot/experiment.js']){
  const source=fs.readFileSync(path.join(__dirname,file),'utf8');
  for(const name of [file,...source.match(/\b(?:games\/\d{2}-[a-z-]+\/)?[a-z-]+\.(?:js|css|svg)\b/g)||[]]){
    assets.set('/'+name,fs.readFileSync(path.join(__dirname,name)));
  }
}
function handler({address,netmask}){
  const mask=netmask.split('.').map(Number);
  const local=address.split('.').map(Number);
  return (req,res)=>{
    function reject(code){res.writeHead(code);res.end();}
    const ip=req.socket.remoteAddress;
    if(!privateIP(ip)||!mask.some(Boolean)||!ip.split('.').every((x,i)=>
      (x&mask[i])===(local[i]&mask[i]))||req.headers.host!==address+':'+port)return reject(403);
    if(!['GET','HEAD'].includes(req.method))return reject(405);
    const route=req.url.split('?')[0],name=route==='/'?'/index.html':route;
    if(!assets.has(name))return reject(404);
    res.writeHead(200,{'Content-Type':mime[name.split('.').pop()],'Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'});
    res.end(req.method==='GET'?assets.get(name):undefined);
  };
}
function urls({name,address}){
  const root='http://'+address+':'+port+'/';
  console.log(name,'\n  ゲーム',root,'\n  LAB   ',root+'lab.html');
}
if(require.main===module){
  const ip=process.argv[2],selected=candidates.find(a=>a.address===ip);
  if(!ip){
    console.log('候補のみ（未起動）。信頼できるLANのIPv4を選び node serve-iphone.cjs <IPv4> で開始');
    candidates.forEach(urls);
    if(!candidates.length)console.log('使用可能なプライベートIPv4がありません。');
  }else if(!selected){
    console.error('一覧にあるPCのIPv4を指定してください。');
    process.exitCode=1;
  }else{
    http.createServer(handler(selected)).on('error',e=>{
      console.error('起動失敗',e.code);process.exitCode=1;
    }).listen(port,ip,()=>{urls(selected);console.log('停止は Ctrl+C');});
  }
}
module.exports={handler};
