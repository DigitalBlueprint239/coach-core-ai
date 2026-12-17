// Run locally on locked application sources. No remote origin or external media.
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const base = resolve(process.env.CC_STUDIO_ASSETS || 'artifacts/studio');
const repo = process.cwd();
const { chromium } = createRequire(resolve(process.env.CC_PLAYWRIGHT_ROOT ?? '.', 'package.json'))('playwright-core');
const { build } = createRequire(resolve(repo,'package.json'))('esbuild');
const preview = !process.argv.includes('--record');
const dir = resolve(base, preview ? 'motion-shots' : 'motion-frames');
await mkdir(dir,{recursive:true});
const {outputFiles}=await build({
 stdin:{contents:`
  import {createRoot} from 'react-dom/client'
  import {flushSync} from 'react-dom'
  import FieldScene from './src/features/playbook2/v4/scene/FieldScene'
  import {newZoneRehearsal,resolveRehearsal} from './src/football-core/zoneRehearsal'
  import {teachingMotion} from './src/football-core/teachingMotion'
  import {createPlayDocV4,setRoutePoints} from './src/football-core'
  import {SPREAD_FORMATIONS} from './src/football-core/content/formations.spread'
  const zone = newZoneRehearsal('synthetic-team','strong');
  const base = createPlayDocV4('synthetic-team',SPREAD_FORMATIONS.find(f=>f.id==='doubles'),'In cut');
  const stem = setRoutePoints(base,base.players.find(p=>p.role==='X').id,[{x:0,y:7.5},{x:6,y:7.5}]);
  const run = resolveRehearsal(zone), route=resolveRehearsal(stem);
  const root = createRoot(document.querySelector('main'));
  const draw = (t,camera,role,paths) => {
    const play=role==='X'?stem:zone, model=role==='X'?route:run;
    const motion=teachingMotion(play,model,t,true);
    const sample=model.sample(t);
    const selected=play.players.find(p=>p.role===role).id;
    if (role!=='X' && !motion.enabled) throw new Error('Illustrative front not loaded');
    flushSync(()=>root.render(<FieldScene box play={play} model={model} motion={motion} clean={role!=='X'||camera!=='feet'}
      {...sample} paths={model.paths} time={t} selected={selected} camera={camera} hidePaths={!paths}
      onReady={()=>window.ready=true} onFailure={()=>window.failed=true} onSelect={()=>{}}/>));
    return {phase:motion.football?.phase??'route',ball:motion.football};
  };
  window.render=draw;
  draw(-.3,'coach','RB',false);
 `, loader:'tsx',resolveDir:repo},
 loader:{'.glb':'dataurl'}, bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',
 define:{'process.env.NODE_ENV':'"production"'}
});
const browser=await chromium.launch({headless:true,executablePath:process.env.CC_CHROME_PATH,args:['--disable-background-networking']});
try{
 const page=await browser.newPage({viewport:{width:1600,height:750},deviceScaleFactor:1,reducedMotion:'reduce'});
 const errors=[];
 page.on('console',e=>{if(e.type()==='error')errors.push(e.text())});
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*', route=>{errors.push('Tried request');return route.abort()});
 await page.setContent('<style>body{margin:0}main{width:1600px;height:750px}</style><main></main>');
 const fonts=await Promise.all([['Public','public-sans',400],['Public','public-sans',600],['Public','public-sans',700],['Stencil','saira-stencil-one',400]].map(async ([family,file,weight])=>{
   const bytes=await readFile(resolve(repo,'node_modules/@fontsource/'+file+'/files/'+file+'-latin-'+weight+'-normal.woff2'));
   return [family,weight,'url(data:font/woff2;base64,'+bytes.toString('base64')+')'];
 }));
 await page.evaluate(async fonts=>{
   for(const [family,weight,url] of fonts){
     const font=await new FontFace(family,url,{weight:String(weight)}).load();
     document.fonts.add(font);
   }
   const get=HTMLCanvasElement.prototype.getContext;
   HTMLCanvasElement.prototype.getContext=function(type,opts){
     return get.call(this,type,type==='webgl2'?{...opts,preserveDrawingBuffer:true}:opts);
   };
   const W=1280,H=720;
   const composite=document.createElement('canvas');
   composite.width=W;composite.height=H;
   const c=composite.getContext('2d');
   const text=(str,x,y,font,color='#fff',align='left',spacing=0)=>{
     c.save();c.imageSmoothingQuality='high';
     c.fillStyle=color;c.font=font;c.letterSpacing=spacing+'px';c.textAlign=align;c.fillText(str,x,y);
     c.restore();
   };
   const amber='#ffb369', white='#f8fcff', muted='#a6bfce';
   window.capture=async (params)=>{
     const {time,camera,role,paths,caption,label,index,frame,cuts}=params;
     const meta=window.render(time,camera,role,paths);
     await new Promise(requestAnimationFrame);
     const [field,tags]=document.querySelectorAll('main canvas');
     if(window.failed||field.dataset.figures!=='blender'||field.dataset.joints!=='17'||!field.getContext('webgl2').getContextAttributes().preserveDrawingBuffer)throw Error('Missing GL scene');
     c.imageSmoothingQuality='high';
     c.fillStyle='#0b1927';c.fillRect(0,0,W,H);
     c.drawImage(field,0,48,W,600);c.drawImage(tags,0,48,W,600);
     text('COACH CORE',30,32,'400 22px Stencil',amber,'left',.65);
     c.fillStyle='#395467';c.fillRect(196,14,1,21);
     const route=meta.phase==='route';
     text(route?'Doubles':'Inside Zone',216,31,'700 19px Public',white);
     text(route?'IN CUT':'STRONG',route?315:341,30,'700 13px Public',muted,'left',1.8);
     text('RESEARCH DRAFT',W-249,30,'700 13px Public',amber,'right',1.55);
     c.fillStyle='#395467';c.fillRect(W-232,16,1,17);
     text(route?'CMU · 09_01 run':'Illustrative defensive fit',W-30,30,'600 15px Public',white,'right');
     const hand=meta.phase;
     const state = hand==='snap'?'In flight':hand==='set'?'C  ·  55':hand==='carry'?'RB  ·  28':'QB  ·  12';
     const w=W-24;
     for(let i=0;i<cuts.length-1;i++){
       const begin=cuts[i],end=cuts[i+1];
       const x=14+w*begin/cuts.at(-1),len=w*(end-begin)/cuts.at(-1)-4;
       c.fillStyle='#314455';c.fillRect(x,651,len,4);
       c.fillStyle=amber;c.fillRect(x,651,len*Math.max(0,Math.min(1,(frame+1-begin)/(end-begin))),4);
     }
     c.fillStyle=amber;c.beginPath();c.roundRect(30,673,34,30,5);c.fill();
     text('0'+(index+1),47,694,'700 17px Public','#101c29','center');
     text(label.toUpperCase(),80,694,'700 15px Public',amber,'left',1.6);
     c.fillStyle='#395467';c.fillRect(242,677,1,22);
     text(caption,263,695,'600 21px Public',white);
     text(route?'WR':'BALL',W-365,693,'700 13px Public',muted,'left',1.8);
     text(route?'X  ·  18':state,W-309,694,'700 18px Public',white);
     c.fillStyle='#395467';c.fillRect(W-212,677,1,22);
     text('0.25×',W-197,694,'600 18px Public',muted);
     text((time<0?'−':'+')+Math.abs(time).toFixed(2)+' s',W-30,695,'600 22px Public',white,'right');
     return {image:composite.toDataURL('image/jpeg',.97).split(',')[1],meta};
   };
 },fonts);
 await page.addScriptTag({content:outputFiles[0].text});
 await page.waitForFunction(()=>window.ready||window.failed,undefined,{timeout:15000});
 assert.equal(await page.evaluate(()=>!!window.failed),false);
 const cuts=[0,60,124,222,298,370,464,560];
 const shots=[
   {camera:'feet',role:'C',paths:false,label:'First step',caption:'Watch the center snap and step to his right.',begin:-.3125},
   {camera:'line',role:'RG',paths:false,label:'Combo block',caption:'Find 55 and 64 working to the same tackle.',begin:0},
   {camera:'exchange',role:'RB',paths:false,label:'The handoff',caption:'Follow the ball from 12 to 28.',begin:.01},
   {camera:'qb',role:'QB',paths:false,label:'QB view',caption:'Who has the ball as the back crosses?',begin:.20},
   {camera:'follow',role:'RB',paths:false,label:'The landmark',caption:'Watch 28 press the outside hip of 64.',begin:.9604166666666666},
   {camera:'receiver',role:'X',paths:false,label:'Release',caption:'Track 18 from the stance into a full stride.',begin:0},
   {camera:'feet',role:'X',paths:false,label:'Footwork',caption:'Watch the outside foot as 18 breaks inside.',begin:.84}
 ];
 const samples=process.argv.includes('--compact')?[222,227,237,249,259,272,279,287,297]:[5,44,75,92,110,130,150,172,185,196,200,211,222,227,237,249,259,272,279,287,297,301,336,363,371,393,421,460,466,486,505,517,546,559];
 const frames=preview?samples:Array.from({length:cuts.at(-1)},(_,i)=>i);
 const records=[];
 for(const frame of frames){
   const index=cuts.findLastIndex(f=>frame>=f);
   const shot=shots[index];
   const time=Math.min(shot.role==='X'?2.25:1.7,shot.begin+(frame-cuts[index])/96);
   const {image,meta}=await page.evaluate(p=>window.capture(p),{...shot,index,frame,time,cuts});
   const name=String(frame).padStart(4,'0')+'.jpg';
   const data=Buffer.from(image,'base64');
   assert(data.length>20000);
   await writeFile(resolve(dir,name),data);
   records.push({frame,time,phase:meta.phase,ball:meta.ball,camera:shot.camera});
   if(preview||frame%48===0) console.log(name,shot.camera,time.toFixed(3),meta.phase,data.length);
   assert.deepEqual(errors,[]);
 }
 await writeFile(resolve(dir,'timeline.json'),JSON.stringify(records,null,2));
 console.log('Captured',frames.length,dir);
}finally{await browser.close()}
