// Two fresh, offline browsers. Count deliberate actions only. Do not time automation as human work.
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.CC_PLAYWRIGHT_ROOT||process.cwd()]}));
const {resolve}=require('node:path');
const {mkdirSync,writeFileSync}=require('node:fs');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const out=resolve(process.env.CC_LIVE_OUTPUT,'followup');
mkdirSync(out,{recursive:true});
const results=[],violations=[],faults=[];
async function check(browser,file,update,width){
  const page=await browser.newPage({viewport:{width,height:width<500?860:950},offline:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(12000);
  page.on('pageerror',e=>faults.push(e.message.slice(0,120)));
  page.on('request',r=>{if(/^https?:/.test(r.url()))faults.push('outbound')});
  await page.goto(pathToFileURL(file).href);
  await page.addScriptTag({content:require('axe-core').source});
  const btn=name=>page.getByRole('button',{name,exact:typeof name==='string'});
  const click=async name=>btn(name).click();
  const role=async name=>page.getByLabel('Demo role').selectOption(name);
  const text=async()=>page.locator('body').innerText();
  const shot=async key=>{
    await page.evaluate(()=>document.fonts.ready);
    await page.mouse.move(1,1);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),key+' overflow');
    await page.screenshot({path:resolve(out,key+'-'+width+'.png'),fullPage:true});
    const v=await page.evaluate(async()=>(await window.axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']})).violations.map(r=>[r.id,r.nodes.map(n=>n.target)]));
    violations.push(...v);
  };
  await click('Player replies 2');await click(/Alex Price/);
  await click('Exit');
  if(update){
    assert.match(await text(),/Include replay · Exit/);
    await click('Remove');assert.doesNotMatch(await text(),/Include replay · Exit/);
    await click('Exit');
  }
  await page.getByRole('textbox',{name:'Feedback for Alex'}).fill('Show me who leaves with the ball.');
  await click(update?'Send feedback to Alex':'Record coach feedback');
  if(update)await shot('review');
  await role('Player');
  if(update){
    await page.reload();await page.addScriptTag({content:require('axe-core').source});
    await click(/^Coach’s replay · Exit\s*½×$/);
    await page.waitForFunction(()=>document.querySelector('video').playbackRate===.5&&!document.querySelector('video').paused);
    await page.waitForFunction(()=>{const v=document.querySelector('video');return v.paused&&!v.seeking&&Math.abs(v.currentTime-2.069)<.012;});
    assert.equal(await btn('Exit').getAttribute('aria-pressed'),'true');
    await shot('replay');
    await click('Play clip');await btn('Replay clip').waitFor();
  }
  await click('I’ve read this');
  await role('Parent');assert.doesNotMatch(await text(),/Show me who|Coach’s replay|Film follow-up/);
  await role('Coach');await click('Practice');
  const actions=[];
  if(update){
    await page.locator('.field-checks summary').click();actions.push('Film follow-up');
    const group=page.getByRole('group',{name:'Practice check for Alex Price'});
    assert.match(await group.innerText(),/Exit/);
    await group.getByRole('button',{name:'Independent'}).click();actions.push('Independent');
    assert.match(await group.innerText(),/1 rep · Independent/);
    await click('Undo last observation for Alex Price');
    await click('With a cue');await shot('field');
    await click('Independent');assert.match(await text(),/With a cue → Independent/);
    await click('Undo last observation for Alex Price');
    await page.reload();await click('Practice');await page.locator('.field-checks summary').click();
    assert.match(await text(),/1 rep · With a cue/);
    await role('Assistant');assert.doesNotMatch(await text(),/Film follow-up|Show me who/);
    await role('Coach');await click('Roster');await click(/^12\s*Alex Price/);
    assert.match(await text(),/Observation saved · With a cue/);
    await click('Set a new assignment');await click('Reassign to Alex');
    await click('Practice');assert.doesNotMatch(await text(),/Film follow-up/);
  }else{
    for(const label of ['Roster','Open Alex Price development','Independent']){await click(label);actions.push(label);}
    assert.match(await text(),/Observation saved · Independent/);
  }
  results.push({width,version:update?'marked replay':'previous demo',from:'Practice',target:'Record Alex as independent',actions});
  console.log('PASS',width,update?'prototype':'prior',actions.length);
  await page.close();
}
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.CC_CHROME_PATH,args:['--disable-background-networking']});
 try{
   for(const width of [1440,390,320]){
     await check(b,resolve(process.env.CC_BASELINE),false,width);
     await check(b,resolve(process.env.CC_LIVE_OUTPUT,'Coach-Core-Team.html'),true,width);
   }
   writeFileSync(resolve(out,'field.json'),JSON.stringify({results,violations,faults,browser:b.version()},null,2));
   assert.deepEqual(violations,[]);assert.deepEqual(faults,[]);
 }finally{await b.close();}
})().catch(e=>{console.error(e.stack.slice(0,990));process.exitCode=1;});
