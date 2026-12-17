import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const base = resolve(process.env.CC_STUDIO_ASSETS || 'artifacts/studio');
const { chromium } = createRequire(resolve(process.env.CC_PLAYWRIGHT_ROOT ?? '.', 'package.json'))('playwright-core');
const final=process.argv.includes('--record');
const path=resolve(base,final?'motion-record.mp4':'motion-probe.mp4');
const bytes=await readFile(path);
const data=bytes.toString('base64');
const timeline=JSON.parse(await readFile(resolve(base,final?'motion-frames/timeline.json':'motion-shots/timeline.json'),'utf8'));
assert(bytes.includes(Buffer.from('avc1')),'Expected H.264');
assert(!bytes.includes(Buffer.from('mp4a')),'Silent preview');
assert.equal(bytes.readUInt32BE(bytes.indexOf(Buffer.from('stsz'))+12),timeline.length);
const browser=await chromium.launch({headless:true,executablePath:process.env.CC_CHROME_PATH,args:['--disable-background-networking']});
try{
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 await page.route('**/*',route=>route.abort());
 await page.setContent('<video muted playsinline preload="auto"></video>');
 const stats=await page.evaluate(async(src)=>{
   const video=document.querySelector('video');
   return await new Promise((done,fail)=>{
     video.onerror=()=>fail(video.error.message);
     video.onloadeddata=()=>done({width:video.videoWidth,height:video.videoHeight,duration:video.duration});
     video.src='data:video/mp4;base64,'+src;
   });
 },data);
 assert.equal(stats.width,1280);
 assert.equal(stats.height,720);
 assert(Math.abs(stats.duration-timeline.length/24)<.01);
 console.log('Decoded',stats,'bytes',bytes.length,'samples',timeline.length);
 const frames=final ? [0,39,85,120,152,174,196,214,221,222,227,237,249,259,272,279,287,297,298,318,367,369,370,418,463,464,503,524,559] : [0,3,6,8];
 await mkdir(resolve(base,'motion-check'),{recursive:true});
 for(const n of frames){
    const item=timeline[n];
    const check=await page.evaluate(async({n,original})=>{
      const video=document.querySelector('video');
      const image=new Image();
      image.src='data:image/jpeg;base64,'+original;
      await image.decode();
      await new Promise((done,fail)=>{
        video.onseeked=done;
        video.onerror=()=>fail(video.error.message);
        video.currentTime=(n+.1)/24;
      });
      const c=document.createElement('canvas');c.width=640;c.height=360;
      const ctx=c.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(image,0,0,640,360);
      const before=ctx.getImageData(0,0,640,360).data;
      ctx.drawImage(video,0,0,640,360);
      const after=ctx.getImageData(0,0,640,360).data;
      let delta=0;
      for(let i=0;i<before.length;i++)delta+=Math.abs(before[i]-after[i]);
      return {delta:delta/(640*360*3),image:c.toDataURL('image/jpeg',.9).split(',')[1]};
    },{n,original:(await readFile(resolve(base,final?'motion-frames':'motion-shots',String(item.frame).padStart(4,'0')+'.jpg'))).toString('base64')});
    await writeFile(resolve(base,'motion-check',n+'.jpg'),Buffer.from(check.image,'base64'));
    console.log(n,item.camera,item.time.toFixed(3),'RGB MAE',check.delta.toFixed(3));
    assert(check.delta<7,'Encoded frame should match source');
 }
}finally{await browser.close();}
