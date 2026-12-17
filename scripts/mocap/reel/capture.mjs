// Offline capture of Coach Core's FieldScene. Each output frame uses an
// explicit play time, even on a device too slow to play at 24 fps live.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const repo=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const {chromium}=createRequire(resolve(process.env.CC_PLAYWRIGHT_ROOT || repo,'package.json'))('playwright-core');
const {build}=createRequire(resolve(repo,'package.json'))('esbuild');
const film=process.argv.includes('--film');
const scale=film?1.25:1;
const output=resolve(process.env.CC_REEL_OUTPUT || (film?'../film/reel':'../phase5/reel'));
const record=process.argv.includes('--record');
const dir=resolve(output,record?'frames':'preview');
await mkdir(dir,{recursive:true});

const shots=film ? [
  {camera:'exchange',role:'RB',start:.35,keys:['ArrowLeft','ArrowLeft','ArrowDown'],play:'Inside Zone',
    name:'Handoff',cue:'Follow the ball across the quarterback’s body.',credit:'Motion study · Army–Navy'},
  {camera:'line',role:'RG',start:.17,keys:['ArrowLeft','ArrowLeft','ArrowLeft','ArrowLeft','+','+'],play:'Inside Zone',
    name:'Combo block',cue:'Watch both linemen sink and drive together.',credit:'Motion study · Naples football'},
  {camera:'feet',role:'X',start:.20,keys:['ArrowRight'],play:'Curl-flat',
    name:'Stride',cue:'Track the heel rising under the hip.',credit:'Motion study · Kansas City (USAF) and Atlanta Falcons (CC BY 3.0)'},
  {camera:'player',role:'X',start:1.59,keys:['ArrowRight','ArrowRight','ArrowRight','-'],play:'Curl-flat',
    name:'Curl break',cue:'Watch the hips drop before the turn.',credit:'Motion study · Atlanta Falcons · CC BY 3.0'},
] : [
  {camera:'exchange',role:'RB',start:.29,play:'Inside Zone',name:'Handoff',cue:'Follow the ball from the quarterback to the back.'},
  {camera:'line',role:'RG',start:.12,keys:['ArrowLeft','ArrowLeft','ArrowLeft','+'],play:'Inside Zone',name:'Combo block',cue:'Watch the center and right guard work together.'},
  {camera:'feet',role:'RB',start:0,keys:['ArrowRight','ArrowRight','ArrowRight','ArrowRight'],play:'Inside Zone',name:'Footwork',cue:'Watch the back push off and step into the handoff.'},
  {camera:'player',role:'X',start:1.59,play:'Curl-flat',name:'Route break',cue:'Follow the receiver as he plants and curls back.'},
];
const perShot=72;
const fps=24;
const total=shots.length*perShot;
const frames=record ? Array.from({length:total},(_,i)=>i)
  : shots.flatMap((_,i)=>[0,39,perShot-1].map(j=>i*perShot+j));

