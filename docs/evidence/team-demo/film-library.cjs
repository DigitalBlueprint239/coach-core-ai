// Run after node docs/evidence/live-athletes/build.cjs --team. Uses disposable
// offline contexts and the existing licensed teaching files as local test media.
// Folder names are synthetic and do not describe either team in the source film.
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.CC_PLAYWRIGHT_ROOT||process.cwd()]}));
const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {mkdirSync,writeFileSync}=require('node:fs');
const out=resolve(process.env.CC_BROWSER_OUTPUT||'../team/browser','film-library');
const demo=pathToFileURL(resolve(process.env.CC_LIVE_OUTPUT||'../team','Coach-Core-Team.html')).href;
const media=name=>resolve(__dirname,'../../../src/features/coachDemo/film',name);
const widths=[390,1440];
const report={synthetic:true,widths,verified:[],shots:[],axe:{},faults:[]};
mkdirSync(out,{recursive:true});

async function check(browser,width){
  const page=await browser.newPage({viewport:{width,height:width===390?844:960},offline:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(18000);
  const fault=message=>report.faults.push([width,message.slice(0,150)]);
  page.on('pageerror',e=>fault(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))fault('network request');});
  page.on('console',m=>{if(m.type()==='error')fault(m.text());});
  await page.goto(demo);
  await page.addScriptTag({content:require('axe-core').source});
  const button=name=>page.getByRole('button',{name,exact:typeof name==='string'});
  const click=name=>button(name).click();
  const nav=name=>page.getByRole('navigation',{name:'Coach tools'}).getByRole('button',{name,exact:true}).click();
  const active=async name=>assert.equal(await button(name).getAttribute('aria-pressed'),'true',name);
  const mediaPlayer=page.locator('.film-viewer video');
  const note=page.getByRole('textbox',{name:/^Note at /});
  const files=page.locator('input[type=file]');
  const ready=async()=>{
    await page.waitForFunction(()=>{
      const v=document.querySelector('.film-viewer video');
      return v&&v.readyState>=1&&v.videoWidth>0&&v.currentSrc.startsWith('blob:')&&Number.isFinite(v.duration);
    });
  };
  const pass=label=>{report.verified.push([width,label]);console.log('PASS',width,label);};
  const scan=async label=>{
    const name=width+'-'+label;
    await page.evaluate(()=>document.fonts.ready);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' horizontal overflow');
    await page.screenshot({path:resolve(out,name+'.png'),fullPage:true,animations:'disabled'});
    report.shots.push(name);
    report.axe[name]=await page.evaluate(async()=>(await window.axe.run(document,{
      runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa'],
    })).violations.map(v=>[v.id,v.nodes.map(n=>n.target).slice(0,3)]));
  };

  await nav('Film room');
  await active('Teaching clips');
  assert.equal(await page.locator('.game-film video').count(),1);
  await click('Next opponent');
  await scan('next');
  await click('Add film');
  await files.setInputFiles([media('block.mp4'),media('handoff.mp4')]);
  await page.getByLabel('Opponent',{exact:true}).fill('Sample opponent');
  await page.getByLabel('Film date (optional)').fill('2026-09-04');
  await scan('add');
  await click('Open film');
  await ready();
  assert.equal(await page.locator('.film-results button').count(),2);
  await click('Half speed');
  await page.waitForFunction(()=>document.querySelector('.film-viewer video').playbackRate===.5);
  await mediaPlayer.evaluate(v=>v.play());
  await page.waitForFunction(()=>document.querySelector('.film-viewer video').currentTime>.45);
  await click('Mark moment');
  assert.ok(await mediaPlayer.evaluate(v=>v.paused));
  const at=await mediaPlayer.evaluate(v=>v.currentTime);
  assert.ok(at>0&&at<await mediaPlayer.evaluate(v=>v.duration));
  assert.ok(await note.evaluate(el=>el===document.activeElement));
  const cue='Check the outside shoulder';
  await note.fill(cue);
  await click('Back 5s');
  assert.equal(await mediaPlayer.evaluate(v=>v.currentTime),0);
  const revisit=async()=>{
    assert.equal(await note.inputValue(),cue);
    await click(/^Return to /);
    await page.waitForFunction(t=>{
      const v=document.querySelector('.film-viewer video');
      return v.paused&&!v.seeking&&v.readyState>=2&&Math.abs(v.currentTime-t)<.01;
    },at);
  };
  await revisit();
  await scan('marked');
  pass('Batch import, local playback, half speed, pause, note and accurate seek');

  await nav('Roster');
  assert.equal(await mediaPlayer.count(),0);
  await nav('Film room');
  await active('Next opponent');
  await ready();
  await revisit();
  await click('Edit details');
  await page.getByLabel('Folder').selectOption('Past opponents');
  await click('Save changes');
  await active('Past opponents');
  await ready();
  await click('Next opponent');
  await ready();
  assert.match(await page.locator('.film-viewer small').first().innerText(),/handoff.mp4/);
  assert.equal(await note.count(),0);
  await click('Past opponents');
  await ready();
  const filter=page.getByRole('searchbox',{name:'Find film'});
  await filter.fill('missing');
  await button('Show all film').waitFor();
  await filter.fill('sample shoulder 2026');
  await click(/Sample opponent.*block\.mp4/);
  await revisit();
  await scan('past');
  pass('Navigate away, return, archive one game, find by opponent, date and note');

  await click('Our team');
  await click('Add film');
  await files.setInputFiles({name:'invalid.mp4',mimeType:'video/mp4',buffer:Buffer.from('not a video')});
  await click('Open film');
  await page.getByRole('alert').filter({hasText:'H.264'}).waitFor();
  await scan('unsupported');
  await click('Remove film');
  await click('Remove from demo');
  await click('Add film');
  await files.setInputFiles(media('catch.mp4'));
  await page.getByLabel('Game or practice name (optional)').fill('Sample practice');
  await click('Open film');
  await ready();
  await mediaPlayer.evaluate(v=>v.play());
  await page.waitForFunction(()=>document.querySelector('.film-viewer video').currentTime>.1);
  await mediaPlayer.evaluate(v=>v.pause());
  await scan('self');
  await click('Teaching clips');
  assert.equal(await mediaPlayer.count(),0);
  assert.equal(await page.locator('.game-film video').count(),1);
  await click('Our team');
  await ready();
  assert.equal(await page.locator('#film-title').innerText(),'Sample practice');
  assert.doesNotMatch(await page.evaluate(()=>JSON.stringify([sessionStorage,localStorage])),
    /Sample practice|Sample opponent|Check the outside shoulder/);
  pass('Reject corrupt file, remove it, play team film and switch to teaching clips without storing film metadata');

  await click('Reset demo');
  await click('Reset practice');
  await nav('Film room');
  await active('Teaching clips');
  for(const name of ['Our team','Next opponent','Past opponents']){
    await click(name);
    await button('Add film').waitFor();
    assert.equal(await mediaPlayer.count(),0);
    assert.equal(await note.count(),0);
  }
  pass('Reset clears all three local folders');
  await page.close();
}

(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CC_CHROME_PATH,args:['--disable-background-networking']});
  report.browser=browser.version();
  try{
    for(const width of widths)await check(browser,width);
    assert.deepEqual(report.faults,[]);
    assert.deepEqual(Object.values(report.axe).flat(),[]);
    report.passed=true;
  }finally{
    await browser.close();
    writeFileSync(resolve(out,'checks.json'),JSON.stringify(report,null,2)+'\n');
  }
})().catch(e=>{console.error(e.stack?.slice(0,1300));process.exitCode=1;});
