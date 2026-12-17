const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require(require.resolve('playwright-core', {
  paths: [path.resolve(process.env.CC_PLAYWRIGHT_ROOT || '../browser')],
}));
const dir = path.resolve(process.env.CC_BROWSER_OUTPUT || '../../outputs');
const evidence = path.resolve(process.env.CC_STUDY_EVIDENCE || path.join(__dirname, 'captures'));
const target = pathToFileURL(path.join(dir, 'Coach-Core-Study.html')).href;
const chrome = process.env.CC_CHROME_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => fs.existsSync(p));
fs.mkdirSync(evidence, { recursive: true });
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: chrome,
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'] });
  try {
    const context = await browser.newContext({ offline: true, viewport: { width: 1440, height: 920 }, serviceWorkers: 'block' });
    const errors = [];
    await context.route('**/*', route => {
      if (route.request().url() === target) return route.continue();
      errors.push('Unexpected request ' + route.request().url().slice(0, 100));
      return route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
    page.on('console', m => { if (m.type() === 'error') { errors.push(m.text()); console.error(m.text().slice(0, 180)); } });
    await page.goto(target);
    const button = name => page.getByRole('button', { name, exact: true });
    const pick = (label, value) => page.getByLabel(label, { exact: true }).selectOption(value);
    const fit = async name => {
      const issues = await page.evaluate(() => [...document.querySelectorAll('html, body, .study, .wrap, .fbl-dialog, .fbl-scroll, .fbt, .picks, .film, .transport')]
        .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1).map(el => el.className || el.tagName));
      assert.deepEqual(issues, [], name + ' horizontal overflow in ' + issues.join(', '));
    };
    const shot = async (name, fullPage = false) => {
      await fit(name);
      await page.screenshot({ path: path.join(evidence, name + '.png'), fullPage, animations: 'disabled' });
    };
    const width = (width, height = 844) => page.setViewportSize({ width, height });
    await button('Football library').waitFor();
    await page.evaluate(() => document.fonts.ready.then(() => Promise.all([...document.images].map(image => image.decode()))));
    const images = await page.locator('img').count();
    assert.ok(images >= 2);
    await shot('desktop', true);
    await button('Football library').click();
    const search = page.getByRole('searchbox');
    await search.fill('mesh');
    await pick('Topic', 'Passing');
    await page.getByRole('button', { name: /Mesh crossing order/ }).click();
    const source = page.getByRole('link', { name: /Jake Brown/ });
    assert.equal(await source.getAttribute('referrerpolicy'), 'no-referrer');
    await shot('cards');
    await page.getByRole('tab', { name: 'Situational trends' }).click();
    const data = page.getByRole('table', { name: 'Results by play type' });
    const initial = await data.innerText();
    await pick('Down', '1');
    await pick('Distance', '6-10');
    assert.notEqual(await data.innerText(), initial);
    await shot('trends');
    await button('College games').click();
    const college = page.getByRole('table', {name:'College outcomes'});
    assert.match(await college.innerText(), /10,227\s+26,020\s+39.3%/);
    await page.getByRole('combobox', { name:'College season', exact:true }).selectOption('2004');
    assert.match(await page.getByRole('region',{name:'College team totals'}).innerText(),/games in 2004/);
    await shot('college');
    await button('NFL plays').click();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    assert.ok(await button('Football library').evaluate(el => el === document.activeElement));
    await page.getByRole('link', { name: 'Start a play study' }).click();
    await button('Play').click();
    const position = page.getByLabel('Playback position');
    await page.waitForFunction(() => Number(document.querySelector('input[aria-label="Playback position"]').value) > 0);
    await button('Pause').click();
    assert.ok(+await position.inputValue() > 0);
    await button('Reset playback').click();
    assert.equal(+await position.inputValue(), 0);
    await page.getByTestId('offense-player').first().click();
    assert.ok(await page.getByLabel('Focus player').inputValue());
    let passLooks = 0;
    for (const id of ['mesh','four-verticals','curl-flat','smash','stick','slant-flat','flood']) {
      await pick('Sample play', id);
      assert.match(await page.locator('.lesson-notes').innerText(), /Coverage key/);
      for (const value of ['0','1','2','3','4']) {
        await pick('Coverage', 'cover-' + value);
        const first = await page.locator('.read-intro').textContent();
        await button('Flip play').click();
        const mirrored = await page.locator('.read-intro').textContent();
        assert.notEqual(first, mirrored, id + ' mirrored read in Cover ' + value);
        assert.match(await page.locator('.field-cap').innerText(), new RegExp('Cover ' + value));
        assert.equal(await page.getByTestId('offense-player').count(), 11);
        await button('Flip play').click();
        assert.equal(await page.locator('.read-intro').textContent(), first);
        passLooks += 2;
      }
      await fit(id);
    }
    await pick('Coverage', 'cover-2');
    await button('Flip play').click();
    assert.match(await page.locator('.field-cap').innerText(), /Trips Left.*Cover 2/is);
    await page.getByText('Reveal coaching cue', { exact: true }).click();
    await shot('field');
    await button('Football library').click();
    await button('Flood').click();
    assert.ok(await page.getByText('Flood on a compressed sideline').isVisible());
    await button('Close football library').click();
    await pick('Sample play', 'inside-zone@1');
    assert.equal(await page.getByLabel('Coverage', { exact: true }).isDisabled(), true);
    await page.locator('.points button').nth(1).click();
    assert.ok(+await position.inputValue() > 0);
    await button('Flip play').click();
    assert.equal(+await position.inputValue(), 0);
    const slider = page.getByLabel('Base image percentage');
    if (images === 3) {
      await button('Base').click();
      assert.equal(await slider.inputValue(), '100');
      await button('Finish').click();
      assert.equal(await slider.inputValue(), '0');
      await button('Split').click();
      await slider.press('ArrowRight');
      assert.equal(await slider.inputValue(), '51');
      await shot('studio');
    }
    await page.goto(target);
    await width(390);
    await shot('phone', true);
    await button('Football library').click();
    await page.getByRole('tab', { name: 'Situational trends' }).click();
    await shot('trends-phone');
    await width(320, 700);
    await fit('narrow trends');
    await button('College games').click();
    await fit('narrow college results');
    await button('Close football library').click();
    await fit('narrow field');
    await width(768, 960);
    await shot('tablet');
    assert.deepEqual(errors, []);
    const summary = { browser: browser.version(), offline: true, browserErrors: errors, samples: 8, passLooks,
      viewportWidths: [320,390,768,1440], studioImages: images, trends: initial };
    fs.writeFileSync(path.join(evidence, 'checks.json'), JSON.stringify(summary, null, 2) + '\n');
    console.log(JSON.stringify(summary));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