const {outputFiles}=await build({
  stdin:{contents:`
    import {createRoot} from 'react-dom/client';
    import {flushSync} from 'react-dom';
    import FieldScene from './src/features/playbook2/v4/scene/FieldScene';
    import {newZoneRehearsal,resolveRehearsal} from './src/football-core/zoneRehearsal';
    import {teachingMotion} from './src/football-core/teachingMotion';
    import {installPass} from './src/football-core/passInstall';
    import {setDefense} from './src/football-core/playEditsV4';
    import {createPlayDocV4} from './src/football-core/playDocumentV4';
    import {SPREAD_FORMATIONS} from './src/football-core/content/formations.spread';

    const doubles=SPREAD_FORMATIONS.find(f=>f.id==='doubles');
    const run=newZoneRehearsal('synthetic-team','strong');
    const pass=installPass(setDefense(createPlayDocV4('synthetic-team',doubles,'Curl-flat'),'cover-3'),'curl-flat');
    const calls=new Map([run,pass].map(play=>[play,resolveRehearsal(play)]));
    const root=createRoot(document.querySelector('main'));
    function draw({time,camera,role,index},sink) {
      const play=role==='X'?pass:run;
      const model=calls.get(play);
      const motion=teachingMotion(play,model,time,true);
      const selected=play.players.find(p=>p.role===role).id;
      const route=model.routes.find(r=>r.playerId===selected);
      if (play===run && !motion.enabled) throw Error('Illustrative fit missing');
      if (play===pass && (!route || route.path.length<3 || time>route.endsAt)) throw Error('Missing receiver break');
      const sample=model.sample(time);
      if (camera==='feet' && play===pass && (sample.ball || sample.carrier)) throw Error('Unexpected possession on receiver drill');
      const metadata={fit:motion.enabled,phase:motion.football?.phase,at:sample.positions[selected]};
      if (camera==='line') {
        const center=play.players.find(p=>p.role==='C').id;
        const engaged=id=>motion.contacts.find(c=>c.offenseId===id && c.weight>.3)?.defenseId;
        const target=engaged(selected);
        metadata.combo=!!target && target===engaged(center);
      }
      flushSync(()=>root.render(<FieldScene box play={play} model={model} motion={motion} clean
        {...sample} paths={model.paths} time={time} selected={selected} camera={camera} cut={index+1} hidePaths
        recordFrame={sink ? (canvas)=>sink(canvas,metadata) : undefined}
        onReady={()=>window.ready=true} onFailure={()=>window.failed=true} onSelect={()=>{}}/>));
    }
    window.render=draw;
    draw({time:.3, camera:'exchange', role:'RB', index:0});
  `,loader:'tsx',resolveDir:repo},
  loader:{'.glb':'dataurl'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',
  define:{'process.env.NODE_ENV':'"production"'},
});
const browser=await chromium.launch({
  headless:true,executablePath:process.env.CC_CHROME_PATH,
  args:['--disable-background-networking','--enable-unsafe-swiftshader'],
});
try {
  const page=await browser.newPage({offline:true,viewport:{width:1280*scale,height:720*scale},reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300));});
  await page.route('**/*',route=>{errors.push('Network request');return route.abort();});
  await page.setContent(`<style>body{margin:0}main{width:${1280*scale}px;height:${632*scale}px}</style><main></main>`);
  const fonts=await Promise.all([['Public','public-sans',500],['Public','public-sans',700],['Stencil','saira-stencil-one',400]].map(async ([family,file,weight])=>{
    const bytes=await readFile(resolve(repo,'node_modules/@fontsource/'+file+'/files/'+file+'-latin-'+weight+'-normal.woff2'));
    return [family,weight,'url(data:font/woff2;base64,'+bytes.toString('base64')+')'];
  }));
  await page.evaluate(async ({fonts,scale})=>{
    for (const [family,weight,url] of fonts) {
      document.fonts.add(await new FontFace(family,url,{weight:String(weight)}).load());
    }
    const W=1280,H=720;
    const video=document.createElement('canvas');
    video.width=W*scale; video.height=H*scale;
    const c=video.getContext('2d',{alpha:false});
    c.scale(scale,scale);
    const amber='#ffae69', white='#f9fcff', muted='#bed0df';
    const text=(str,x,y,font,color=white,align='left',spacing=0)=>{
      c.font=font;c.textAlign=align;c.letterSpacing=spacing+'px';c.fillStyle=color;c.fillText(str,x,y);
    };
    const shade=c.createLinearGradient(0,0,0,108);
    shade.addColorStop(0,'rgba(4,14,26,.89)');
    shade.addColorStop(1,'rgba(4,14,26,0)');
    window.capture=shot=>new Promise((done,fail)=>{
      const id=setTimeout(()=>fail(Error('Frame timeout')),10000);
      // Orbit once at the cut using the same camera controls as a coach.
      let keys=shot.frame%shot.perShot===0 ? shot.keys : undefined;
      window.render(shot,(field,metadata)=>{
        if (keys) {
          for(const key of keys) field.dispatchEvent(new KeyboardEvent('keydown',{key}));
          keys=undefined;
          return;
        }
        clearTimeout(id);
        const d=field.dataset, near=Number(d.closePlayers);
        if (window.failed || d.figures!=='blender' || d.detail!=='ready' || d.fingerControls!=='10' ||
            !(near>0 && near<=5) || field.width!==W*scale || field.height!==632*scale) {
          fail(Error('Expected detailed live player '+JSON.stringify({...d})));return;
        }
        const {index,time,name,play,cue,frame,perShot,chapters}=shot;
        c.drawImage(field,0,0,W,632);
        c.fillStyle=shade;c.fillRect(0,0,W,108);
        text('COACH CORE',34,42,'400 24px Stencil',amber,'left',.75);
        c.fillStyle='#adc1cc';c.fillRect(213,22,1,23);
        text(play,236,42,'700 22px Public');
        text(metadata.fit?'Illustrative defensive fit':'Static Cover 3',W-34,41,'500 18px Public',white,'right');
        c.fillStyle='#091522';c.fillRect(0,632,W,88);
        text('0'+(index+1),34,686,'700 18px Public',amber,'left',1);
        text(name,83,687,'700 27px Public');
        if (shot.credit) {
          text(cue,302,671,'500 21px Public');
          text(shot.credit,302,701,'500 17px Public',muted);
        } else text(cue,302,685,'500 21px Public',muted);
        text('0.25×',W-163,685,'700 18px Public',amber,'right');
        text(time.toFixed(2)+' s',W-34,687,'700 25px Public',white,'right');
        const w=(W+5)/chapters;
        for(let i=0;i<chapters;i++){
          c.fillStyle='#425267';c.fillRect(i*w,632,w-5,4);
          c.fillStyle=amber;c.fillRect(i*w,632,(w-5)*Math.max(0,Math.min(1,(frame+1)/perShot-i)),4);
        }
        done({image:video.toDataURL('image/jpeg',.965).split(',')[1],meta:{...metadata,near}});
      });
    });
  },{fonts,scale});
  await page.addScriptTag({content:outputFiles[0].text});
  await page.waitForFunction(()=>window.failed || (window.ready && document.querySelector('canvas[data-detail="ready"][data-finger-controls="10"]')),undefined,{timeout:25000});
  assert.deepEqual(errors,[]);
  assert.equal(await page.evaluate(()=>!!window.failed),false);
  const timeline=[],start=Date.now();
  for (const frame of frames) {
    const index=Math.floor(frame/perShot);
    const shot=shots[index];
    const time=shot.start+(frame%perShot)/(fps*4);
    const {image,meta}=await page.evaluate(s=>window.capture(s),{...shot,index,time,frame,perShot,chapters:shots.length});
    assert.deepEqual(errors,[]);
    const name=String(frame).padStart(4,'0')+'.jpg';
    const bytes=Buffer.from(image,'base64');
    assert.ok(bytes.length>25000);
    await writeFile(resolve(dir,name),bytes);
    timeline.push({frame,time,camera:shot.camera,role:shot.role,...meta});
    if(!record || frame%24===0) console.log(name,shot.camera,time.toFixed(3),meta.near,bytes.length,Date.now()-start);
  }
  assert(timeline.some(f=>f.combo),'Guard and center must engage the same defender');
  const exchange=timeline.filter(f=>f.camera==='exchange');
  assert(exchange.some(f=>f.phase==='mesh') && exchange.at(-1).phase==='carry','Missing transfer');
  if (film) {
    const stride=timeline.filter(f=>f.camera==='feet');
    assert(stride.every(f=>f.role==='X' && f.at.x===stride[0].at.x) &&
      stride.at(-1).at.y>stride[0].at.y+3,'Receiver must run straight upfield');
  }
  const receiver=timeline.filter(f=>f.camera==='player');
  const peak=Math.max(...receiver.map(f=>f.at.y));
  assert(peak>receiver[0].at.y+1 && peak>receiver.at(-1).at.y+1,'Receiver must turn back');
  await writeFile(resolve(dir,'timeline.json'),JSON.stringify(timeline,null,2)+'\n');
  console.log('Captured',timeline.length,'frames in',(Date.now()-start)/1000,'s');
} finally { await browser.close(); }
