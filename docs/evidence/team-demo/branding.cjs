// Offline, disposable Chrome contexts. No participant session or saved study files.
// node docs/evidence/team-demo/branding.cjs   (optional command-line arguments select widths)
// --probe exercises navigation on the earlier unbranded builds without writing files.
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs');
const { chromium } = require(require.resolve('playwright-core', { paths: [process.env.CC_PLAYWRIGHT_ROOT || process.cwd()] }));
const axe = require('axe-core');
const probe = process.argv.includes('--probe');
const builds = resolve(process.env.CC_LIVE_OUTPUT);
const out = resolve(builds, 'audit');
const sizes = { 320:568, 375:667, 390:844, 768:1024, 1024:768, 1440:960 };
const widths = process.argv.slice(2).filter(x => x !== '--probe').map(Number);
if (!widths.length) widths.push(...Object.keys(sizes).map(Number));
if (!widths.every(n => Object.hasOwn(sizes,n))) throw Error('Use widths 320, 375, 390, 768, 1024 or 1440.');
const report = { synthetic:true, widths, tags:['wcag2a','wcag2aa','wcag21a','wcag21aa'], scans:[], faults:[] };
if (!probe) fs.mkdirSync(out, {recursive:true});

async function capture(p, screen) {
  const {width,height} = p.viewportSize(), name = width+'-'+screen;
  await p.mouse.move(1,1);
  await p.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));
    window.scrollTo(0,0);
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  const checks = await p.evaluate(() => {
    // Check the rendered header, not the document body's offscreen content or form copy.
    const header = document.querySelector('.hub-side, .study-page > header') || document.querySelector('header');
    const brand = /coach\s*core\s*ai\b/i, byline = /presented\s*by\s*digital\s*blueprint\s*ai\b/i;
    const segments = [];
    const nodes = document.createTreeWalker(header || document.body,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT);
    while (nodes.nextNode()) {
      const el = nodes.currentNode, text = el.nodeType === Node.TEXT_NODE;
      const parent = text ? el.parentElement : el;
      const value = text ? el.nodeValue.trim() : el.tagName === 'IMG' && el.naturalWidth ? el.alt : '';
      if (!value || !parent || parent.closest('noscript,script,style,option,title')) continue;
      if (!parent.checkVisibility({opacityProperty:true,visibilityProperty:true})) continue;
      if (parseFloat(getComputedStyle(parent).fontSize) < 6 && text) continue;
      const range = document.createRange();
      range.selectNodeContents(el);
      const r = text ? range.getBoundingClientRect() : el.getBoundingClientRect();
      if (r.height < 5 || r.width < 2 || r.left < -1 || r.right > innerWidth+1 || r.top < -1 || r.bottom > innerHeight+1) continue;
      segments.push(value);
    }
    const rendered = segments.join(' ').replace(/\s+/g,' ');
    return {
      interLoaded:[...document.fonts].some(f=>f.family==='Inter'&&f.status==='loaded'),
      title:document.title, productInTitle:brand.test(document.title), productVisible:brand.test(rendered),
      presenterVisible:byline.test(rendered), overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),
      headerHeight:header ? Math.round(header.getBoundingClientRect().height) : 0,
      brokenImages:[...document.images].filter(i => i.complete && !i.naturalWidth && i.clientHeight > 0).length,
    };
  });
  if (!probe) await p.screenshot({path:resolve(out,name+'.png'), animations:'disabled'});
  const violations = await p.evaluate(async tags => {
    const result = await window.axe.run(document, {runOnly:{type:'tag',values:tags}});
    return result.violations.map(v => ({id:v.id, nodes:v.nodes.map(n => ({target:n.target, why:n.failureSummary?.slice(0,300)}))}));
  },report.tags);
  const issues = ['productInTitle','productVisible','presenterVisible','interLoaded'].filter(k => !checks[k]);
  if (checks.overflow > 1) issues.push('horizontal overflow '+checks.overflow);
  if (checks.brokenImages) issues.push('broken images');
  issues.push(...violations.map(v => v.id));
  report.scans.push({name,width,height,...checks,violations,issues});
  if (issues.length && !probe) console.log('REVIEW', name, issues.join(', '));
}

