import {chromium} from "playwright"
import {pathToFileURL} from "node:url"
import {resolve} from "node:path"
import {execFileSync} from "node:child_process"
import {writeFile} from "node:fs/promises"
import assert from "node:assert/strict"
const browser=await chromium.launch()
try{
 const size={width:720,height:980}
 const page=await browser.newPage({viewport:size,recordVideo:{dir:".tmp-movie",size}})
 await page.goto(pathToFileURL(resolve("index.html")).href)
 for(const id of ["village","living","page19"])await page.click("#"+id)
 // Present the game's gallery canvas at its native resolution for the recording.
 await page.addStyleTag({content:'body *{visibility:hidden} #atlas{visibility:visible;position:fixed;z-index:1000;inset:0;width:720px;height:980px} #game,.atlas,#vBody{overflow:visible;container-type:normal;position:static;transform:none}'})
 await page.evaluate(()=>{document.body.append(document.querySelector("#atlas"))})
 await page.waitForTimeout(300)
 await page.screenshot({path:"living-media/gallery.png"})
 const result=await page.evaluate(async()=>{
 const c=document.querySelector("#atlas").getContext("2d")
 const variants=Array.from({length:19*8},()=>new Set())
 for(let frame=0;frame<48;frame++){
 const data=new Uint32Array(c.getImageData(0,0,720,980).data.buffer)
 for(let j=0;j<19;j++)for(let i=0;i<8;i++){
 let previous=0
 for(let y=30+j*50;y<79+j*50;y+=2)for(let x=98+i*78;x<168+i*78;x+=2)previous=(Math.imul(previous,31)+data[y*720+x])|0
 variants[j*8+i].add(previous)
 }
 await new Promise(r=>setTimeout(r,91))
 }
 return variants.map(set=>set.size)
 })
 console.log("distinct sampled poses per cell",Math.min(...result),Math.max(...result),"static",result.flatMap((n,i)=>n<2?[i]:[]))
 await writeFile("living-media/motion.json",JSON.stringify(result))
 const video=page.video();await page.close()
 execFileSync("ffmpeg",["-y","-loglevel","error","-sseof","-4.25","-i",await video.path(),"-an","-c:v","libx264","-crf","16","-pix_fmt","yuv420p","-movflags","+faststart","living-media/gallery.mp4"])
 assert(result.every(n=>n>=2))
}finally{await browser.close()}