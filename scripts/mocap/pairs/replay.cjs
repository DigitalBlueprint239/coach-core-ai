// Record the offline Pair Studio at explicit times so capture speed never affects playback.
// From the repo root, run node scripts/mocap/pairs/replay.cjs [--record] --encode.
// Set CC_BLENDER_PATH and CC_CHROME_PATH for local executables. Omit --record for a 12-frame check.
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { mkdir, readFile, writeFile } = require('node:fs/promises');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const { chromium } = require(require.resolve('playwright-core', { paths: [process.env.CC_PLAYWRIGHT_ROOT || process.cwd()] }));

const repo = resolve(__dirname, '../../..');
const source = resolve(process.env.CC_LIVE_OUTPUT || resolve(repo, '../pairs'), 'Coach-Core-Pairs.html');
const out = resolve(process.env.CC_REEL_OUTPUT || resolve(repo, '../pairs/reel'));
const full = process.argv.includes('--record');
const folder = resolve(out, full ? 'frames' : 'preview');
const movie = resolve(out, full ? 'motion.mp4' : 'probe.mp4');
const fps = 24;
const viewport = {width: 1280, height: 720};
const canvas = '.ccp-stage canvas[data-figures="blender"][data-detail="ready"]';
const clock = 'input[type="range"][aria-label="Rep clock"]';
const frameFile = i => resolve(folder, String(i).padStart(4,'0') + '.jpg');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const cuts = [
  {rep:'catch', title:'Contested catch', length:93, offset:39, event:1,
    cue:'Track the ball from the high point to the chest.', credit:'Adapted from a West Point interception'},
  {rep:'tackle', title:'Tackle', length:108, offset:37, event:1,
    cue:'Watch the wrap and the controlled drop to one knee.', credit:'Army–Navy game  /  Atlanta Falcons practice  ·  CC BY 3.0'},
  {rep:'block', title:'Blocking', length:99, offset:21, event:.30,
    cue:'Watch both players reset their feet after contact.', credit:'Army–Navy game  /  Kansas City practice'},
  {rep:'handoff', title:'Handoff', length:84, offset:36, event:.65,
    cue:'Watch the runner close both arms around the ball.', credit:'Army–Navy game'},
];
const frames = cuts.flatMap((shot, index) => {
  const steps = full ? Array.from({length:shot.length}, (_,i)=>i) : [0, shot.offset, shot.length-1];
  return steps.map(step => ({...shot, index, step,
    time:(shot.event + (step-shot.offset)/(fps*3)).toFixed(3)}));
});
const launch = () => chromium.launch({headless:true, executablePath:process.env.CC_CHROME_PATH,
  args:['--disable-background-networking','--enable-unsafe-swiftshader']});

