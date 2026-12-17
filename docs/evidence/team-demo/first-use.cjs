// Automated harness only. Never mix generated test files into real study results.
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.CC_PLAYWRIGHT_ROOT||process.cwd()]}));
const {resolve}=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const dir=resolve(process.env.CC_LIVE_OUTPUT,'study');
fs.mkdirSync(dir,{recursive:true});
const file=pathToFileURL(resolve(dir,'../Coach-Core-First-Use.html')).href;
const findings=[],errors=[],runs=[],scans=[],files=[];
async function run(browser,width,role,variant='success'){
 const p=await browser.newPage({offline:true,viewport:{width,height:width===320?568:width===375?667:width===390?844:950},reducedMotion:'reduce'});
 p.on('pageerror',e=>errors.push(e.message.slice(0,165)));
 p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('external request')});
 p.setDefaultTimeout(11000);
 await p.goto(file);await p.addScriptTag({content:require('axe-core').source});
 const label=role+width+'-'+variant;
 const shot=async key=>{
   const id=label+'-'+key;
   await p.waitForTimeout(135);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),id+' overflow');
   await p.screenshot({path:resolve(dir,id+'.png')});
   const v=await p.evaluate(async()=>(await axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']})).violations.map(v=>[v.id,v.nodes.slice(0,2).map(n=>n.target)]));
   scans.push(id);if(v.length){console.log(id,JSON.stringify(v));findings.push({id,v});}
 };
 const btn=name=>p.getByRole('button',{name,exact:typeof name==='string'});
 const click=name=>btn(name).click();
 const choose=(name,value)=>p.locator('input[name="'+name+'"][value="'+value+'"]').check();
 const body=()=>p.locator('body').innerText();
 if(variant==='dashboard'){
   await click('Review saved results');
   await p.locator('input[type="file"]').setInputFiles([...files,files[0],{name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{"junk":true}')}]);
   await p.getByText(/2 duplicates or invalid files skipped/).waitFor();
   await shot('dashboard');
   assert.match(await body(),/Pilot only/);assert.match(await body(),/Review error/);
   assert.match(await body(),/Collect more/);
   console.log('PASS private import, duplicates, invalid files, split cohorts');await p.close();return;
 }
 await shot('setup');
 await choose('role',role);
 if(variant!=='pilot'){
   await p.getByLabel('First time using Coach Core AI').check();await choose('frequency','Rarely');await choose('comfort',variant==='miss'?0:1);
 }
 await click('Continue');
 const tasks=role==='Coach'?['assign','arrive','reply']:[role==='Parent'?'family':'study'];
 for(const task of tasks){
   await shot(task+'-prompt');
   await click(task===tasks[0]?'I agree to begin':'Begin task');await p.locator('#coach-content').waitFor();
   await shot(task+'-start');await click('Read task');await click('Back');
   if(task==='assign'){
     assert.match(await body(),/Team home/);await click('Film room');
     if(width<=900)await p.getByRole('combobox',{name:'Choose a clip',exact:true}).selectOption('block');
     else await click('Blocking');
     await click('Assign clip');
     if(variant==='wrong'){
       await click('Assign to Jordan');await click('Undo');
     }
     await p.getByLabel('Focus player').selectOption('11');await click('Assign to Cameron');
     await p.getByText(/Assignment 2 ready for Cameron Kim only/).waitFor();
   }
   if(task==='arrive'){
     await click('Roster');await click('Check in Jordan Ellis');await btn('Here · Jordan Ellis').waitFor();
   }
   if(task==='reply'){
     await click('Player replies 2');await click(/Alex Price/);
     await click('Mesh');assert.match(await body(),/half speed/);
     await p.getByLabel('Feedback for Alex').fill('UNIQUE_WORDS_MUST_NEVER_LEAVE_THE_SCREEN');
     await click('Send feedback to Alex');await p.getByText(/Waiting for Alex to read/).waitFor();
   }
   if(task==='study'){
     await click('Play clip');await p.waitForFunction(()=>document.querySelector('video').currentTime>.1);
     await click('Answer question');await click('The running back');
     await p.getByText('Answer saved for Coach Rivera.').waitFor();
     if(variant!=='miss'){await click('Can we slow it down?');await p.getByText('Coach Rivera can see your question.').waitFor();}
   }
   if(task==='family'){
     await click('Going');await click('Acknowledge update');await p.getByLabel(/transportation/).check();
     await p.getByText('No ride confirmed yet.').waitFor();
     await p.waitForTimeout(350);
     const visible=await p.evaluate(()=>document.querySelector('#fc-ride-status').getBoundingClientRect().bottom<=document.querySelector('.study-bar').getBoundingClientRect().top);
     if(!visible)console.log('ride status under toolbar',width);
     assert.ok(visible,'ride status must clear toolbar');
   }
   assert.equal(await btn(/View as |See the coach’s review queue/).count(),0);
   await shot(task+'-end');await click('End task');
   await choose('finish',0);await choose('help',variant==='pilot'?1:0);
   if(task==='family'){await choose('plan',2);await choose('ride',variant==='unsafe'?0:1);}
   await p.locator('.scale label').nth(8).click();await shot(task+'-rate');
   await click('Continue');
 }
 await p.getByText('Thank you').waitFor();await p.locator('summary').click();
 await shot('done');const download=p.waitForEvent('download');await p.getByText('Save results').click();
 const bytes=fs.readFileSync(await (await download).path());
 assert.doesNotMatch(bytes.toString(),/Jordan|Alex|Cameron|UNIQUE_WORDS/);
 assert.equal(await p.evaluate(()=>sessionStorage.length+localStorage.length),0);
 files.push({name:label+'.json',mimeType:'application/json',buffer:bytes});
 const r=JSON.parse(bytes);
 assert.equal(r.cohort,variant==='pilot'?'Pilot':variant==='miss'?'Other':'Rarely');assert.equal(r.group,role);
 assert.equal(r.attempts.length,tasks.length);
 for(const a of r.attempts){
   assert.equal(a.critical,(variant==='wrong'&&a.task==='assign')||variant==='unsafe');
   assert.equal(a.checks.every(Boolean),variant!=='miss'&&variant!=='unsafe');
   assert.equal(a.rereads,1);assert.ok(a.clicks>0&&a.first);assert.equal(a.help,variant==='pilot');
 }
 if(variant==='miss')assert.match(await body(),/Incomplete/);
 if(variant==='pilot')assert.match(await body(),/Assisted/);
 if(variant==='wrong')assert.match(await body(),/Review error/);
 p.once('dialog',d=>d.accept());await click('Clear and start over');await p.getByText('Set up a session').waitFor();
 runs.push(label);console.log('PASS',label);
 await p.close();
}
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.CC_CHROME_PATH,args:['--disable-background-networking']});
 try{
   for(const args of [[390,'Coach'],[320,'Parent'],[375,'Player'],[1440,'Coach','pilot'],[390,'Coach','wrong'],[390,'Player','miss'],[390,'Parent','unsafe'],[390,'Coach','dashboard']])await run(b,...args);
   fs.writeFileSync(resolve(dir,'tests.json'),JSON.stringify({browser:b.version(),synthetic:true,runs,scans,errors,findings},null,2));
   assert.deepEqual(findings,[]);assert.deepEqual(errors,[]);
 }finally{await b.close();}
})().catch(e=>{console.error(e.stack.slice(0,980));process.exitCode=1});
