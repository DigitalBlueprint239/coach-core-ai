// Run on an unconfigured production build only. Intercept every URL without serving the build.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const browserRoot = path.resolve(process.env.CC_PLAYWRIGHT_ROOT || '.');
const { chromium } = createRequire(path.join(browserRoot, 'package.json'))('playwright-core');
const build = path.resolve('build');
const output = path.resolve(process.env.CC_BROWSER_OUTPUT || 'artifacts/v4-browser');
fs.mkdirSync(output, { recursive: true });
const label = process.argv[2] || 'default';
assert.match(label, /^[a-z0-9-]+$/);

(async () => {
  const browser = await chromium.launch({
    headless: true, executablePath: process.env.CC_CHROME_PATH,
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'],
  });
  try {
    const context = await browser.newContext({viewport: {width: 360, height: 740}, serviceWorkers: 'block'});
    const origin = 'http://127.0.0.1:45891';
    let errors = 0, outbound = 0;
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) { outbound++; return route.abort(); }
      const p = path.resolve(build, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
      if (!p.startsWith(build + path.sep) || !fs.existsSync(p)) return route.fulfill({status:404});
      return route.fulfill({path: p});
    });
    const page = await context.newPage();
    page.on('pageerror', () => errors++);
    page.on('console', message => { if (message.type() === 'error') errors++; });
    page.setDefaultTimeout(10000);
    await page.goto(origin);
    const heading = page.getByRole('heading', {name:'Team sign-in needs setup'});
    await heading.waitFor();
    const first = await page.locator('body').innerText();
    assert.ok(!/REACT_APP|auth\/|Error:|local-emulator-only|Exception/.test(first));
    assert.equal(await page.locator('input').count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
    await page.screenshot({path: path.join(output, 'startup-' + label + '.png')});
    await Promise.all([page.waitForEvent('load'),page.getByRole('button',{name:'Reload Coach Core'}).click()]);
    await heading.waitFor();
    assert.equal(await page.locator('body').innerText(), first);
    assert.equal(errors, 0); assert.equal(outbound, 0);
    const result = {label, prompt:true, reload:true, noOverflow:true, errors, outbound};
    fs.writeFileSync(path.join(output, 'startup-' + label+'.json'), JSON.stringify(result,null,2));
    console.log(result);
  } finally { await browser.close(); }
})().catch(error => {console.error('Startup probe failed', error.name);process.exitCode=1;});
