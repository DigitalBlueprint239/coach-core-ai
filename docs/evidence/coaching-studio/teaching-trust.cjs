// Run on the synthetic --team build. This checks the visible answers, not just the underlying reads.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(require.resolve('playwright-core', { paths: [process.env.CC_PLAYWRIGHT_ROOT || process.cwd()] }));
const root = resolve(process.env.CC_LIVE_OUTPUT);
const url = pathToFileURL(resolve(root,'Coach-Core-Team.html')).href;
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CC_CHROME_PATH, headless: true,
    args: ['--disable-background-networking', '--enable-unsafe-swiftshader'] });
  const faults = [];
  try {
    const page = await browser.newPage({ offline:true, reducedMotion:'reduce', viewport:{width:1360,height:914} });
    page.setDefaultTimeout(25000);
    page.on('pageerror', err => faults.push(err.message));
    page.on('console', m => { if (m.type() === 'error') faults.push(m.text()); });
    page.on('request', r => { if (/^https?:/.test(r.url())) faults.push('external connection'); });
    const click = name => page.getByRole('button', {name,exact:true}).click();
    const panel = page.locator('.ccr-decision');
    async function check(id, question, answer) {
      await page.locator('canvas[data-figures="blender"]').waitFor({timeout:45000});
      const badge = page.locator('.ccr-flag');
      assert.equal(await badge.innerText(),'Draft — Coach Verify');
      assert(await badge.isVisible());
      await click(id.startsWith('zone-') ? 'Pause at handoff' : 'Pause for a read');
      assert.match(await panel.innerText(), question);
      assert.doesNotMatch(await panel.innerText(), /give or keep|called handoff|This rep goes to/i);
      const check = panel.getByRole('button', { name:'Check', exact:true });
      assert(await check.isDisabled());
      await panel.getByRole('textbox', { name:'Your answer' }).fill('My prediction');
      await check.click();
      const text = await panel.innerText();
      assert.match(text, answer);
      assert.doesNotMatch(text,/give or keep/i);
      assert(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      await page.screenshot({path:resolve(root,id+'.png')});
      console.log('PASS', id, text.replace(/\n/g,' '));
      await click('Try again');
      assert.equal(await panel.getByRole('textbox').inputValue(), '');
      await click('Back to play');
    }
    await page.goto(url+'#play/slant-flat');
    await check('slant-3', /first key/, /Cover 3.*\(SS\).*SAM inside.*This rep goes to Z/);
    await page.getByText(/^Defense and play details/).click();
    const choose = page.getByLabel('Defense in 3D',{exact:true});
    for (const [coverage, cue] of [['cover-2',/Cover 2.*\(CB-S\).*SAM inside.*This rep goes to Y/],
                                  ['cover-4',/Cover 4.*\(SAM\).*MIKE inside.*This rep goes to/]]) {
      await choose.selectOption(coverage);
      if (coverage === 'cover-2') await click('Read CB-S and check SAM inside');
      await click('Run in 3D');
      await check(coverage, /first key/, cue);
    }
    await page.goto(url+'#play/inside-zone@1');
    await page.reload();
    const dialog = page.getByRole('dialog', {name:'Play rehearsal'});
    const option = name => dialog.getByRole('button', {name,exact:true});
    await option('C to MIKE').waitFor();
    assert.equal(await dialog.locator('canvas[data-figures="blender"]').count(), 0);
    for (const name of ['C to MIKE', 'LT to WILL', 'Leave DE-W unblocked by design']) await option(name).click();
    await option('3D').click();
    await check('zone-right', /right guard/, /called handoff.*hand the ball to the RB/i);
    await click('Mirror drawing');
    await page.setViewportSize({width:390,height:844});
    await click('Run in 3D');
    await check('zone-left', /left guard/, /called handoff.*hand the ball to the RB/i);
    assert.deepEqual(faults, []);
    console.log('PASS offline only, no console or page errors');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
