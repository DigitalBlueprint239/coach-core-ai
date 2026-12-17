const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.CC_PLAYWRIGHT_ROOT||process.cwd()]}));
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {mkdirSync,writeFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const html=resolve(process.env.CC_LIVE_OUTPUT||'../pairs','Coach-Core-Pairs.html');
const output=resolve(process.env.CC_BROWSER_OUTPUT||'../pairs/browser','pairs');
mkdirSync(output,{recursive:true});
const file=name=>resolve(output,name);
async function check(browser) {
  const page=await browser.newPage({viewport:{width:1440,height:926},offline:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(65000);
  const faults=[], scans={}, views={};
  page.on('pageerror',err=>faults.push(err.message.slice(0,180)));
  page.on('request',r=>{if(/^https?:/.test(r.url())) faults.push('network')});
  page.on('console',m=>{if(m.type()==='error')faults.push(m.text().slice(0,180))});
  const modal=page.getByRole('dialog',{name:'Paired motion',exact:true});
  const button=name=>modal.getByRole('button',{name,exact:true});
  const clock=modal.getByLabel('Rep clock');
  const scene=modal.locator('canvas[data-detail="ready"][data-finger-controls="10"][data-close-players="2"]');
  const wait=async(k,t)=>page.waitForFunction(([k,t])=>{
    const el=document.querySelector('.ccp-stage canvas');
    return el?.dataset.rep===k && Math.abs(Number(el.dataset.time)-t)<.001;
  },[k,t]);
  const snap=async key=>{
    await scene.waitFor({timeout:45000});
    await page.evaluate(()=>document.fonts.ready);
    assert.ok(await modal.evaluate(d=>d.scrollWidth<=d.clientWidth+1),key);
    await page.screenshot({path:file(key+'.png'),animations:'disabled'});
    views[key]={kind:await scene.getAttribute('data-rep'),time:await scene.getAttribute('data-time'),width:page.viewportSize().width};
    console.log('PASS',key,views[key]);
  };
  const scan=async key=>{
    scans[key]=await page.evaluate(async()=> (await window.axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']})).violations.map(v=>[v.id,v.nodes.map(n=>n.target)]));
    console.log('axe',key,JSON.stringify(scans[key]).slice(0,260));
  };
  await page.goto(pathToFileURL(html).href);
  await page.addScriptTag({content:require('axe-core').source});
  await scene.waitFor({timeout:45000});
  for(const [kind,t,id] of [['catch',1,'629067'],['tackle',1,'947000'],['handoff',.65,'947000'],['block',.3,'947000']]){
    await modal.locator('button[data-rep="'+kind+'"]').click();
    await wait(kind,t);
    assert.ok((await modal.getByRole('link').getAttribute('href')).includes(id));
    await snap(kind);await scan(kind);
    await button('Next frame').click();
    assert.ok(Math.abs(Number(await clock.inputValue())-t-1/60)<.001);
    await button('Previous frame').click();
    await wait(kind,t);
    await button('Mirror').click();
    assert.equal(await button('Mirror').getAttribute('aria-pressed'),'true');
    await clock.fill('1.23');
    await wait(kind,1.23);
    if(kind==='tackle') {
      await button('NFL practice').click();
      await button('Jump to film cue').click();
      await wait(kind,1);
      assert.ok((await modal.getByRole('link').getAttribute('href')).includes('Eric_Saubert'));
      await button('College game').click();
      await clock.fill('1.972');
      await wait(kind,1.972);
    }
    await snap(kind+'-mirrored');
    await button('Mirror').click();
    await button('Jump to film cue').click();
    await wait(kind,t);
  }
  await button('NFL practice').click();
  await wait('block',.5);
  assert.ok((await modal.getByRole('link').getAttribute('href')).includes('854987'));
  await modal.getByLabel('Camera angle').selectOption('end');
  await scene.press('ArrowRight');
  await scene.press('Home');
  await modal.getByLabel('Camera angle').selectOption('side');
  await modal.getByLabel('Playback speed').selectOption('1');
  await button('Loop rep').click();
  await button('Restart rep').click();
  await wait('block',2);
  await button('Play').click();
  await button('Pause').click();
  assert.ok(Number(await clock.inputValue())<2);
  await button('Loop rep').click();
  await clock.fill('1.98');
  await button('Play').click();
  await page.waitForFunction(()=>Number(document.querySelector('.ccp input').value)<1);
  await button('Pause').click();
  await button('Jump to film cue').click();
  await modal.getByLabel('Camera angle').selectOption('player');
  for (const [width,height] of [[820,1040],[390,844],[320,658]]) {
    await page.setViewportSize({width,height});
    await snap('width-'+width);
  }
  await scan('phone');
  await button('Choose rep').click();
  await page.setViewportSize({width:1440,height:926});
  await page.getByRole('button',{name:/^Handoff/}).click();
  await page.locator('.ccr-stage canvas[data-detail="ready"]').waitFor({timeout:45000});
  const old=await page.locator('.ccr-stage').getAttribute('data-time');
  await page.getByRole('button',{name:'Paired motion'}).click();
  await wait('catch',1);
  await snap('from-play');
  await page.keyboard.press('Escape');
  await modal.waitFor({state:'hidden'});
  assert.equal(await page.locator('.ccr-stage').count(),1,'Escape should return to the paused play');
  assert.equal(await page.locator('.ccr-stage').getAttribute('data-time'),old);
  assert.equal(await page.getByRole('dialog').count(),1);
  const report={chrome:browser.version(),views,scans,faults};
  writeFileSync(file('checks.json'),JSON.stringify(report,null,2)+'\n');
  assert.deepEqual(faults,[]);
  assert.deepEqual(Object.values(scans).flat(),[]);
  console.log('PASS offline playback, stepping, mirror, loop, six references, return to previous play and camera controls');
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CC_CHROME_PATH,
    args:['--enable-unsafe-swiftshader','--disable-background-networking']});
  try{await check(browser)}finally{await browser.close()}
})().catch(err=>{console.error(err.stack.slice(0,1100));process.exitCode=1});
