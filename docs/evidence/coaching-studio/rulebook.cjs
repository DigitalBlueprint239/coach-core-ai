// Two separate Chrome processes, one disposable local browser profile. No server or network.
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.CC_PLAYWRIGHT_ROOT||process.cwd()]}));
const assert=require('node:assert/strict');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join,resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const root=resolve(process.env.CC_LIVE_OUTPUT);
const file=pathToFileURL(resolve(root,'Coach-Core-Team.html')).href;
const userData=mkdtempSync(join(tmpdir(),'coachcore-staff-'));
const faults=[];
const zone = async page => {
  await page.goto('about:blank');
  await page.goto(file+'#play/inside-zone@1');
  return page.getByRole('dialog',{name:'Play rehearsal'});
};
const session=async (width, run)=>{
  const context=await chromium.launchPersistentContext(userData,{executablePath:process.env.CC_CHROME_PATH,
    headless:true,offline:true,viewport:{width,height:930},reducedMotion:'reduce',
    args:['--disable-background-networking','--enable-unsafe-swiftshader']});
  const page=context.pages()[0]??await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror',e=>faults.push(e.message.slice(0,120)));
  page.on('request',r=>{if(/^https?:/.test(r.url()))faults.push('network request')});
  const button=(name,scope=page)=>scope.getByRole('button',{name,exact:typeof name==='string'});
  const click=async (name,scope)=>button(name,scope).click();
  const editor=page.getByRole('dialog',{name:'Edit play'});
  const field=name=>['Competition rules','Defense','Position'].includes(name)
    ?editor.getByRole('combobox',{name,exact:true}):editor.getByLabel(name,{exact:true});
  const open=async()=>{
    await click('Edit a copy');
    const summary=editor.locator('summary').filter({hasText:'Staff Rulebook'});
    await summary.focus();
    await page.keyboard.press('Enter');
    await field('Competition rules').waitFor();
  };
  try {
    await page.addInitScript(()=>{window.print=()=>window.dispatchEvent(new Event('beforeprint'));});
    await page.goto(file);
    if(await button('Playbook').isVisible())await click('Playbook');
    if(await button('Choose a play').isVisible())await click('Choose a play');
    await button(/^Slant.?.?Flat/i).first().click();
    await run({page,click,button,editor,field,open});
    assert.deepEqual(faults,[]);
  } catch(e) {
    console.error('UI', (await page.locator('body').innerText()).slice(-850));
    await page.screenshot({path:join(root,'staff-failure.png')});
    throw e;
  } finally {await context.close();}
};