async function capture() {
  await mkdir(folder,{recursive:true});
  const browser = await launch();
  const faults = [];
  try {
    const page = await browser.newPage({offline:true, viewport, reducedMotion:'reduce'});
    page.on('pageerror',err=>faults.push(err.message));
    page.on('console',m=>{ if(m.type()==='error') faults.push(m.text().slice(0,200)); });
    page.on('request',r=>{ if(/^https?:/.test(r.url())) faults.push('Unexpected network request'); });
    // Save the actual GL buffer after RAF, without taking screenshots of the surrounding UI.
    await page.addInitScript(()=>{
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type,options) {
        return get.call(this,type,type==='webgl2' ? {...options,preserveDrawingBuffer:true} : options);
      };
    });
    const sha256 = digest(await readFile(source));
    await page.goto(pathToFileURL(source).href);
    await page.addStyleTag({content:'.ccp-stage {position:fixed!important; inset:0 auto auto 0!important; width:1280px!important; height:622px!important; max-height:none!important; max-width:none!important; padding:0!important; border:none!important}'});
    await page.locator(canvas).waitFor({timeout:40000});
    const fonts = await Promise.all([['Sans','public-sans',500],['Sans','public-sans',700],['Brand','saira-stencil-one',400]].map(async ([family,file,weight])=>{
      const woff = await readFile(resolve(repo,'node_modules/@fontsource/'+file+'/files/'+file+'-latin-'+weight+'-normal.woff2'));
      return [family,weight,'url(data:font/woff2;base64,'+woff.toString('base64')+')'];
    }));
    await page.evaluate(async ({canvas,clock,fonts})=>{
      for (const [family,weight,url] of fonts) document.fonts.add(await new FontFace(family,url,{weight:String(weight)}).load());
      const video = document.createElement('canvas');
      video.width=1280; video.height=720;
      const c = video.getContext('2d',{alpha:false,willReadFrequently:true});
      const grid = document.createElement('canvas');
      grid.width=80; grid.height=54;
      const small = grid.getContext('2d',{willReadFrequently:true});
      const orange='#ffb16f', white='#f6faff', muted='#b5c9d9';
      const box=(x,y,w,h,color)=>{ c.fillStyle=color; c.fillRect(x,y,w,h); };
      const label=(s,x,y,font,color=white,align='left',tracking=0)=>{
        c.fillStyle=color; c.font=font; c.textAlign=align; c.letterSpacing=tracking+'px'; c.fillText(s,x,y);
      };
      const shade=c.createLinearGradient(0,0,0,95);
      shade.addColorStop(0,'rgba(7,18,33,.9)'); shade.addColorStop(1,'rgba(7,18,33,0)');
      window.drawFrame = async shot=>{
        const slider=document.querySelector(clock);
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(slider,shot.time);
        slider.dispatchEvent(new Event('input',{bubbles:true}));
        slider.dispatchEvent(new Event('change',{bubbles:true}));
        const limit=performance.now()+8000;
        let field;
        do {
          await new Promise(done=>requestAnimationFrame(done));
          field=document.querySelector(canvas);
          if(performance.now()>limit) throw Error('Waiting for '+shot.rep+' at '+shot.time+' got '+JSON.stringify({...field?.dataset}));
        } while (!field || field.dataset.time!==shot.time || field.dataset.rep!==shot.rep);
        const d=field.dataset;
        if(d.closePlayers!=='2' || d.fingerControls!=='10' || d.joints!=='17') {
          throw Error('Expected both close-up rigs '+JSON.stringify({...d}));
        }
        if(field.width!==1280 || field.height!==622) throw Error('Unexpected canvas size '+field.width+' × '+field.height);
        c.drawImage(field,0,0);
        // Check the center of the render before adding labels and the clock.
        small.drawImage(field,240,40,800,540,0,0,80,54);
        const pixels=small.getImageData(0,0,80,54).data;
        let low=255, high=0, hash=0;
        for(let i=1;i<pixels.length;i+=4) {
          low=Math.min(low,pixels[i]); high=Math.max(high,pixels[i]);
          hash=(Math.imul(hash,31)+pixels[i])>>>0;
        }
        if(high-low<30) throw Error('Empty field buffer');
        box(0,0,1280,95,shade);
        label('COACH CORE',32,41,'400 24px Brand',orange,'left',.8);
        box(209,22,1,22,'#a2b6c9');
        label('Film-guided pairs',231,40,'700 20px Sans');
        label('1/3 SPEED',1248,40,'700 17px Sans',white,'right',1.3);
        box(0,622,1280,98,'#081622');
        box(0,622,1280,4,'#435466');
        box(0,622,1280*shot.step/(shot.length-1),4,orange);
        box(1280*shot.offset/(shot.length-1)-1.5,617,3,14,white);
        label('0'+(shot.index+1),33,679,'700 21px Sans',orange,'left',1);
        label(shot.title,84,680,'700 27px Sans');
        label(shot.cue,362,664,'500 21px Sans');
        label(shot.credit,362,694,'500 17px Sans',muted);
        label('REP CLOCK',1248,658,'700 13px Sans',muted,'right',1.7);
        label(shot.time+' s',1248,692,'700 25px Sans',white,'right');
        return {hash,jpg:video.toDataURL('image/jpeg',.968).split(',')[1]};
      };
    },{canvas,clock,fonts});
    const timeline = [];
    const start = Date.now();
    for (const [i,f] of frames.entries()) {
      if (f.step===0) await page.locator('button[data-rep="'+f.rep+'"]').evaluate(el=>el.click());
      const {hash,jpg} = await page.evaluate(shot=>window.drawFrame(shot),f);
      assert.deepEqual(faults,[]);
      const bytes = Buffer.from(jpg,'base64');
      assert(bytes.length>25000);
      await writeFile(frameFile(i),bytes);
      timeline.push({frame:i,rep:f.rep,time:f.time,hash});
      if(!full || i%24===0)console.log('Frame',i,f.rep,f.time,hash,Date.now()-start);
    }
    for (const {rep} of cuts) {
      const sampled=timeline.filter(f=>f.rep===rep);
      assert(new Set(sampled.map(f=>f.hash)).size>sampled.length*.9,rep+' has frozen frames');
    }
    assert.equal(digest(await readFile(source)),sha256,'Source changed during capture');
    await writeFile(resolve(folder,'timeline.json'),JSON.stringify({sha256,chrome:browser.version(),timeline},null,2)+'\n');
    console.log('Captured',timeline.length,'frames in',(Date.now()-start)/1000,'s');
  } finally { await browser.close(); }
}

