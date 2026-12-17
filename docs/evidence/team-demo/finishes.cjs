// Exercise the packaged coach view without a network or a saved session.
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.CC_PLAYWRIGHT_ROOT||process.cwd()]}));
const {resolve}=require('node:path'),{pathToFileURL}=require('node:url');
const fs=require('node:fs'),assert=require('node:assert/strict');
const root=resolve(process.env.CC_LIVE_OUTPUT);
const dir=resolve(root,'endings');
fs.mkdirSync(dir,{recursive:true});
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CC_CHROME_PATH,
    args:['--disable-background-networking','--enable-unsafe-swiftshader']});
  const cases=[],faults=[];
  try{
    const p=await browser.newPage({viewport:{width:1280,height:900},offline:true,reducedMotion:'reduce'});
    p.setDefaultTimeout(45000);
    p.on('pageerror',e=>faults.push(e.message.slice(0,180)));
    p.on('request',r=>{if(/^https?:/.test(r.url()))faults.push('external request');});
    const button=name=>p.getByRole('button',{name,exact:true});
    const click=name=>button(name).click();
    const link=pathToFileURL(resolve(root,'Coach-Core-Team.html')).href;
    const seek=async t=>{
      await p.getByLabel('Rehearsal time').evaluate((e,t)=>{
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,String(t));
        e.dispatchEvent(new Event('input',{bubbles:true}));
      },t);
      await p.waitForFunction(t=>Math.abs(Number(document.querySelector('canvas[data-figures="blender"]')?.dataset.time)-t)<.001,t);
      return p.getByTestId('live-call').innerText();
    };
    await p.addInitScript(()=>{
      window.cues=0;
      const tone=AudioContext.prototype.createOscillator;
      AudioContext.prototype.createOscillator=function(){window.cues++;return tone.call(this);};
    });
    for(const id of ['slant-flat','smash','inside-zone@1','curl-flat','mesh','four-verticals','flood','stick']){
      await p.goto('about:blank');
      await p.goto(link+'#play/'+id);
      const canvas=p.locator('canvas[data-figures="blender"]');
      await canvas.waitFor();
      const stage=p.locator('.ccr-stage');
      const max=()=>p.getByLabel('Rehearsal time').getAttribute('max').then(Number);
      assert.equal(await p.getByLabel('Camera angle').inputValue(),'broadcast');
      const duration=await max();
      const cue=await seek(duration);
      assert.match(cue,id==='smash'?/Whistle.*Incomplete/:/Whistle.*forward progress/);
      const contact=await seek(duration-.2);
      assert.match(contact,id==='smash'?/broken up/:/Contact/);
      await stage.screenshot({path:resolve(dir,id+'.png')});
      await seek(0);
      assert.equal(await p.evaluate(()=>window.cues),0);
      cases.push({id,duration,cue,contact});
      if(id==='slant-flat'){
        assert.match(await seek(1.67),/Throw to Z/);
        await click('Back to play');
        await p.locator('summary').filter({hasText:'Defense and play details'}).click();
        await p.getByLabel('Defense in 3D').selectOption('cover-2');
        await click('Mirror drawing');
        await click('Run in 3D');
        await canvas.waitFor();
        assert.match(await seek(1.67),/Throw to Y/);
        await click('More tools');
        await click('Whistle sound');
        const stop=await max();
        await seek(stop);
        assert.equal(await p.evaluate(()=>window.cues),0);
        await seek(stop-.21);
        await click('Play rehearsal');
        await p.waitForFunction(()=>document.querySelector('[data-testid="live-call"]')?.textContent.includes('Whistle'));
        assert.equal(await p.evaluate(()=>window.cues),2);
        cases.push({id,look:'cover-2',mirrored:true,read:'Y',whistle:'natural completion only'});
      }
      console.log('PASS',id,cue);
    }
    await p.setViewportSize({width:390,height:844});
    await p.goto('about:blank');
    await p.goto(link+'#play/slant-flat');
    await p.locator('canvas[data-figures="blender"]').waitFor();
    assert.match(await seek(2.1),/Catch · Z/);
    const phone=await p.locator('.ccr-stage').boundingBox();
    assert.ok(phone.x>=0 && phone.x+phone.width<=391);
    await p.screenshot({path:resolve(dir,'phone.png')});
    assert.deepEqual(faults,[]);
    fs.writeFileSync(resolve(dir,'results.json'),JSON.stringify({browser:browser.version(),cases,phone,faults},null,2));
  }finally{await browser.close();}
})().catch(e=>{console.error(e.stack?.slice(0,1040));process.exitCode=1;});
