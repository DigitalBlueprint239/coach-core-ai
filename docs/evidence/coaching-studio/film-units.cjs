// Synthetic staff walkthroughs only. Uses a disposable offline Chrome context.
const { chromium } = require(require.resolve('playwright-core', { paths:[process.env.CC_PLAYWRIGHT_ROOT || process.cwd()] }));
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

const root = resolve(process.env.CC_LIVE_OUTPUT);
const url = pathToFileURL(resolve(root, 'Coach-Core-Team.html')).href;
const faults = [];

(async () => {
  const browser = await chromium.launch({ headless:true, executablePath:process.env.CC_CHROME_PATH,
    args:['--disable-background-networking','--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ offline:true, viewport:{width:1440,height:960}, reducedMotion:'reduce' });
  page.on('pageerror',e=>faults.push(e.message.slice(0,150)));
  page.on('console',msg=>{if(msg.type()==='error')faults.push(msg.text().slice(0,150));});
  page.on('request',r=>{if(/^https?:/.test(r.url()))faults.push('external request');});
  page.setDefaultTimeout(20000);
  const dialog = page.getByRole('dialog',{name:'Coach all 22'});
  const field = dialog.locator('.fi-field');
  const pin = dialog.getByRole('combobox',{name:'Pin an assignment'});
  const button = (name,scope=dialog)=>scope.getByRole('button',{name,exact:typeof name==='string'});
  const click = (name,scope)=>button(name,scope).click();
  const call = async(label,option)=>{
    await click(new RegExp('^'+label),dialog.locator('aside'));
    const select=dialog.getByRole('combobox',{name:'Call · '+label,exact:true});
    await select.selectOption(option);
    assert.equal(await select.inputValue(),option);
  };
  const unit = async(kind,preset='Youth / HS Simple')=>{
    await dialog.getByRole('combobox',{name:'Teaching example'}).selectOption(kind);
    await click(preset,dialog.locator('aside'));
    assert.equal(await pin.locator('optgroup').count(),2);
    for(const group of await pin.locator('optgroup').all())assert.equal(await group.locator('option').count(),11);
    assert.equal(await field.getAttribute('data-count'),'22');
  };
  const frame = async()=>{
    const points=await field.locator('g[data-role]').evaluateAll(rows=>Object.fromEntries(rows.map(el=>{
      const m=el.transform.baseVal.getItem(0).matrix;
      return [el.dataset.role,[m.e,-m.f]];
    })));
    assert.equal(Object.keys(points).length,22);
    assert(Object.values(points).flat().every(Number.isFinite));
    return points;
  };
  const assignments = ()=>pin.locator('option').evaluateAll(rows=>Object.fromEntries(rows.map(el=>[el.value.split('/')[1],el.textContent])));
  const pose = ()=>dialog.locator('.fi-main>.fi-spot').first().innerText();
  async function three(kind,moment,defender){
    await pin.selectOption('defense/'+defender);
    await click(moment);
    const baseline=await frame();
    const time=await field.getAttribute('data-time');
    const label=await pose();
    assert(label.includes(defender)&&!label.includes('pending'));
    await click('3D field');
    const wait=async at=>{
      const canvas=field.locator('canvas[data-figures="blender"][data-time="'+at+'"]');
      await canvas.waitFor({timeout:45000});
      assert(Number(await canvas.getAttribute('data-draws'))>0);
      assert(Number(await canvas.getAttribute('data-triangles'))>0);
    };
    await wait(time);
    assert.equal(await pose(),label);
    await field.screenshot({path:resolve(root,'unit-'+kind+'.png')});
    await click('Snap');
    await wait('0.000');
    assert.notEqual(await pose(),label);
    await click(moment);
    await wait(time);
    await click('2D board');
    assert.equal(await pose(),label);
    assert.deepEqual(await frame(),baseline);
    assert.equal(await field.getAttribute('data-time'),time);
    assert.equal(await pin.inputValue(),'defense/'+defender);
    await click('Snap');
    const start=await frame();
    await click(kind==='punt-block'?'Clear the punter':'Whistle');
    const end=await frame();
    for(const who of Object.keys(start))assert.notDeepEqual(start[who],end[who],kind+' motion for '+who);
    console.log('PASS',kind,'22 positions, all move, 3D scrubbing and 2D return',label);
  }
  try{
    await page.goto(url);
    await click('Playbook',page);
    if(await button('Choose a play',page).isVisible())await click('Choose a play',page);
    await button(/^Slant.?.?Flat/i,page).first().click();
    await click('Coach all 22',page);
    await unit('counter');
    await click('Whistle');
    const right=await frame();
    assert(right['O-LG'][0]>3);
    await click('Mirror');
    await click('Whistle');
    assert.equal((await frame())['O-RG'][0],-right['O-LG'][0]);
    await call('When the call flips','traveling_puller_athlete');
    await click('Whistle');
    assert.equal((await frame())['O-LG'][0],-right['O-LG'][0]);
    await click('Mirror');
    await click('Whistle');
    assert.deepEqual(await frame(),right);
    await call('Single-high run fit','split_counter_spill_vs_lead_lever');
    await call('When the edge spills','log_and_bounce');
    await click('Whistle');
    const bounce=await frame();
    await call('When the edge spills','stay_tight_inside');
    await click('Whistle');
    const tight=await frame();
    for(const role of ['O-RB','O-H','O-LG','D-LB-L'])assert.notDeepEqual(bounce[role],tight[role]);
    await three('counter','Spill','D-DE-R');

    await unit('lead','College Spread');
    assert.match((await assignments())['O-FB'],/Lead/);
    await three('lead','Insert','D-LB-R');
    await unit('power');
    await click('Whistle');
    const base=await frame();
    await call('Pressure outside the tight end','allow_outside_bend_if_lb_sealed');
    await click('Whistle');
    assert((await frame())['O-LG'][0]>base['O-LG'][0]+3);
    await three('power','Bend outside','D-DE-R');

    await unit('punt-coverage');
    const competition = dialog.getByLabel('Punt example competition');
    const rushOption = dialog.locator('option[value=live_rush_and_block]');
    await click(/^Competition format/,dialog.locator('aside'));
    assert.equal(await competition.inputValue(),'eleven-player@1');
    assert(await rushOption.isDisabled());
    for (const profile of ['pw-8u@2026','pw-9u@2026']) {
      await competition.selectOption(profile);
      await click(/^Competition format/,dialog.locator('aside'));
      assert(await rushOption.isDisabled());
    }
    await competition.selectOption('nfhs-11@2026');
    await unit('punt-coverage');
    await call('Competition format','live_rush_and_block');
    await click('Kick');
    const delay=await frame();
    assert.equal(delay['K-G-R'][1]-delay['K-G-L'][1],6);
    await click('Delayed gunner');
    await click('Kick');
    const clean=await frame();
    assert.equal(clean['K-G-R'][1],clean['K-G-L'][1]);
    await click('Delayed gunner');
    await click('Whistle');
    const edge3=await frame();
    assert.match((await assignments())['K-03'],/Edge contain/);
    await call('Who owns outside contain?','arrival_2nd_man_outside_stop');
    await click('Whistle');
    const edge2=await frame();
    const jobs=await assignments();
    assert.match(jobs['K-02'],/Stop outside/);
    assert.match(jobs['K-03'],/Fit the alley/);
    for(const id of ['K-01','K-02','K-03'])assert.notDeepEqual(edge2[id],edge3[id]);
    for(const id of ['K-G-R','K-07','K-08','K-09','R-03'])assert.deepEqual(edge2[id],edge3[id]);
    await click('Tied arrival');
    await dialog.getByText(/The arrivals are tied/).waitFor();
    await call('If two arrive together','outside_leverage_takes_contain');
    assert.equal(await dialog.getByText(/The arrivals are tied/).count(),0);
    await click('Tied arrival');
    await three('punt-coverage','Kick','R-01');

    await unit('punt-block');
    assert(await button('Play rep').isDisabled());
    assert(await button('3D field').isDisabled());
    await dialog.getByText(/No rush. Punt block is off/).waitFor();
    await call('Competition format','live_rush_and_block');
    await click('Kick');
    const shield=await frame();
    for(const id of ['K-PP-L','K-PP-M','K-PP-R'])assert(shield[id][1]<-6);
    await call('Shield versus overload','pro_style_man_slide');
    await click('Kick');
    assert((await frame())['R-04'][1]>shield['R-04'][1]);
    await three('punt-block','Kick','R-04');
    await call('Competition format','protected_no_rush_punt');
    assert(await button('3D field').isDisabled());
    await call('Competition format','special_teams_disabled');
    await dialog.getByText(/Special teams disabled. No punt rep/).waitFor();
    assert(await button('Play rep').isDisabled());
    await click('Back to play');
    assert.deepEqual(faults,[]);
    console.log('PASS mirrored guards, spill, pressure, contain, tied arrival, isolated and disabled rush, no requests or errors');
  }catch(e){
    console.error('Failures',faults,(await page.locator('body').innerText()).slice(-900));
    await page.screenshot({path:resolve(root,'units-failure.png')});
    throw e;
  }finally{
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
