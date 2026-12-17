// Synthetic offline tab only. Exercise the browser's print DOM and Letter-sized PDF layout.
const { chromium } = require(require.resolve('playwright-core',{paths:[process.env.CC_PLAYWRIGHT_ROOT||process.cwd()]}));
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const root = resolve(process.env.CC_LIVE_OUTPUT);

(async () => {
  const browser = await chromium.launch({ headless:true, executablePath:process.env.CC_CHROME_PATH });
  try {
    const page = await browser.newPage({ offline:true, viewport:{width:1200,height:900} });
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if (/^https?:/.test(r.url())) errors.push('external request');});
    await page.addInitScript(() => { window.print = () => window.dispatchEvent(new Event('beforeprint')); });
    await page.goto(pathToFileURL(resolve(root,'Coach-Core-Team.html')).href);
    const click = name => page.getByRole('button',{ name, exact:typeof name==='string' }).click();
    await click('Playbook');
    await click(/^Slant.?.?Flat/i);
    const selection = page.getByLabel('Card format',{ exact:true });
    const sheet = page.locator('.pb4-print');
    for (const [format,label] of Object.entries({play:'play card',scout:'scout card',wristband:'wristband','belt-card':'belt card'})) {
      await selection.selectOption(format);
      await click('Print '+label);
      await page.emulateMedia({media:'print'});
      await sheet.waitFor();
      assert.equal(await sheet.count(),1);
      const stamp = await sheet.locator('footer').innerText();
      assert.match(stamp,/Slant.?.?Flat · rev \d+ · hs-11@1\/eleven-player@1 · Draft — Coach Verify · printed \d{4}-\d\d-\d\d/i);
      const geometry = sheet.locator('.pb2-sheet');
      if (format==='play'||format==='scout') assert.ok(await geometry.isVisible());
      await sheet.screenshot({path:resolve(root,'card-'+format+'.png')});
      const pdf = await page.pdf({ format:'Letter', path:resolve(root,'card-'+format+'.pdf') });
      const count = pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length;
      assert.equal(count,1,format+' pages');
      await page.emulateMedia({media:'screen'});
      await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
      console.log('PASS', format, stamp);
    }
    await click('Edit a copy');
    const editor = page.getByRole('dialog',{name:'Edit play'});
    const name = editor.getByLabel('Play name',{exact:true});
    await name.fill('Falcon 19');
    await click('Save play');
    await name.fill('Falcon 20');
    await click('Save play');
    await editor.getByRole('combobox',{name:'My plays',exact:true}).selectOption({label:'Falcon 19 · v1'});
    await editor.getByLabel('Card format',{exact:true}).selectOption('scout');
    await editor.getByRole('button',{name:'Print scout card'}).click();
    await page.emulateMedia({media:'print'});
    await sheet.waitFor();
    assert.equal(await sheet.count(),1);
    assert.match(await sheet.locator('footer').innerText(),/Falcon 19 · rev 1 .*Superseded — reprint/);
    assert.doesNotMatch(await sheet.innerText(),/Falcon 20/);
    const older = await page.pdf({ format:'Letter', path:resolve(root,'card-superseded.pdf') });
    assert.equal(older.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length,1);
    console.log('PASS authored card pinned to rev 1, superseded after rev 2');
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
