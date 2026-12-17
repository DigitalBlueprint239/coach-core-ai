// Browser proof of the file artifact. Failure injection is scoped to one in-memory test document.
const { chromium } = require(require.resolve('playwright-core', { paths: [process.env.CC_PLAYWRIGHT_ROOT || process.cwd()] }));
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const film = process.argv.includes('--film');
const motion = film || process.argv.includes('--motion');
const html = resolve(process.env.CC_LIVE_OUTPUT || '../../outputs', film ? 'Coach-Core-Film.html' : motion ? 'Coach-Core-Motion.html' : 'Coach-Core-Live.html');
const dest = resolve(process.env.CC_BROWSER_OUTPUT || (film ? '../film/browser' : motion ? '../phase5/browser' : '../phase4/browser'), 'live');
const file = name => resolve(dest, name);
const ready = 'canvas[data-figures="blender"][data-joints="17"][data-finger-controls="10"][data-detail="ready"]:not([data-close-players="0"])';
fs.mkdirSync(dest, { recursive: true });

async function check(browser) {
  const faults = [];
  const page = await browser.newPage({ offline: true, reducedMotion: 'reduce', viewport:{width:1440,height:1000} });
  page.on('pageerror', e => { console.error(e.message.slice(0,180)); faults.push('page'); });
  page.on('request', r => { if (/^https?:/.test(r.url())) faults.push('network'); });
  page.on('console', e => {
    if (e.type()==='error') { console.error(e.text().slice(0,160)); faults.push('console'); }
  });
  const result = { chrome:browser.version(), views:{}, axe:{}, faults };
  const role = name => page.getByRole('button',{name,exact:true});
  const select = name => page.getByLabel(name,{exact:true});
  const stage = page.locator('.ccr-stage');
  const save = async name => {
    const canvas = page.locator(ready);
    await canvas.waitFor({timeout:35000});
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const near = Number(await canvas.getAttribute('data-close-players'));
    assert.ok(near > 0 && near <= 5, name);
    result.views[name] = {near, camera: await select('Camera angle').inputValue(),
      selected: await stage.getAttribute('data-selected'), time: Number(await stage.getAttribute('data-time'))};
    await page.screenshot({path:file(name+'.png'), animations:'disabled'});
    console.log('PASS',name,JSON.stringify(result.views[name]));
  };
  await page.goto(pathToFileURL(html).href);
  await save('quarterback');
  await page.addScriptTag({content:require('axe-core').source});
  const scan = async name => {
    const values = await page.evaluate(async () => (await window.axe.run(document, {
      runOnly: ['wcag2a','wcag2aa','wcag21a','wcag21aa'],
    })).violations.map(v => [v.id,v.nodes.map(n=>n.target)]));
    console.log('Accessibility',name,JSON.stringify(values).slice(0,300));
    result.axe[name] = values;
  };
  await scan('quarterback');
  await role('Presentation mode').click();
  await save('full');
  await stage.screenshot({path:file('field.png')});
  await role('Show coaching panel').click();
  await role('Restart at snap').click();
  await role('Play rehearsal').click();
  await page.waitForFunction(() => {
    const slider = document.querySelector('input[aria-label="Rehearsal time"]');
    return Number(slider.value) === Number(slider.max);
  },null,{timeout:45000});
  await save('complete');
  await role('Choose rep').click();
  await scan('menu');
  await page.screenshot({path:file('menu.png')});
  const views = [['Handoff','handoff'],['Right guard','guard'],['Receiver','receiver'],['Footwork','footwork']];
  if (motion) views.push(['Center release','climb']);
  if (film) views.push(['Open stride','stride']);
  for (const [button, name] of views) {
    await page.getByRole('button',{name:new RegExp('^'+button)}).click();
    await save(name);
    if(film && ['handoff','guard','receiver','stride'].includes(name)) {
      const ref = page.getByRole('region',{name:'Film reference'});
      const link = await ref.getByRole('link').getAttribute('href');
      assert.ok(link.includes(({handoff:'947000',guard:'939802',receiver:'of_TE_',stride:'of_WR_'})[name]));
      const marker = ref.getByRole('button');
      const title = await marker.innerText();
      const progress = ref.locator('svg[viewBox="0 0 280 56"] circle');
      const x = await progress.getAttribute('cx');
      await marker.click();
      const after = Number(await stage.getAttribute('data-time'));
      assert.ok(title.includes(after.toFixed(2)),title);
      assert.notEqual(x,await progress.getAttribute('cx'));
      await save(name+'-reference');
      if(name==='handoff'){
        await scan('reference');
        await select('Rehearsal time').fill('0.77');
      }
    }
    if (motion && name==='footwork') {
      const canvas = page.locator(ready);
      await page.locator('canvas[aria-description*="Simulated weight shift"]').waitFor();
      const start = Number(await stage.getAttribute('data-time'));
      await role('Next plant').click();
      const plant = Number(await stage.getAttribute('data-time'));
      assert.ok(plant>start);
      await role('Previous plant').click();
      assert.ok(Number(await stage.getAttribute('data-time'))<plant);
      await role('Next plant').click();
      assert.equal(Number(await stage.getAttribute('data-time')),plant);
      await save('landing');
      assert.match(await canvas.getAttribute('aria-description'),/planted/);
      await page.setViewportSize({width:390,height:844});
      await save('plant-phone');
      await page.setViewportSize({width:1440,height:1000});
    }
    if (motion && name==='climb') {
      if(film) assert.equal(await page.getByRole('region',{name:'Film reference'}).count(),0);
      assert.equal(await role('Illustrative fit').getAttribute('aria-pressed'),'true');
      const before = await stage.getAttribute('data-time');
      await role('Illustrative fit').click();
      assert.equal(await role('Illustrative fit').getAttribute('aria-pressed'),'false');
      await save('held');
      assert.equal(await stage.getAttribute('data-time'),before);
    }
    if (name==='handoff') {
      const glove = page.locator(ready);
      for(let step=0;step<7;step++) await glove.press('=');
      await save('grip');
      await stage.screenshot({path:file('gloves.png')});
      await glove.press('Home');
    }
    await role('Choose rep').click();
  }
  await role('Flip play').click();
  assert.equal(await role('Flip play').getAttribute('aria-pressed'),'true');
  await page.getByRole('button',{name:/^Left guard/}).click();
  await save('flipped');
  assert.equal(await page.locator('.ccr-roles button[aria-pressed=true]').textContent(),'LG');
  await page.locator('.ccr-roles button',{hasText:'QB'}).click();
  if(motion) await select('Camera angle').selectOption('player');
  await select('Rehearsal time').fill('0.3');
  await page.setViewportSize({width:390,height:844});
  await save('phone');
  assert.ok(await page.locator('dialog').evaluate(d => d.scrollWidth <= d.clientWidth + 1));
  await scan('phone');
  await page.close();

  // Fulfill every request in Playwright. Never start a server or contact a remote origin.
  const source = fs.readFileSync(html,'utf8');
  const mesh = fs.readFileSync('src/features/playbook2/v4/scene/athlete-detail.glb');
  const payload = mesh.toString('base64');
  const start = source.indexOf(payload);
  const prefix = source.lastIndexOf('data:',start);
  assert.ok(start > 0 && prefix > 0 && start - prefix < 100);
  const mock = (source.slice(0,prefix) + '/detail.glb' + source.slice(start+payload.length))
    .replace("default-src 'none';","default-src 'none'; connect-src 'self';");
  const app = 'http://127.0.0.1:43121/';
  let attempts=0;
  const tab = await browser.newPage({reducedMotion:'reduce'});
  tab.on('pageerror', () => faults.push('failure path'));
  await tab.route('**/*',r => {
    const url = r.request().url();
    if (url===app) return r.fulfill({body:mock,contentType:'text/html'});
    if (url===app+'detail.glb') return ++attempts===1 ? r.fulfill({status:503,body:''}) :
      r.fulfill({status:200,body:mesh,contentType:'model/gltf-binary'});
    if (!url.endsWith('/favicon.ico')) faults.push('unexpected request');
    return r.abort();
  });
  await tab.goto(app);
  const fallback = tab.locator('canvas[data-detail="fallback"][data-figures="blender"][data-joints="17"][data-close-players="0"]');
  await fallback.waitFor();
  await tab.getByRole('button',{name:'Step forward one frame'}).click();
  await tab.waitForFunction(()=>Number(document.querySelector('.ccr-stage').dataset.time)>.33);
  await fallback.waitFor();
  await tab.screenshot({path:file('fallback.png')});
  assert.equal(attempts,1);
  await tab.getByLabel('Camera angle').selectOption('exchange');
  await tab.locator(ready).waitFor();
  assert.equal(attempts,2);
  result.recoveredOnAttempt=attempts;
  await tab.close();
  assert.deepEqual(faults,[]);
  fs.writeFileSync(file('checks.json'),JSON.stringify(result,null,2)+'\n');
  assert.deepEqual(Object.values(result.axe).flat(),[]);
  console.log('PASS playback, mirror, phone width, 503 then recovery with no page faults or outbound requests');
}
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CC_CHROME_PATH, headless:true,
    args:['--disable-background-networking','--enable-unsafe-swiftshader']});
  try { await check(browser); } finally { await browser.close(); }
})().catch(e => {console.error(e.stack?.slice(0,950)); process.exitCode=1;});
