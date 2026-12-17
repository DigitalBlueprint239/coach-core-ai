// Demonstrate a complete day using only the local artifact, with no login or provider.
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.CC_PLAYWRIGHT_ROOT||process.cwd()]}));
const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {mkdirSync,writeFileSync}=require('node:fs');
const out=resolve(process.env.CC_BROWSER_OUTPUT||'../team/browser','team');
const path=name=>resolve(out,name);
mkdirSync(out,{recursive:true});
async function show(browser) {
  const page=await browser.newPage({viewport:{width:1440,height:960},offline:true,reducedMotion:'reduce'});
  const faults=[],axe={},shots=[],verified=[];
  page.setDefaultTimeout(18000);
  page.on('pageerror',e=>faults.push(e.message.slice(0,130)));
  page.on('request',r=>{if(/^https?:/.test(r.url()))faults.push('network')});
  page.on('console',m=>{if(m.type()==='error')faults.push(m.text().slice(0,150))});
  await page.goto(pathToFileURL(resolve(process.env.CC_LIVE_OUTPUT||'../team','Coach-Core-Team.html')).href);
  await page.addScriptTag({content:require('axe-core').source});
  const btn=name=>page.getByRole('button',{name,exact:typeof name==='string'});
  const click=async name=>btn(name).click();
  const role=async name=>page.getByLabel('Demo role').selectOption(name);
  const text=async()=>page.locator('.hub>main').innerText();
  const has=async match=>assert.match(await text(),match);
  const check=s=>{console.log('PASS',s);verified.push(s)};
  const shot=async name=>{
    await page.evaluate(()=>document.fonts.ready);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' horizontal overflow');
    await page.screenshot({path:path(name+'.png'),animations:'disabled'});
    shots.push(name);
    axe[name]=await page.evaluate(async()=> (await window.axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']})).violations.map(v=>[v.id,v.nodes.map(n=>n.target).slice(0,3)]));
    if(axe[name].length)console.log('axe',name,JSON.stringify(axe[name]).slice(0,280));
  };
  await shot('home');
  await has(/Team home/);
  assert.equal(await page.locator('video').count(),0);
  await click('Check in players');await click('Check in Jordan Ellis');await click('Home');
  await has(/1 of 24/);await click('No response yet 3');await has(/Showing 3 of 24/);
  await click('Home');await click('Open practice plan');await has(/Tuesday practice/);
  await click('Film room');await shot('film');
  assert.equal(await page.locator('.compact-chooser').isVisible(),false);
  assert.deepEqual(await page.locator('nav button').allTextContents(),['Home','Roster','Practice','Playbook','Film room']);
  assert.equal(await page.locator('.hub>main canvas,.hub>main .ccr, .hub>main .hub-grid').count(),0);
  assert.doesNotMatch(await text(),/3D|recommendation/i);
  for (const [name,moments,id] of [
    ['Handoff',['Present','Mesh','Exit'],'947000'],['Blocking',['Set','Contact','Pressure'],'854987'],
    ['Tackling',['Approach','Wrap','Support'],'947000'],['Interception',['Track','Reach','Secure'],'629067']
  ]){
    await click(name);
    assert.ok((await page.locator('.film-credit a').getAttribute('href')).includes(id));
    await page.getByLabel('Playback speed').selectOption('0.25');
    await click('Play clip');
    await page.waitForFunction(()=>document.querySelector('video').currentTime>.06);
    await click('Pause clip');
    assert.equal(await page.locator('video').evaluate(v=>v.playbackRate),.25);
    for (const mark of moments) {
      await click(mark);
      await page.waitForFunction(()=>{const v=document.querySelector('video');return v.paused&&!v.seeking&&v.readyState>=2&&v.currentTime>0&&v.currentTime<v.duration&&v.videoWidth>=1024;});
      assert.equal(await btn(mark).getAttribute('aria-pressed'),'true');
      assert.ok(await page.locator('.clip-cue').innerText());
    }
    await page.getByLabel('Playback speed').selectOption('1');await click('Play clip');await btn('Replay clip').waitFor();
    await click('Replay clip');await btn('Pause clip').waitFor();
  }
  check('All four offline films, credits, quarter speed, 12 cue points, playback, pause and replay');
  await click('Playbook');await shot('playbook');
  await click('Run in 3D');
  const stage=page.locator('.ccr-stage');
  await stage.locator('canvas[data-figures="blender"]').waitFor({timeout:45000});
  assert.equal(await page.getByLabel('Camera angle').inputValue(),'broadcast');
  await page.getByLabel('Camera angle').selectOption('qb');
  assert.equal(await page.getByLabel('Camera angle').inputValue(),'qb');
  await click('Pause for a read');await page.waitForTimeout(700);await shot('qb');
  const at=await stage.getAttribute('data-time');assert.ok(Number(at)>0);
  await page.getByLabel('Your answer',{exact:true}).fill('Check crossing routes.');await click('Check');await has(/cross/);
  await click('2D');assert.equal(await stage.getAttribute('data-view'),'2d');
  await click('3D');assert.equal(await stage.getAttribute('data-time'),at);
  await click('More tools');await click('Fewer tools');
  await click('Back to play');await has(/Mesh/);await click('Film room');
  check('Coach chalkboard, Mesh from QB view, decision checkpoint, same-time 2D and 3D, return');

  await click('Interception');await click('Assign clip');await click('Assign to Jordan');await has(/Assignment 2/);
  await click('Reset demo');await click('Reset practice');await has(/Team home/);await has(/0 of 24/);await click('Film room');
  assert.equal(await btn('Handoff').getAttribute('aria-pressed'),'true');
  assert.doesNotMatch(await text(),/Assignment 2/);
  check('Reset returns both the preview and lesson to their initial state');
  await click('Interception');await click('Assign clip');await click('Assign to Jordan');await role('Player');
  await shot('player');await click('Reach');
  await page.waitForFunction(()=>document.querySelector('video').currentTime>2);
  assert.doesNotMatch(await text(),/3D/);
  await click('In the air');await has(/Correct/);
  await role('Coach');await has(/In the air/);await click('Send feedback to Jordan');
  await role('Player');await has(/Good read/);
  check('Assignment, real film, teach-back and coach feedback');
  await role('Parent');await click('Going');await click('Acknowledge update');
  await page.getByLabel(/transportation/).check();await shot('parent');
  assert.doesNotMatch(await text(),/Inside Zone|Contested catch|Library|Roster|coach feedback|Jordan Ellis ·|practice unit/i);
  await role('Manager');await has(/21 expected/);await has(/1 ride request/);
  await page.getByRole('combobox',{name:/Location/}).selectOption({label:'Indoor turf'});
  await click('Post demo update');await page.getByLabel('Count footballs and cones').check();await shot('manager');
  await role('Parent');await has(/Indoor turf/);assert.ok(await btn('Acknowledge update').isEnabled());
  await click('Out');await role('Coach');await has(/RSVP · Out/);assert.equal(await page.getByLabel('Focus player').inputValue(),'28');
  await click('Roster');await page.getByLabel('Find a player').fill('Jordan');
  await page.getByLabel('Jordan Ellis RSVP').selectOption('Going');await click('Check in Jordan Ellis');
  await click('First unit · Jordan Ellis practice unit');await has(/ Rotation|Rotation/);await has(/1 checked in/);await shot('roster');
  check('Guardian RSVP, transport, location, notice, attendance and practice unit');
  await role('Coordinator');await page.getByLabel('Search library').fill('mesh');
  await page.locator('.hub-shelf button').filter({hasText:/^Mesh/}).first().click();
  await page.getByText(/^Defense and play details/).click();
  await page.getByLabel('Defense in 3D').selectOption('cover-1');
  await click('Mirror drawing');await page.getByLabel('Diagram progress').fill('0.4');await shot('mesh');
  await click('Run in 3D');
  await page.locator('.ccr-stage canvas[data-figures="blender"]').waitFor({timeout:45000});
  assert.match(await page.locator('.ccr-title').innerText(),/cover 1/i);
  await click('Back to play');assert.equal(await page.getByLabel('Defense in 3D').inputValue(),'cover-1');await click('Propose to head coach');
  await role('Coach');await click('Practice');await click('Approve play');await click('Edit times');await click('Extend Individual skills');await click('Done editing');
  await has(/5:50 PM/);await has(/Mesh/);
  await click('Playbook');await page.locator('.pb-more summary').click();await click(/^Methods/);await click('Use in staff plan');
  await role('Assistant');await has(/Mesh/);await click('Complete Individual skills');
  await page.getByRole('combobox',{name:/Station report/}).selectOption({index:1});await shot('assistant');
  await role('Coach');await click('Practice');await has(/Repeat the exchange/);
  check('Mirrored play, live install, approval, practice edit, method, period and report');
  await click('Playbook');await page.locator('.pb-more summary').click();
  const counts=await page.locator('.pb-more .hub-tabs button span').allTextContents();
  for(const [i,label] of ['Plays','Formations','Coaching','Methods','Rules'].entries()){
    await click(new RegExp('^'+label));
    const list=page.locator('.hub-shelf button');
    assert.equal(await list.count(),Number(counts[i]));
    if(i===0||i===1) {
      const errors=await page.evaluate(async()=>{
        const bad=[];
        for(const row of document.querySelectorAll('.hub-shelf button')){
          row.click();
          await new Promise(resolve=>setTimeout(resolve,0));
          const field=document.querySelector('.hub-board');
          if(!field||field.querySelectorAll('circle').length!==11||/NaN|Infinity|undefined/.test(field.outerHTML))bad.push(row.textContent);
        }
        return bad;
      });
      assert.deepEqual(errors,[]);
    }
  }
  await page.getByLabel('Search library').fill('Formation');await shot('rules');
  await page.getByLabel('Search library').fill('NoMatchXYZZZ');await click('Clear filters');
  check('Entire catalog renders, all position counts, search and empty state');
  await role('Owner');await click('Create demo invite');await click('Simulate expiry');
  await click('Create demo invite');await click('Simulate verified acceptance');await click('Revoke');await has(/Revoked/);await shot('owner');
  await role('Reviewer');await click('Request revision');await has(/Revision requested/);await shot('reviewer');
  await role('Operator');await click('Start investigation');await click('Mark resolved');await has(/Resolved/);await shot('operator');
  assert.doesNotMatch(await text(),/Jordan|Harbor Falcons|Inside Zone/);
  check('Invitation lifecycle, review decision and isolated support case');
  for(const width of [820,390,320]){
    await page.setViewportSize({width,height:860});await role('Coach');await click('Film room');
    await page.getByRole('combobox',{name:'Choose a clip'}).selectOption('handoff');await shot('coach-'+width);
    assert.ok(await page.locator('.compact-chooser select').evaluate(el=>el.clientWidth>=220));
    assert.equal(await btn('Blocking').count(),0);
    await page.getByRole('combobox',{name:'Choose a clip'}).selectOption('block');
    await click('Set');await has(/#92 across/);await click('Assign clip');await shot('assign-'+width);
    await click('Back to clips');await page.getByRole('combobox',{name:'Choose a clip'}).selectOption('handoff');
    await click('Playbook');await shot('library-'+width);
    if(width===320){
      await click('Run in 3D');await stage.locator('canvas[data-figures="blender"]').waitFor({timeout:45000});
      await click('Pause for a read');await page.getByLabel('Your answer',{exact:true}).fill('Check crossing routes.');await click('Check');await shot('qb-phone');
      assert.ok(await page.locator('.ccr').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await click('Back to play');
    }
    await click('Roster');await shot('roster-'+width);
    await role('Parent');await shot('parent-'+width);
  }
  check('Tablet and phone layouts');
  writeFileSync(path('checks.json'),JSON.stringify({browser:browser.version(),verified,counts,shots,axe,faults},null,2)+'\n');
  assert.deepEqual(faults,[]);
  assert.deepEqual(Object.values(axe).flat(),[]);
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CC_CHROME_PATH,args:['--disable-background-networking','--enable-unsafe-swiftshader']});
  try {await show(browser);} finally {await browser.close();}
})().catch(e=>{console.error(e.stack?.slice(0,1150));process.exitCode=1;});
