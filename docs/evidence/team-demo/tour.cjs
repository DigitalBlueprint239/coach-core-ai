// Record the released demo itself. Each frame is an actual Chromium render.
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.CC_PLAYWRIGHT_ROOT||process.cwd()]}));
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {mkdirSync,writeFileSync,readFileSync}=require('node:fs');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const assert=require('node:assert/strict');
const dir=resolve(process.env.CC_LIVE_OUTPUT||'../journey');
const src=resolve(dir,'Coach-Core-Team.html'),folder=resolve(dir,'tour');
const dest=resolve(dir,'Coach-Core-Film-Room.mp4');
const hash=f=>createHash('sha256').update(readFileSync(f)).digest('hex');
mkdirSync(folder,{recursive:true});
const path=n=>resolve(folder,n);
const steps=[],fps=24,frames=[];
const exec=(command,args)=>execFileSync(command,args,{cwd:folder,encoding:'utf8',maxBuffer:8000000});
async function capture(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.CC_CHROME_PATH,args:['--disable-background-networking','--enable-unsafe-swiftshader']});
 const faults=[];
 try{
   const p=await browser.newPage({viewport:{width:1600,height:810},offline:true,reducedMotion:'reduce'});
   p.on('request',r=>{if(/^https?:/.test(r.url()))faults.push('outbound')});
   p.on('pageerror',e=>faults.push(e.message.slice(0,100)));
   await p.goto(pathToFileURL(src).href);
   await p.evaluate(()=>document.fonts.ready);
   const btn=name=>p.getByRole('button',{name,exact:typeof name==='string'});
   const click=name=>btn(name).click();
   const role=name=>p.getByLabel('Demo role').selectOption(name);
   const frame=async(chapter,caption,seconds,highlight,mid)=>{
     if(!mid)steps.push({chapter,caption,start:frames.length});
     await p.mouse.move(1,1);
     if(highlight){
       await highlight.evaluate(el=>{
         const rect=el.getBoundingClientRect();
         if(rect.bottom>innerHeight-12||rect.top<12)el.scrollIntoView({block:'center'});
         el.style.outline='3px solid #ec7b2b';el.style.outlineOffset='3px';
       });
     }
     const jpg=await p.screenshot({type:'jpeg',quality:96,animations:'disabled'});
     if(highlight)await highlight.evaluate(el=>{el.style.outline=el.style.outlineOffset=''});
     const data=await p.evaluate(async([uri,label,title])=>{
       const im=new Image();im.src=uri;await im.decode();
       const c=document.createElement('canvas');c.width=1600;c.height=900;
       const ctx=c.getContext('2d');ctx.drawImage(im,0,0);
       ctx.fillStyle='#0e2845';ctx.fillRect(0,810,1600,90);ctx.fillStyle='#ff954f';ctx.fillRect(37,835,4,40);
       ctx.font='700 20px "Public Sans"';ctx.textBaseline='middle';ctx.fillStyle='#ffb37d';ctx.fillText(label,58,856);
       ctx.font='600 27px "Public Sans"';ctx.fillStyle='white';
       if(ctx.measureText(title).width>1290)throw Error('Caption too long');
       ctx.fillText(title,272,856);
       return c.toDataURL('image/jpeg',.955).split(',')[1];
     },['data:image/jpeg;base64,'+jpg.toString('base64'),chapter,caption]);
     const name='shot-'+frames.length+'.jpg';
     writeFileSync(path(name),Buffer.from(data,'base64'));
     for(let i=0;i<Math.round(seconds*fps);i++)frames.push(name);
     if(!mid)console.log(chapter,caption);
   };
   await frame('Team home','Practice, attendance and team follow-up are together.',3,btn('Open practice plan'));
   await click('Film room');
   await p.locator('.game-film video').evaluate(async el=>{
     const img=new Image();img.src=el.poster;await img.decode();
   });
   await frame('Film room','Watch the handoff. Who leaves with the ball?',3,btn('Play clip'));
   const clip=p.locator('.game-film video');
   await p.getByLabel('Playback speed').selectOption('0.5');
   for (let i=0;i<96;i++){
     await clip.evaluate((el,t)=>new Promise(res=>{
       el.addEventListener('seeked',()=>requestAnimationFrame(()=>requestAnimationFrame(()=>res())),{once:true});el.currentTime=t;
     }),.55+i/48);
     await frame('Army vs. Navy','Watch #11 in white. Follow the runner through the exchange at half speed.',1/fps,undefined,i>0);
   }
   await click('Mesh');
   await frame('Film room','Pause where they meet. The coach can assign this exact clip.',2.5,btn('Mesh'));
   await click('Assign clip');await p.getByLabel('Teaching level').selectOption('Advanced');
   await frame('Head coach','Choose a player and a question that fits their experience.',2.5,btn('Assign to Jordan'));
   await click('Assign to Jordan');await click('View as Jordan');await click('Exit');
   await frame('Player','Jordan checks the exit. Who has control after the players separate?',2.5,btn('Exit'));
   await click(/Who controls the ball after/);await click('I can explain it');
   await frame('Player','Jordan marks the read as understood. The coach can see the reply.',2.25,btn('I can explain it'));
   await click('See the coach’s review queue');
   await p.getByLabel(/Include a separate question/).check();
   await frame('Head coach','Only the separate home question goes to the family.',2.75,p.locator('.coach-home'));
   await click('Send feedback to Jordan');await click('View as Jordan');await click('I’ve read this');
   await frame('Player','Jordan reads the feedback and gets a goal for practice.',2.5,p.locator('.reply blockquote'));
   await click('See the family question');await click('Going');await click('Acknowledge update');await click('We talked about it');
   await frame('Parent','The family confirms attendance and talks through the exchange.',3,btn('Discussed at home'));
   await role('Coach');await click('Playbook');
   await frame('Playbook','Start on the board. Mesh sends two receivers across the field.',2.75,btn('Run in 3D'));
   await click('Mirror drawing');
   for(let i=0;i<48;i++){
     await p.getByLabel('Diagram progress').fill((i/47).toFixed(2));
     await frame('Playbook','Flip the call and trace the crossing routes.',1/fps,undefined,i>0);
   }
   await click('Run in 3D');
   await p.locator('.ccr-stage canvas[data-figures="blender"]').waitFor({timeout:45000});
   await p.waitForTimeout(450);
   await frame('QB view','Rehearse that same call from the quarterback’s perspective.',2.5);
   for(let i=1;i<=60;i++){
     await p.getByLabel('Rehearsal time').fill((i/24).toFixed(3));
     await p.evaluate(()=>new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(()=>res()))));
     await frame('QB view','Follow the crossing routes against a fixed defensive look.',1/fps,undefined,i>1);
   }
   await click('Pause for a read');
   await frame('QB view','Pause at the decision. Ask the quarterback what they see.',2.75,btn('Pause for a read'));
   await p.getByLabel('Your answer',{exact:true}).fill('Check the underneath defender.');
   await click('Check');
   await frame('Head coach','Compare the read with the coaching point, then return to the play.',3.5,btn('Back to play'));
   await click('Back to play');await click('Practice');
   await frame('Practice','Time each period, then print a copy for the field.',2.75,btn('Print practice'));
   await click('Roster');await click(/^28\s*Jordan Ellis/);await click('With a cue');
   await frame('Head coach','Record how Jordan did in practice separately from the film question.',3.25,btn('With a cue'));
   assert.deepEqual(faults,[]);
   writeFileSync(path('timeline.json'),JSON.stringify({steps,frames,viewer:hash(src)}));
 }finally{await browser.close()}
}
function encode(){
 const timeline=JSON.parse(readFileSync(path('timeline.json'),'utf8'));
 assert.equal(timeline.viewer,hash(src));
 const fileNames=timeline.frames;
 // The concat demuxer needs the same input time base on every image.
 const runs=[];
 for(const f of fileNames){
   if(f===runs.at(-1)?.file)runs.at(-1).count++;
   else runs.push({file:f,count:1});
 }
 const concat=runs.map(r=>'file '+r.file+'\noption framerate 24\nduration '+(r.count/fps).toFixed(8)).join('\n');
 writeFileSync(path('movie.txt'),concat+'\nfile '+fileNames.at(-1)+'\noption framerate 24\n');
 exec('ffmpeg',['-hide_banner','-loglevel','error','-y','-safe','0','-f','concat','-i','movie.txt','-vf','fps=24,format=yuv420p','-frames:v',String(fileNames.length),'-an','-c:v','libx264','-preset','veryfast','-crf','17','-movflags','+faststart',dest]);
 const stream=JSON.parse(exec('ffprobe',['-v','error','-select_streams','v:0','-count_frames','-show_entries','stream=width,height,nb_read_frames,duration,codec_name','-of','json',dest])).streams[0];
 assert.equal(Number(stream.nb_read_frames),fileNames.length);assert.equal(stream.width,1600);assert.equal(stream.height,900);
 exec('ffmpeg',['-v','error','-y','-i',dest,'-vf','fps=1/3,scale=400:225,tile=3x5','-frames:v','1','sheet.jpg']);
 const summary={...stream,fps,chapters:timeline.steps,sha256:hash(dest),viewer:hash(src)};
 writeFileSync(path('tour.json'),JSON.stringify(summary,null,2)+'\n');
 console.log('Decoded',stream);
}
(async()=>{if(!process.argv.includes('--encode-only'))await capture();encode()})().catch(e=>{console.error(e.stack?.slice(0,1150));process.exitCode=1});