async function run(browser,width,build) {
  const pilot=build==='First-Use';
  const p = await browser.newPage({offline:true,reducedMotion:'reduce',viewport:{width,height:sizes[width]}});
  p.setDefaultTimeout(9500);
  p.on('pageerror',e => report.faults.push({width,build,error:e.message.slice(0,160)}));
  p.on('request',r => { if (/^https?:/.test(r.url())) report.faults.push({width,build,error:'outbound request'}); });
  const click=name=>p.getByRole('button',{name,exact:true}).click();
  const pick=(name,v)=>p.locator('input[name="'+name+'"][value="'+v+'"]').check();
  try {
    await p.goto(pathToFileURL(resolve(builds,'Coach-Core-'+build+'.html')).href);
    await p.addScriptTag({content:axe.source});
    if (!pilot) {
      await p.getByLabel('Demo role').waitFor();
      if(!probe){await capture(p,'coach-home');await click('Film room');}
      await capture(p,'coach-film');
      for (const key of ['Playbook','Practice','Roster']) {
        await p.locator('nav').getByRole('button',{name:key,exact:true}).click();
        await capture(p,'coach-'+key.toLowerCase());
      }
      for (const role of ['Player','Parent','Coordinator','Assistant','Manager','Owner','Reviewer','Operator']) {
        await p.getByLabel('Demo role').selectOption(role);
        await capture(p,role.toLowerCase());
      }
    } else {
      await p.locator('input[name="role"]').first().waitFor();
      await capture(p,'pilot-setup');
      await click('Review saved results');
      await capture(p,'pilot-review');
      await click('Back to setup');
      for (const role of ['Coach','Player','Parent']) {
        const base='pilot-'+role.toLowerCase();
        if (role!=='Coach') {
          await p.reload();
          await p.addScriptTag({content:axe.source});
        }
        await pick('role',role);
        if (role!=='Coach') await capture(p,base+'-setup');
        await click('Continue');
        await capture(p,base+'-prompt');
        await click('I agree to begin');
        await p.locator('#coach-content').waitFor();
        await capture(p,base+'-task');
        await click('End task');
        await capture(p,base+'-rating');
        if (role!=='Coach') {
          // Simulate an incomplete attempt. No downloads or transfers.
          await pick('finish',1); await pick('help',0);
          if (role==='Parent') { await pick('plan',3); await pick('ride',2); }
          await p.locator('.scale label').nth(4).click();
          await click('Continue');
          await p.getByText('Save results',{exact:true}).waitFor();
          await capture(p,base+'-done');
        }
      }
    }
    console.log('Checked',width,build);
  } catch (err) {
    const error = err.message.split('\n').slice(0,4).join(' ').slice(0,230);
    report.faults.push({width,build,error});
    console.error('ERROR',width,build,error);
  } finally {await p.close();}
}

(async () => {
  const browser = await chromium.launch({headless:true,executablePath:process.env.CC_CHROME_PATH ||
    resolve(process.env.ProgramFiles || 'C:/Program Files','Google/Chrome/Application/chrome.exe'),args:['--disable-background-networking']});
  report.browser = browser.version();
  try {
    for(const width of widths) await Promise.all(['Team','First-Use'].map(build=>run(browser,width,build)));
  } finally {await browser.close();}
  report.scans.sort((a,b)=>a.width-b.width||a.name.localeCompare(b.name));
  const problems = report.scans.filter(s=>s.issues.length);
  const countOK = report.scans.length===widths.length*(probe?27:28);
  console.log(report.scans.length,'scans,',problems.length,'screens flagged,',report.faults.length,'faults');
  if (!probe) fs.writeFileSync(resolve(out,'results.json'),JSON.stringify(report,null,2)+'\n');
  if (!countOK || report.faults.length || problems.length) process.exitCode=1;
})().catch(err=>{console.error(err.message.slice(0,420));process.exitCode=1;});
