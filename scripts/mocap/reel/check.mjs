// Verify the actual H.264 decode, including frames on both sides of each cut.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const film=process.argv.includes('--film');
const output=resolve(process.env.CC_REEL_OUTPUT || (film?'../film/reel':'../phase5/reel'));
const viewport=film ? {width:1600,height:900} : {width:1280,height:720};
const {chromium}=createRequire(resolve(process.env.CC_PLAYWRIGHT_ROOT || '.', 'package.json'))('playwright-core');
const record=process.argv.includes('--record');
const dir=resolve(output,record?'frames':'preview');
const frames=JSON.parse(await readFile(resolve(dir,'timeline.json'),'utf8'));
const bytes=await readFile(resolve(output,record?'motion.mp4':'probe.mp4'));
assert.equal(frames.length,record?288:12);
assert(bytes.includes(Buffer.from('avc1')),'Expected H.264');
assert(!bytes.includes(Buffer.from('mp4a')),'Expected silent video');
const sizeTable=bytes.indexOf(Buffer.from('stsz'));
assert(sizeTable>0);
assert.equal(bytes.readUInt32BE(sizeTable+12),frames.length);
const browser=await chromium.launch({
  headless:true, executablePath:process.env.CC_CHROME_PATH, args:['--disable-background-networking'],
});
try {
  const page=await browser.newPage({offline:true,viewport});
  await page.route('**/*',route=>route.abort());
  await page.setContent('<video muted playsinline preload="auto"></video>');
  const stats=await page.evaluate(src=>new Promise((done,fail)=>{
    const video=document.querySelector('video');
    video.onerror=()=>fail(Error(video.error.message));
    video.onloadeddata=()=>done({width:video.videoWidth,height:video.videoHeight,duration:video.duration});
    video.src='data:video/mp4;base64,'+src;
  }),bytes.toString('base64'));
  assert.equal(stats.width,viewport.width);
  assert.equal(stats.height,viewport.height);
  assert(Math.abs(stats.duration-frames.length/24)<.01);
  console.log('Decoded',stats,bytes.length,'bytes',frames.length,'frames');
  const decoded=resolve(output,record?'decoded':'probe-decoded');
  await mkdir(decoded,{recursive:true});
  for (const [i,frame] of frames.entries()) {
    if (record && ![0,18,39,56,71].includes(i%72)) continue;
    const path=resolve(dir,String(frame.frame).padStart(4,'0')+'.jpg');
    const {mae,jpg}=await page.evaluate(async ({i,source})=>{
      const video=document.querySelector('video');
      const image=new Image();
      image.src='data:image/jpeg;base64,'+source;
      await image.decode();
      await new Promise((done,fail)=>{
        video.onseeked=done;
        video.onerror=()=>fail(Error(video.error.message));
        video.currentTime=(i+.1)/24;
      });
      const canvas=document.createElement('canvas');
      canvas.width=640;canvas.height=360;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      const read=src=>{
        ctx.drawImage(src,0,0,640,360);
        return ctx.getImageData(0,0,640,360).data;
      };
      const before=read(image),after=read(video);
      let delta=0;
      for(let p=0;p<before.length;p++) delta+=Math.abs(before[p]-after[p]);
      return {mae:delta/(640*360*3),jpg:canvas.toDataURL('image/jpeg',.9).split(',')[1]};
    },{i,source:(await readFile(path)).toString('base64')});
    await writeFile(resolve(decoded,frame.frame+'.jpg'),Buffer.from(jpg,'base64'));
    console.log(frame.frame,frame.camera,frame.time.toFixed(3),'RGB MAE',mae.toFixed(3));
    assert(mae<7,'Encoded frame must match source');
  }
} finally { await browser.close(); }
