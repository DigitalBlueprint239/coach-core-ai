// Use the delivered UI in a disposable offline tab. No participant or saved team data.
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.CC_PLAYWRIGHT_ROOT||process.cwd()]}));
const {resolve}=require('node:path'),{pathToFileURL}=require('node:url');
const fs=require('node:fs'),assert=require('node:assert/strict');
const root=resolve(process.env.CC_LIVE_OUTPUT);
const dir=resolve(root,'frames');
const capture=process.argv.includes('--capture');
fs.mkdirSync(dir,{recursive:true});
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CC_CHROME_PATH,
    args:['--disable-background-networking','--enable-unsafe-swiftshader']});
  const faults=[],shots=[];
  try{
    const p=await browser.newPage({viewport:{width:1250,height:846},offline:true,reducedMotion:'reduce'});
    p.setDefaultTimeout(36000);
    p.on('pageerror',e=>faults.push(e.message.slice(0,140)));
    p.on('request',r=>{if(/^https?:/.test(r.url()))faults.push('external request');});
    const button=name=>p.getByRole('button',{name,exact:typeof name==='string'});
    const click=name=>button(name).click();
    await p.goto(pathToFileURL(resolve(root,'Coach-Core-Team.html')).href);
    await click('Playbook');
    await click(/^Slant.?.?Flat/i);
    await p.getByText('All 11 assignments',{exact:true}).click();
    const jobs=await p.locator('.pb-jobs').filter({hasText:'All 11 assignments'}).locator('dl div').allTextContents();
    await p.getByText('All 11 defensive assignments',{exact:true}).click();
    const defense=p.locator('.pb-jobs').filter({hasText:'All 11 defensive assignments'});
    const defenders=await defense.locator('dt').allTextContents();
    assert.equal(defenders.length,11);
    assert.equal(new Set(defenders).size,11);
    assert.ok(defenders.includes('SAM')&&defenders.includes('FS'));
    assert.ok((await defense.locator('dd').allTextContents()).every(j=>j.length>20&&!j.includes('Coach Choice Needed')));
    await p.getByText('All 11 defensive assignments',{exact:true}).click();
    assert.equal(jobs.length,11);assert.ok(jobs.every(j=>!j.includes('Review job')));console.log(jobs.join(' | ').slice(0,420));
    await p.getByText('All 11 assignments',{exact:true}).click();
    const roots=()=>p.locator('svg[aria-label*="alignment"] g[transform]').evaluateAll(els=>els.map(e=>e.getAttribute('transform')));
    const snap=await roots();
    assert.equal(snap.length,11);
    const set=(input,t)=>input.evaluate((el,value)=>{
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,String(value));
      el.dispatchEvent(new Event('input',{bubbles:true}));
    },t);
    await set(p.getByLabel('Diagram progress'),.7);
    await p.waitForFunction(()=>document.querySelector('[aria-label="Diagram progress"]').getAttribute('aria-valuetext')==='70%');
    const drop=await roots();
    assert.equal(drop.filter((at,i)=>at!==snap[i]).length,11);
    await click('Run in 3D');
    const canvas=p.locator('.ccr-stage canvas[data-figures="blender"]');
    await canvas.waitFor();
    await click('Play rehearsal');
    await p.waitForFunction(()=>Number(document.querySelector('canvas[data-figures]')?.dataset.time)>.36);
    if(await button('Pause rehearsal').isVisible())await click('Pause rehearsal');
    const camera=p.getByLabel('Camera angle'),bar=p.getByLabel('Rehearsal time');
    const duration=Number(await bar.getAttribute('max'));
    const stage=p.locator('.ccr-stage');
    const seek=async(t,view)=>{
      await set(bar,t);
      await p.waitForFunction(({t,view})=>{
        const c=document.querySelector('canvas[data-figures="blender"]');
        return c&&c.dataset.view===view&&Math.abs(+c.dataset.time-t)<.001&&c.dataset.detail!=='loading';
      },{t,view});
    };
    assert.equal(await camera.inputValue(),'broadcast');
    for(const view of ['broadcast','follow','qb','line','feet','coach']){
      await camera.selectOption(view);
      for(const t of [0,1.06]){
        await seek(t,view);
        const name=view+'-'+t+'.png';
        await stage.screenshot({path:resolve(dir,name)});
        shots.push(name);
      }
      assert.ok(!fs.readFileSync(resolve(dir,shots.at(-2))).equals(fs.readFileSync(resolve(dir,shots.at(-1)))));
      console.log('PASS',view);
    }
    await click('Pause for a read');
    assert.equal(Number(await stage.getAttribute('data-time')),1.06);
    const check=p.locator('.ccr-decision').getByRole('button',{name:'Check',exact:true});
    assert.ok(await check.isDisabled());
    await p.getByLabel('Your answer',{exact:true}).fill('Check the safety and the inside linebacker.');
    await check.click();
    assert.match(await p.locator('.ccr-decision [role="status"]').innerText(),/slant/i);
    await click('2D');assert.equal(await stage.getAttribute('data-view'),'2d');
    await click('3D');await canvas.waitFor();
    assert.equal(Number(await stage.getAttribute('data-time')),1.06);
    assert.ok(duration>2.1);
    const call=p.getByTestId('live-call');
    for(const view of ['broadcast','qb']){
      await camera.selectOption(view);
      for(const t of [1.24,1.67,2.1,duration-.16,duration]){
        await seek(t,view);
        const cue=await call.innerText();
        if(t===1.67)assert.match(cue,/Throw to Z/);
        if(t===2.1)assert.match(cue,/Catch · Z/);
        if(t===duration)assert.match(cue,/Whistle/);
        const name=view+'-'+t.toFixed(2)+'.png';
        await stage.screenshot({path:resolve(dir,name)});
        shots.push(name);
      }
    }
    await camera.selectOption('broadcast');
    await seek(duration,'broadcast');await click('Play rehearsal');
    await p.waitForFunction(()=>Number(document.querySelector('.ccr-stage')?.dataset.time)<1);
    await p.waitForFunction(()=>document.querySelector('[data-testid="live-call"]')?.textContent.includes('Whistle'));
    assert.ok(await button('Play rehearsal').isVisible());
    await p.screenshot({path:resolve(dir,'whistle-ui.png')});
    if(capture){
      const box=await stage.boundingBox();
      const clip={x:Math.ceil(box.x)+2,y:Math.ceil(box.y)+2,width:Math.floor((box.width-6)/2)*2,height:Math.floor((box.height-6)/2)*2};
      console.log('capture',clip);
      let n=0;
      for(const view of ['broadcast','qb']){
        await camera.selectOption(view);
        for(let i=0;i<=150;i++){
          const t=Math.max(0,Math.min(duration,(i-6)*duration/131));
          await seek(t,view);
          await p.screenshot({clip,path:resolve(dir,'through-'+String(n++).padStart(3,'0')+'.jpg'),quality:93});
        }
        console.log('rendered',view,n);
      }
    }
    await click('Back to play');
    await click('Mirror drawing');await click('Run in 3D');await canvas.waitFor();
    await camera.selectOption('qb');await click('Pause for a read');await seek(1.06,'qb');
    await stage.screenshot({path:resolve(dir,'mirror.png')});
    assert.deepEqual(faults,[]);
    fs.writeFileSync(resolve(dir,'results.json'),JSON.stringify({browser:browser.version(),jobs,shots,duration,mirror:true,faults},null,2));
  }finally{await browser.close();}
})().catch(e=>{console.error(e.stack?.slice(0,880));process.exitCode=1;});
