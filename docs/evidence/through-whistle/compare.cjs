// Capture the same call and direction on the shared snap clock. Each image
// comes from the packaged live renderer. The only addition is a camera slate.
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.CC_PLAYWRIGHT_ROOT||process.cwd()]}));
const {resolve}=require('node:path'),{pathToFileURL}=require('node:url');
const fs=require('node:fs'),assert=require('node:assert/strict');
const root=resolve(process.env.CC_LIVE_OUTPUT);
const dir=resolve(root,'compare');
fs.mkdirSync(dir,{recursive:true});
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CC_CHROME_PATH,
    args:['--disable-background-networking','--enable-unsafe-swiftshader']});
  const checks=[],faults=[];
  try{
    const page=await browser.newPage({viewport:{width:1250,height:846},offline:true,reducedMotion:'reduce'});
    page.setDefaultTimeout(45000);
    page.on('pageerror',e=>faults.push(e.message.slice(0,160)));
    const click=name=>page.getByRole('button',{name,exact:true}).click();
    await page.goto(pathToFileURL(resolve(root,'Coach-Core-Team.html')).href+'#play/slant-flat');
    const stage=page.locator('.ccr-stage');
    for(const [look,name] of [[3,'Z'],[2,'Y']]){
      if(look===2){
        await click('Back to play');
        await page.locator('summary').filter({hasText:'Defense and play details'}).click();
        await page.getByLabel('Defense in 3D').selectOption('cover-2');
        await click('Run in 3D');
      }
      await page.locator('canvas[data-figures="blender"]').waitFor();
      await page.getByLabel('Camera angle').selectOption('coach');
      const bar=page.getByLabel('Rehearsal time'),duration=Number(await bar.getAttribute('max'));
      await stage.evaluate((stage,look)=>{
        const slate=document.createElement('div');
        Object.assign(slate.style,{position:'absolute',zIndex:5,top:'14px',left:'14px',padding:'9px 14px',
          background:'#071628ec',color:'white',font:'bold 16px Arial',letterSpacing:'1px',borderRadius:'5px',borderLeft:'4px solid #ff903e'});
        slate.textContent='SLANT FLAT    /    COVER '+look;
        stage.appendChild(slate);
      },look);
      const box=await stage.boundingBox();
      const clip={x:Math.ceil(box.x)+2,y:Math.ceil(box.y)+2,width:Math.floor((box.width-6)/2)*2,height:Math.floor((box.height-6)/2)*2};
      const cues=new Set();
      // Both panels use the same eight-second recording window, including
      // the longer fall and a brief hold on the settled position.
      for(let i=0;i<192;i++){
        const t=Math.min(duration,Math.max(0,(i-9)/48));
        await bar.evaluate((el,value)=>{
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,String(value));
          el.dispatchEvent(new Event('input',{bubbles:true}));
        },t);
        await page.waitForFunction(t=>{
          const c=document.querySelector('canvas[data-figures="blender"]');
          return c && c.dataset.view==='coach' && Math.abs(+c.dataset.time-t)<.001 && c.dataset.detail!=='loading';
        },t);
        cues.add(await page.getByTestId('live-call').innerText());
        await page.screenshot({clip,path:resolve(dir,look+'-'+String(i).padStart(3,'0')+'.jpg'),quality:94});
      }
      console.log('Cover',look,[...cues].join(' / '));
      assert.ok(cues.has('Throw to '+name)&&cues.has('Catch · '+name)&&[...cues].at(-1).startsWith('Whistle'));
      checks.push({look,duration,cues:[...cues]});
    }
    assert.deepEqual(faults,[]);
    fs.writeFileSync(resolve(dir,'checks.json'),JSON.stringify({checks,faults},null,2));
  }finally{await browser.close();}
})().catch(e=>{console.error(e.stack?.slice(0,960));process.exitCode=1;});