(async()=>{
  let fileData;
  await session(1300,async({page,click,button,editor,field,open})=>{
    for(const hash of ['left','right']){
      await page.getByLabel('Ball hash',{exact:true}).selectOption(hash);
      assert.match(await page.locator('.cc-splits').innerText(),/Boundary/);
      await click('Print play card');
      await page.emulateMedia({media:'print'});
      const sheet=page.locator('.pb4-print');
      await sheet.waitFor();
      assert((await sheet.innerText()).includes(hash+' hash'));
      assert.match(await sheet.locator('footer').innerText(),/Staff v1/);
      await sheet.screenshot({path:join(root,'slant-flat-'+hash+'.png')});
      const pdf=await page.pdf({format:'Letter',path:join(root,'slant-flat-'+hash+'.pdf')});
      assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length,1);
      await page.emulateMedia({media:'screen'});
      await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
      await click('Run in 3D');
      const dialog=page.getByRole('dialog',{name:'Play rehearsal'});
      await dialog.locator('canvas[data-figures="blender"]').waitFor({timeout:45000});
      await click('Pause for a read',dialog);
      await dialog.getByRole('textbox',{name:'Your answer'}).waitFor();
      await click('Back to play',dialog);
      console.log('PASS Slant Flat',hash,'hash to 3D and read');
    }
    await open();
    const profile=field('Competition rules');
    await profile.selectOption('nfhs-11@2026');
    assert(await button('Print play card',editor).isDisabled());
    for(const [pos,n] of Object.entries({LT:71,LG:62,C:53,RG:64,RT:75,X:81,H:15,Y:86,Z:9,RB:28,QB:7})){
      await field(pos+' jersey number').fill(String(n));
    }
    await field('X jersey number').fill('55');
    assert(await button('Print play card',editor).isDisabled());
    await field('X jersey number').fill('81');
    assert(await button('Print play card',editor).isEnabled());
    await profile.selectOption('tx-uil-11@2026');
    assert.equal(await field('X jersey number').inputValue(),'81');
    await profile.selectOption('pw-11@2026');
    await click('Use for new plays',editor);
    await field('Defense').selectOption('cover-2');
    await click('Read CB-S and check SAM inside',editor);
    await field('Position').selectOption('X');
    await field('Team name for X').fill('Split');
    await click('Save term',editor);
    await editor.getByText('Staff Rulebook saved in this browser.',{exact:true}).waitFor();
    await editor.getByText('Backup and restore',{exact:true}).click();
    const download=page.waitForEvent('download');
    await click('Export Staff Rulebook',editor);
    const handle=await download;
    fileData=require('node:fs').readFileSync(await handle.path());
    const data=JSON.parse(fileData);
    assert.equal(data.decisions['slant-flat-cover-2@1'].variationId,'corner');
    assert.equal(data.jurisdictionId,'pw-11@2026');
    assert.equal(data.seasons['2026'].terminology.offense.X.term,'Split');
    await page.screenshot({path:join(root,'staff-saved.png')});
    console.log('PASS rules, jersey gate, terminology and scoped export');
    const inside=await zone(page);
    await button('C to MIKE',inside).waitFor();
    assert.equal(await inside.locator('canvas[data-figures="blender"]').count(),0);
    for (const name of ['C to MIKE','LT to WILL','Leave DE-W unblocked by design'])await click(name,inside);
    await button('3D',inside).waitFor();
  });
  await session(390,async({page,click,button,editor,field,open})=>{
    await open();
    assert.equal(await field('Competition rules').inputValue(),'pw-11@2026');
    await field('Defense').selectOption('cover-2');
    assert.equal(await button('Read CB-S and check SAM inside',editor).count(),0);
    await field('Position').selectOption('X');
    assert.equal(await field('Team name for X').getAttribute('placeholder'),'Split');
    await editor.getByText('Team calls and play exceptions',{exact:true}).click();
    const decision=editor.getByLabel(/^Team call · Which defender/);
    const exception=editor.getByLabel(/^This play only · Which defender/);
    assert.equal(await decision.inputValue(),'corner');
    await exception.selectOption('linebacker');
    assert(await button('Print play card',editor).isDisabled());
    assert.equal(await decision.inputValue(),'corner');
    await exception.selectOption('');
    assert(await button('Print play card',editor).isEnabled());
    await editor.getByText('Team calls and play exceptions',{exact:true}).click();
    await field('Competition rules').selectOption('eleven-player@1');
    await button('Read CB-S and check SAM inside',editor).waitFor();
    await editor.getByText('Backup and restore',{exact:true}).click();
    const backup={name:'backup.json',mimeType:'application/json',buffer:fileData};
    await field('Import Staff Rulebook').setInputFiles(backup);
    await editor.getByText(/belongs to another team or competition/).waitFor();
    await field('Competition rules').selectOption('pw-11@2026');
    await editor.getByText('Backup and restore',{exact:true}).click();
    await field('Import Staff Rulebook').setInputFiles(backup);
    await click('Replace rulebook',editor);
    await editor.getByText('Staff Rulebook saved in this browser.',{exact:true}).waitFor();
    assert(await editor.locator('.cc-staff').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.screenshot({path:join(root,'staff-mobile.png')});
    await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
    const violations=await page.evaluate(async()=> (await window.axe.run('.cc-staff')).violations.map(({id,impact})=>({id,impact})));
    console.log('Staff control accessibility checks',violations);
    assert.deepEqual(violations.filter(v=>['critical','serious'].includes(v.impact)),[]);
    console.log('PASS browser restart, play exception, competition isolation, restore and 390px layout');
    const inside=await zone(page);
    await inside.locator('canvas[data-figures="blender"]').waitFor({timeout:45000});
    await click('Pause at handoff',inside);
    await inside.getByRole('textbox',{name:'Your answer'}).waitFor();
    console.log('PASS Inside Zone releases and backside call restored across processes');
  });
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>rmSync(userData,{recursive:true,force:true,maxRetries:3}));
