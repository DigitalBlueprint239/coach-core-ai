// Record the local packaged demo at explicit times. No network or saved user data.
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.CC_PLAYWRIGHT_ROOT||process.cwd()]}));
const {resolve}=require('node:path'),{pathToFileURL}=require('node:url');
const fs=require('node:fs'),assert=require('node:assert/strict');
const root=resolve(process.env.CC_LIVE_OUTPUT);
const dir=resolve(root,'landing');
const capture=process.argv.includes('--capture');
const reps=JSON.parse(fs.readFileSync(resolve(root,'analysis.json'),'utf-8'));
fs.mkdirSync(dir,{recursive:true});
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CC_CHROME_PATH,
    args:['--disable-background-networking','--enable-unsafe-swiftshader']});
  const checks=[],faults=[];
  let frame=0;
  try{
    const p=await browser.newPage({viewport:{width:1250,height:846},offline:true,reducedMotion:'reduce'});
    p.setDefaultTimeout(45000);
    p.on('pageerror',e=>faults.push(e.message.slice(0,160)));
    p.on('request',r=>{if(/^https?:/.test(r.url()))faults.push('external request');});
    const button=name=>p.getByRole('button',{name,exact:true});
    const click=name=>button(name).click();
    const link=pathToFileURL(resolve(root,'Coach-Core-Team.html')).href;
    const stage=p.locator('.ccr-stage');
    const camera=p.getByLabel('Camera angle');
    const canvas=stage.locator('canvas[data-figures="blender"]');
    const bar=p.getByLabel('Rehearsal time');
    const call=p.getByTestId('live-call');
    const seek=async(t,view)=>{
      await bar.evaluate((el,value)=>{
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,String(value));
        el.dispatchEvent(new Event('input',{bubbles:true}));
      },t);
      await p.waitForFunction(({t,view})=>{
        const c=document.querySelector('canvas[data-figures="blender"]');
        return c && c.dataset.view===view && Math.abs(+c.dataset.time-t)<.001 && c.dataset.detail!=='loading';
      },{t,view});
    };
    for(const id of ['slant-flat','inside-zone@1','mesh','four-verticals','smash']){
      await p.goto('about:blank');
      await p.goto(link+'#play/'+id);
      await canvas.waitFor();
      const f=reps.find(c=>c.key===id+' cover-3').f;
      const {contact,ground,whistle}=f;
      assert.ok(Math.abs(Number(await bar.getAttribute('max'))-whistle)<.000001);
      await seek(whistle,'broadcast');
      assert.match(await call.innerText(),/Whistle/);
      if(!ground){
        assert.equal(id,'smash');
        assert.equal(await button('Replay tackle').count(),0);
        assert.equal(await camera.locator('option[value=contact]').count(),0);
        checks.push({id,result:f.result});
        continue;
      }
      await stage.screenshot({path:resolve(dir,id+'-broadcast.png')});
      assert.ok(await button('Replay tackle').isVisible());
      if(id==='slant-flat'){
        await click('Replay tackle');
        await p.waitForFunction(()=>document.querySelector('canvas[data-view="contact"]') && document.querySelector('.ccr-stage').dataset.time<3);
        await p.waitForFunction(()=>document.querySelector('[data-testid="live-call"]')?.textContent.includes('Whistle'));
        assert.ok(await button('Play rehearsal').isVisible());
        await p.screenshot({path:resolve(dir,'replay.png')});
      }else await camera.selectOption('contact');
      const shot=async(t,label)=>{
        await seek(t,'contact');
        const cue=await call.innerText();
        if(t===whistle)assert.match(cue,/Whistle.*down/);
        await stage.screenshot({path:resolve(dir,id+'-'+label+'.png')});
        return cue;
      };
      const cues=[];
      for(const u of [0,.25,.5,.74,.88,1])cues.push(await shot(contact+(whistle-contact)*u,Math.round(u*100)));
      await shot(ground.down,'back');
      assert.deepEqual(fs.readFileSync(resolve(dir,id+'-74.png')),fs.readFileSync(resolve(dir,id+'-back.png')));
      if(capture&&['slant-flat','inside-zone@1'].includes(id)){
        const box=await stage.boundingBox();
        const clip={x:Math.ceil(box.x)+2,y:Math.ceil(box.y)+2,width:Math.floor((box.width-6)/2)*2,height:Math.floor((box.height-6)/2)*2};
        await stage.evaluate(el=>{
          const tag=document.createElement('div');
          tag.className='angle-caption';
          Object.assign(tag.style,{position:'absolute',zIndex:5,top:'14px',left:'14px',padding:'9px 14px',background:'#071628ec',color:'white',font:'bold 16px Arial',letterSpacing:'1px',borderRadius:'5px',borderLeft:'4px solid #ff903e'});
          el.appendChild(tag);
        });
        for(const view of ['broadcast','contact']){
          await camera.selectOption(view);
          const name=(id==='slant-flat'?'SLANT FLAT':'INSIDE ZONE')+'   /   '+(view==='broadcast'?'FULL PLAY':'TACKLE REPLAY');
          await p.locator('.angle-caption').evaluate((e,name)=>e.textContent=name,name);
          const start=view==='broadcast'?0:contact-.3;
          const steps=Math.ceil((whistle-start)*24/(view==='broadcast'?.65:.32));
          for(let n=-5;n<=steps+14;n++){
            const t=Math.max(start,Math.min(whistle,start+(whistle-start)*n/steps));
            await seek(t,view);
            await p.screenshot({clip,path:resolve(dir,'rep-'+String(frame++).padStart(4,'0')+'.jpg'),quality:94});
          }
          console.log(name,frame);
        }
      }
      console.log('PASS',id,cues.join(' / '));
      checks.push({id,contact,down:ground.down,whistle,cues,seek:true});
    }
    await p.setViewportSize({width:390,height:844});
    await p.goto('about:blank');
    await p.goto(link+'#play/slant-flat');
    await canvas.waitFor();
    await camera.selectOption('contact');
    await seek(Number(await bar.getAttribute('max')),'contact');
    await button('Replay tackle').waitFor();
    await p.screenshot({path:resolve(dir,'phone.png')});
    const phone=await button('Replay tackle').boundingBox();
    assert.ok(phone.x>=0 && phone.x+phone.width<391 && phone.y+phone.height<=844);
    assert.deepEqual(faults,[]);
    fs.writeFileSync(resolve(dir,'results.json'),JSON.stringify({browser:browser.version(),checks,faults,phone,frame},null,2));
  }finally{await browser.close();}
})().catch(e=>{console.error(e.stack?.slice(0,800));process.exitCode=1;});
