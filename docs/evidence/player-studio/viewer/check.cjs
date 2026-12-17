const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require(require.resolve('playwright-core',{paths:[path.resolve(process.env.CC_PLAYWRIGHT_ROOT||'../browser')]}));
const dir=path.resolve(process.env.CC_BROWSER_OUTPUT||'../../outputs');
const evidence=path.join(__dirname,'captures');
fs.mkdirSync(evidence,{recursive:true});
const target=pathToFileURL(path.join(dir,'Coach-Core-Athlete.html')).href;
const chrome=process.env.CC_CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p=>fs.existsSync(p));
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:chrome,args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND','--enable-unsafe-swiftshader']});
  try{
    const context=await browser.newContext({offline:true,serviceWorkers:'block',viewport:{width:1240,height:820}});
    const errors=[];
    await context.route('**/*',route=>{
      if(route.request().url()===target) return route.continue();
      errors.push('Unexpected request'); return route.abort();
    });
    const page=await context.newPage();
    page.setDefaultTimeout(18000);
    const record=msg=>{errors.push(msg.slice(0,780));console.error(errors.at(-1));};
    page.on('console',msg=>{if(msg.type()==='error')record(msg.text());});
    page.on('pageerror',e=>record(e.stack));
    await page.goto(target);
    const stage=page.locator('#stage[data-ready=true]');
    await stage.waitFor();
    const click=name=>page.getByRole('button',{name,exact:true}).click();
    const shot=async name=>{
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      return page.screenshot({path:path.join(evidence,name+'.png'),animations:'disabled',fullPage:true});
    };
    await shot('stance');
    await click('Detail');
    const mesh=await stage.getAttribute('data-mesh');
    // Compare only a patch of jersey inside the canvas. A button highlight
    // or updated text cannot make this check pass.
    const patch=()=>page.screenshot({clip:{x:216,y:373,width:153,height:122}});
    await shot('detail');
    const game=await patch();
    await click('Generated knit');
    assert.equal(await stage.getAttribute('data-mesh'),mesh);
    await shot('generated');
    assert.ok(!game.equals(await patch()), 'Expected the visible knit to change');
    await click('Game texture');
    assert.ok(game.equals(await patch()), 'Restoring the original finish must restore the exact pixels');
    await click('Generated knit');
    await click('Zoom in');
    await click('Zoom out');
    await click('Back');
    await click('Stride');
    await shot('stride');
    const rear=await patch();
    await page.mouse.move(418,429);
    await page.mouse.down();
    await page.mouse.move(268,443,{steps:4});
    await page.mouse.up();
    assert.ok(!rear.equals(await patch()),'Drag should change the viewing angle');
    await click('Reset view');
    await click('Low block');
    await shot('block');
    await click('Stance');
    await click('Game texture');
    await page.setViewportSize({width:390,height:844});
    await shot('phone');
    assert.deepEqual(errors,[]);
    const summary={offline:true,errors,renderer:await page.locator('.stats').innerText(),sameMesh:true,
      finishPixelsChangedAndRestored:true,dragOrbit:true,browser:browser.version()};
    fs.writeFileSync(path.join(evidence,'checks.json'),JSON.stringify(summary,null,2)+'\n');
    console.log(summary);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
