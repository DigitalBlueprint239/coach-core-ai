// Run the identical recording recipe against separately saved offline pages.
// One screenshot per 1/24 of model time, including every intermediate frame.
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.CC_PLAYWRIGHT_ROOT]}));
const fs=require('node:fs'),{resolve}=require('node:path'),{pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const base=resolve(process.env.CC_LIVE_OUTPUT);
const root=process.argv.includes('--before')?resolve(base,'before'):base;
const dir=resolve(root,'matched');fs.mkdirSync(dir,{recursive:true});
const reps=JSON.parse(fs.readFileSync(resolve(base,'before/analysis.json'),'utf8'));
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CC_CHROME_PATH,args:['--disable-background-networking','--enable-unsafe-swiftshader']});
  const faults=[],shots=[];
  let i=0;
  try{
    const p=await browser.newPage({viewport:{width:1200,height:852},offline:true,reducedMotion:'reduce'});
    p.setDefaultTimeout(45000);
    p.on('pageerror',e=>faults.push(e.message.slice(0,120)));
    const camera=p.getByLabel('Camera angle'),bar=p.getByLabel('Rehearsal time',{exact:true});
    const canvas=p.locator('.ccr-stage canvas[data-figures="blender"]');
    for(const id of ['inside-zone@1','slant-flat','smash']){
      await p.goto('about:blank');
      await p.goto(pathToFileURL(resolve(root,'Coach-Core-Team.html')).href+'#play/'+id);
      await canvas.waitFor();
      const f=reps.find(r=>r.key===id+' cover-3').f;
      const max=Number(await bar.getAttribute('max'));
      const views=id==='smash'?['coach','broadcast']:['coach','end','qb','contact'];
      for(const view of views){
        await camera.selectOption(view);
        const seek=async t=>{
          t=Math.max(0,Math.min(t,max));
          await bar.evaluate((el,v)=>{
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,String(v));
            el.dispatchEvent(new Event('input',{bubbles:true}));
          },t);
          await p.waitForFunction(({t,view})=>{
            const c=document.querySelector('canvas[data-figures="blender"]');
            return c&&c.dataset.view===view&&Math.abs(+c.dataset.time-t)<.001&&c.dataset.detail!=='loading';
          },{t,view});
        };
        await seek(0);
        const box=await p.locator('.ccr-stage').boundingBox();
        const clip={x:Math.ceil(box.x)+2,y:Math.ceil(box.y)+2,width:Math.floor((box.width-6)/2)*2,height:Math.floor((box.height-6)/2)*2};
        const first=i;
        for(const [key,t] of Object.entries({start:0,read:f.readAt,arrival:f.arrival,contact:f.contact,stop:f.whistle})){
          await seek(t);
          await p.screenshot({clip,path:resolve(dir,id+'-'+view+'-'+key+'.png')});
        }
        const start=view==='contact'?Math.max(0,f.contact-.44):0;
        const speed=view==='contact'?.5:1;
        const count=Math.ceil((f.whistle-start)*24/speed);
        for(let n=0;n<=count+5;n++){
          await seek(Math.min(f.whistle,start+n*speed/24));
          await p.screenshot({clip,path:resolve(dir,'f'+String(i++).padStart(4,'0')+'.jpg'),quality:93});
        }
        shots.push({id,view,first,end:i-1,speed,clip,start,until:f.whistle,max});
        console.log('Captured',id,view,first,i-1,clip.width,clip.height);
      }
    }
    assert.deepEqual(faults,[]);
    fs.writeFileSync(resolve(dir,'results.json'),JSON.stringify({browser:browser.version(),faults,shots,frames:i},null,2));
  }finally{await browser.close()}
})().catch(e=>{console.error(e.stack?.slice(0,920));process.exitCode=1;});
