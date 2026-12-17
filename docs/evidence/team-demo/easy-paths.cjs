// Exercise the released fictional practice without network access.
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.CC_PLAYWRIGHT_ROOT||process.cwd()]}));
const {resolve}=require('node:path');
const {mkdirSync,writeFileSync}=require('node:fs');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const dir=resolve(process.env.CC_LIVE_OUTPUT,'paths');
mkdirSync(dir,{recursive:true});
const base=pathToFileURL(resolve(process.env.CC_PREVIOUS)).href;
const src=pathToFileURL(resolve(process.env.CC_LIVE_OUTPUT,'Coach-Core-Team.html')).href;
const faults=[],scans=[],results=[];
async function measure(browser,file,width,height){
 const updated=file===src;
 const page=await browser.newPage({viewport:{width,height},offline:true,reducedMotion:'reduce'});
 const n=(updated?'new':'old')+width;
 const values={width,height,updated};results.push(values);
 const get=name=>page.getByRole('button',{name,exact:typeof name==='string'});
 const click=name=>get(name).click();
 const role=name=>page.getByLabel('Demo role').selectOption(name);
 const text=()=>page.locator('body').innerText();
 const pos=async el=>el.evaluate(e=>{const box=e.getBoundingClientRect();return {y:Math.round(box.y+scrollY),end:Math.round(box.bottom+scrollY)}});
 const ready=async()=>{await page.evaluate(()=>document.fonts.ready);await page.addScriptTag({content:require('axe-core').source});};
 const capture=async key=>{
  await page.evaluate(()=>scrollTo(0,0));await page.mouse.move(1,1);await page.waitForTimeout(80);
  const id=n+'-'+key;
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),id+' overflow');
  await page.screenshot({path:resolve(dir,id+'.png')});
  const violations=await page.evaluate(async()=>(await axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']})).violations.map(v=>[v.id,v.nodes.slice(0,2).map(n=>n.target)]));
  scans.push({id,violations});if(violations.length)console.log('axe',id,JSON.stringify(violations));
 };
 page.on('pageerror',e=>faults.push(e.message.slice(0,135)));
 page.on('request',r=>{if(/^https?:/.test(r.url()))faults.push('outbound')});
 page.on('console',m=>{if(m.type()==='error')faults.push(m.text().slice(0,150))});
 page.setDefaultTimeout(9000);
 await page.goto(file);await ready();
 await role('Player');await capture('player');
 values.question=await pos(page.locator(updated?'#assignment-prompt':'.player-check>p').first());
 values.choicesVisible=await page.locator('.hub-answers button').evaluateAll(nodes=>nodes.filter(e=>e.getBoundingClientRect().bottom<=innerHeight).length);
 if(updated){
   await page.locator('h1').focus();await page.keyboard.press('Tab');await page.keyboard.press('Enter');
   assert.equal(await page.locator('.hub-answers button').first().evaluate(e=>e===document.activeElement),true);
   if(width===390)assert.equal(values.choicesVisible,3);
 }
 await role('Parent');await click('Going');await click('Acknowledge update');
 await page.getByLabel(/transportation/).check();
 await role('Manager');await page.getByLabel('Location').first().selectOption({label:'Indoor turf'});await click('Post demo update');
 await role('Coach');await click('Practice');await click('Edit times');await click('Extend Individual skills');await role('Parent');
 await capture('family');
 values.change=await pos(page.getByRole('heading',{name:'What changed'}));
 values.ack=await pos(get('Acknowledge update'));
 if(updated){
    assert.ok(values.ack.end<=height,JSON.stringify(values));
    await get('Acknowledge update').focus();await page.keyboard.press('Enter');
    assert.equal(await get('Update acknowledged').evaluate(e=>e===document.activeElement),true);
 }
 await role('Coach');await click('Film room');await click('Assign clip');
 // Let the page finish moving focus to the heading before counting keyboard steps.
 await page.waitForFunction(()=>document.activeElement===document.querySelector('h1'));
 let tabs=0;
 while(tabs<25){
   await page.keyboard.press('Tab');tabs++;
   if(await page.getByLabel('Focus player').evaluate(e=>e===document.activeElement))break;
 }
 values.tabsToPlayer=tabs;
 if(updated)assert.equal(tabs,1);
 await click('Film room');await click('Player replies 2');await click(/Alex Price/);
 await capture('review');values.feedback=await pos(get(updated?'Send feedback to Alex':'Record coach feedback'));
 const box=page.getByRole('textbox',{name:'Feedback for Alex'});
 const note='Compare their hands when they separate.';
 await box.fill(note);await click('Practice');await click('Film room');await click('Player replies 2');await click(/Alex Price/);
 values.keptDraft=(await box.inputValue())===note;
 if(updated){
  assert.ok(values.keptDraft);
  await click('Discard draft');assert.notEqual(await box.inputValue(),note);
  await click('Restore draft');assert.equal(await box.inputValue(),note);
  await click('Exit');await page.getByLabel(/Include a separate question/).check();
  await page.reload();await ready();assert.equal(await box.inputValue(),note);
  assert.match(await text(),/Include replay · Exit/);
  await capture('draft');
  await page.getByLabel('Focus player').focus();
  await page.getByLabel('Focus player').selectOption('18');
  await page.waitForFunction(()=>document.activeElement.id==='desk-player');
  assert.doesNotMatch(await text(),/Compare their hands/);
  assert.notEqual(await page.locator('textarea').inputValue(),note);
  await page.getByLabel('Focus player').selectOption('12');
  await role('Parent');assert.doesNotMatch(await text(),/Compare their hands|From the coach|Draft saved/);
  await role('Player');assert.doesNotMatch(await text(),/Compare their hands|Draft saved/);
  await click('The running back');await role('Coach');
  assert.ok(await get('Send feedback to Alex').isDisabled());
  await click('I checked the new reply');await click('Send feedback to Alex');
  await click(/Next reply · Avery/);assert.doesNotMatch(await text(),/Compare their hands/);
  await click('Film room');assert.doesNotMatch(await text(),/Resume reply to Alex/);
  await click('Reset demo');await click('Reset practice');await click('Film room');
  await click('Mesh');await click('Assign clip');await page.getByLabel('Teaching level').selectOption('Advanced');
  await page.getByRole('combobox',{name:'Assign to'}).selectOption('position');
  await click('Assign to 2 players');await page.getByText('Check recipients (2)').click();
  assert.match(await text(),/Charlie Moore/);
  await page.reload();await ready();
  assert.equal(await get('Confirm assignment').count(),0);
  assert.equal(await page.getByLabel('Teaching level').inputValue(),'Advanced');
  await click('Assign to 2 players');await click('Confirm assignment');await click('View as Jordan');
  await click(/^Coach’s replay · Mesh/);
  await page.waitForFunction(()=>{const v=document.querySelector('video');return v.paused&&!v.seeking&&Math.abs(v.currentTime-1.802)<.012});
  await role('Coach');await page.getByLabel('Demo role').focus();
  await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');
  assert.equal(await page.getByLabel('Demo role').evaluate(e=>e===document.activeElement&&e.value==='Parent'),true);
  console.log('PASS reload, changed reply, drafts, recipients, replay and keyboard selection',width);
 }
 console.log(JSON.stringify(values));
 await page.close();
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CC_CHROME_PATH,args:['--disable-background-networking']});
 try{
   for(const [width,height] of [[390,844],[320,568],[1440,960]]){
     for(const file of [base,src])await measure(browser,file,width,height);
   }
   writeFileSync(resolve(dir,'measurements.json'),JSON.stringify({browser:browser.version(),results,scans,faults},null,2));
   assert.deepEqual(faults,[]);assert.ok(!scans.some(s=>s.violations.length));
 }finally{await browser.close();}
})().catch(e=>{console.error(e.stack.slice(0,850));process.exitCode=1});