async function verify() {
  const {sha256,timeline}=JSON.parse(await readFile(resolve(folder,'timeline.json'),'utf8'));
  assert.equal(sha256,digest(await readFile(source)),'Viewer changed since recording');
  assert.equal(timeline.length,frames.length);
  const bytes=await readFile(movie);
  assert(bytes.includes(Buffer.from('avc1')) && !bytes.includes(Buffer.from('mp4a')));
  const table=bytes.indexOf(Buffer.from('stsz'));
  assert(table>0 && bytes.readUInt32BE(table+12)===frames.length);
  const browser=await launch();
  const decoded=resolve(out,full?'decoded':'probe-decoded');
  await mkdir(decoded,{recursive:true});
  try {
    const page=await browser.newPage({offline:true,viewport});
    await page.setContent('<video muted playsinline preload="auto"></video>');
    const info=await page.evaluate(src=>new Promise((done,fail)=>{
      const v=document.querySelector('video');
      v.onerror=()=>fail(Error(v.error.message));
      v.onloadeddata=()=>done({width:v.videoWidth,height:v.videoHeight,duration:v.duration});
      v.src='data:video/mp4;base64,'+src;
    }),bytes.toString('base64'));
    assert.equal(info.width,1280); assert.equal(info.height,720);
    assert(Math.abs(info.duration-frames.length/fps)<.01);
    const checks=[];
    for (const [i,f] of frames.entries()) {
      assert(timeline[i].frame===i && timeline[i].rep===f.rep && timeline[i].time===f.time);
      if(full && ![0,f.offset-8,f.offset,f.offset+12,f.length-1].includes(f.step))continue;
      const {mae,jpg}=await page.evaluate(async ({frame,index,fps})=>{
        const video=document.querySelector('video'), image=new Image();
        image.src='data:image/jpeg;base64,'+frame;
        await image.decode();
        await new Promise((done,fail)=>{
          video.onseeked=done;
          video.onerror=()=>fail(Error(video.error.message));
          video.currentTime=(index+.1)/fps;
        });
        const tile=document.createElement('canvas');
        tile.width=640;tile.height=360;
        const ctx=tile.getContext('2d',{willReadFrequently:true});
        const read=source=>{
          ctx.drawImage(source,0,0,640,360);
          return ctx.getImageData(0,0,640,360).data;
        };
        const a=read(image),b=read(video);
        let delta=0;
        for (let p=0;p<a.length;p++)delta+=Math.abs(a[p]-b[p]);
        return {mae:delta/(640*360*3),jpg:tile.toDataURL('image/jpeg',.93).split(',')[1]};
      },{index:i,fps,frame:(await readFile(frameFile(i))).toString('base64')});
      assert(mae<7,'Decoded pixels deviate from the captured frame');
      await writeFile(resolve(decoded,i+'.jpg'),Buffer.from(jpg,'base64'));
      checks.push({frame:i,rep:f.rep,time:f.time,mae});
      console.log(i,f.rep,f.time,'RGB MAE',mae.toFixed(3));
    }
    assert.equal(checks.length,full?20:12);
    await writeFile(resolve(decoded,'verification.json'),JSON.stringify({...info,fps,frames:frames.length,viewerSHA256:sha256,movieSHA256:digest(bytes),checks},null,2)+'\n');
    console.log('Verified',checks.length,'frames',info,bytes.length,'bytes');
  } finally { await browser.close(); }
}

(async ()=>{
  if (!process.argv.includes('--verify')) await capture();
  if (process.argv.includes('--encode')) {
    execFileSync(process.env.CC_BLENDER_PATH || 'blender',[
      '-b','--factory-startup','-t','4','--python-exit-code','1','-P',resolve(__dirname,'replay.py'),'--',folder,movie,
    ],{stdio:'inherit'});
  }
  if (process.argv.includes('--encode') || process.argv.includes('--verify')) await verify();
})().catch(error=>{ console.error(error);process.exitCode=1; });
