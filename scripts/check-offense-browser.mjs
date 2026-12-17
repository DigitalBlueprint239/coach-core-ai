// Run from the repository root with CC_CHROME_PATH and CC_PLAYWRIGHT_ROOT set.
// firebase emulators:exec --only auth,firestore --project demo-coach-core "node scripts/check-offense-browser.mjs"
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { app, emulators, server } from './v4-emulator.mjs';
import { approveDemoCoach } from './demo-coach.mjs';

const root = resolve(process.env.CC_PLAYWRIGHT_ROOT ?? '.');
const { chromium } = createRequire(resolve(root, 'package.json'))('playwright-core');
const output = resolve(process.env.CC_BROWSER_OUTPUT ?? 'artifacts/offense-browser');
await mkdir(output, { recursive: true });
const contacted = new Set();
let browser, faults = 0, stage = 'loopback setup';
try {
  await server.listen();
  browser = await chromium.launch({
    headless: true, executablePath: process.env.CC_CHROME_PATH,
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  });
  console.log('Chrome', browser.version(), 'Node', process.version, 'Synthetic Auth + Firestore');
  const context = await browser.newContext({ viewport: { width: 1440, height: 1040 }, serviceWorkers: 'block' });
  await context.route('**/*', route => {
    const origin = new URL(route.request().url()).origin;
    if (origin === app || emulators.includes(origin)) {
      contacted.add(origin);
      return route.continue();
    }
    faults++;
    return route.abort();
  });
  context.on('page', tab => {
    tab.on('pageerror', () => faults++);
    tab.on('console', message => {
      if (message.type()==='error' && message.text().includes('same key')) faults++;
    });
  });
  context.setDefaultTimeout(15000);
  const page = await context.newPage();
  const button = name => page.getByRole('button', { name, exact: true });
  const input = name => page.getByLabel(name, { exact: true });
  const nav = name => page.getByRole('navigation').getByRole('button', { name }).click();
  const desk = page.locator('.pb2-desk');
  const paper = page.locator('.pb4-print');
  const card = async () => (await paper.textContent()).replace(/\s+/g, ' ');
  const routes = (scope = desk) => scope.locator('[data-testid="route"]').evaluateAll(paths =>
    paths.map(p => [p.getAttribute('data-player'), p.getAttribute('d')]).sort());
  const capture = async (file, pdf = false) => {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: resolve(output, file + '.png'), fullPage: true, animations: 'disabled' });
    if (!pdf) return;
    await page.emulateMedia({ media: 'print' });
    await paper.waitFor();
    assert.equal(await page.locator('.pb4-toolbar').isVisible(), false);
    assert.deepEqual(await routes(paper), await routes());
    await paper.screenshot({ path: resolve(output, file + '-print.png'), animations: 'disabled' });
    const bytes = await page.pdf({ format: 'Letter', path: resolve(output, file + '.pdf') });
    const pages = bytes.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length ?? 0;
    assert.equal(pages, 1);
    console.log(file, 'Letter pages', pages);
    await page.emulateMedia({ media: 'screen' });
  };
  const saveReopen = async revision => {
    const before = await routes();
    const name = await input('Play name').inputValue();
    await button('Save play').click();
    const saved = page.locator('.pb4-context').getByText('Revision ' + revision, { exact: true });
    await saved.waitFor();
    const printText = await card();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await nav(/Smart Playbook$/);
    await button('Open ' + name).click();
    await saved.waitFor();
    assert.equal(await input('Play name').inputValue(), name);
    assert.deepEqual(await routes(), before);
    assert.deepEqual(await routes(paper), before);
    assert.equal(await card(), printText);
  };
  const panel = async (name, control) => {
    if (!await control.isVisible()) await button(name).click();
    await control.waitFor();
  };
  const phone = async name => {
    await page.setViewportSize({width: 390, height: 844});
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await capture(name);
    await page.setViewportSize({width: 1440, height: 1040});
  };
  const row = async role => {
    // Print-only markup is hidden on screen, so match exact cell text directly.
    const match = paper.locator('tbody tr').filter({ has: page.locator('th').filter({ hasText: new RegExp('^' + role + '$') }) });
    return (await match.locator('td').textContent()).trim();
  };
  const checkPass = async mirrored => {
    const text = await card();
    assert.match(text, /Cover 2 → Cover 3/i);
    assert.match(text, /Unaccounted for · SAM/i);
    assert.match(text, mirrored ? /Half slide left/i : /Half slide right/i);
    assert.match(text, mirrored ? /If SAM comes free, check Z · Slant · left/i : /If SAM comes free, check Z · Slant · right/i);
    assert.doesNotMatch(text, /QB review required|Protection needs review|Protection still open/i);
    assert.match(await row('H'), /^Flat\b/i);
    assert.match(await row('Z'), /^Slant\b/i);
    assert.match(await row('C'), mirrored ? /left A/i : /right A/i);
    assert.match(await row('RB'), mirrored ? /scan right/i : /scan left/i);
    assert.match(await row(mirrored ? 'RT' : 'LT'), /Man · DE-W/i);
    for (const area of [paper, desk]) {
      assert.equal(await area.locator('[data-rusher="SAM"]').count(), 1);
      assert.equal(await area.locator('[data-rusher]').count(), 1);
    }
    assert.deepEqual(await routes(), await routes(paper));
  };
  const checkClimb = async mirrored => {
    assert.equal((await routes()).length, 0);
    const guard = mirrored ? 'LG' : 'RG';
    assert.match(await row('C'), new RegExp('Combo DT-S with ' + guard + ' → MIKE'));
    assert.match(await row(guard), /Hold DT-S · C to MIKE/);
    assert.match(await card(), /WILL is in the box and has no assigned blocker/);
    assert.doesNotMatch(await card(), /Half slide|Unaccounted for · SAM|If SAM comes free|Slant-flat/i);
    assert.equal(await paper.locator('[data-rusher]').count(), 0);
  };

  stage = 'synthetic coach';
  const email = 'offense-' + randomUUID().slice(0, 8) + '@example.test';
  await page.goto(app, { waitUntil: 'domcontentloaded' });
  await button('Close onboarding').click();
  await button('Create account').click();
  await input('Email').fill(email);
  await input('Password').fill(randomUUID());
  await button('Create account').click();
  await nav(/Teams$/);
  await approveDemoCoach(email);
  await button('Create Team').click();
  await input('Team Name').fill('Harbor Falcons');
  await page.locator('form').getByRole('button', { name: 'Create Team' }).click();
  await button('Archive team').waitFor();
  await nav(/Smart Playbook$/);
  stage = 'library search and coaching evidence';
  const library = page.getByRole('dialog', { name: 'Football library' });
  const study = name => library.getByRole('button', { name });
  const libraryShot = file => library.screenshot({path:resolve(output,file + '.png'),animations:'disabled'});
  await button('Football library').click();
  const search = library.getByRole('searchbox', { name: 'Search coaching cards' });
  await search.fill('mesh');
  await library.getByLabel('Topic').selectOption({label:'Passing'});
  const mesh = study(/Mesh crossing order/);
  await mesh.click();
  assert.equal(await mesh.getAttribute('aria-expanded'), 'true');
  await library.getByText('Coaching cue', {exact:true}).waitFor();
  // Inspect the link locally. The browser trial must never contact a third-party source.
  const source = library.getByRole('list', {name:'Sources'}).getByRole('link', {name:/Jake Brown/});
  assert.match(await source.getAttribute('href'), /^https:\/\/www\.glazierclinics\.com\//);
  assert.equal(await source.getAttribute('referrerpolicy'), 'no-referrer');
  await libraryShot('football-library-source');
  console.log('PASS Mesh search, Passing topic, expanded coaching cue and attributed source link');

  stage = 'situational trends';
  await library.getByRole('tab', {name:'Situational trends'}).click();
  const table = library.getByRole('table', {name:'Results by play type'});
  await table.waitFor();
  const baseline = await table.innerText();
  const trial = [];
  for (const [label, preferred] of [['Season','2024'],['Down','2'],['Distance','6-10'],['Field position','midfield']]) {
    const filter = library.getByRole('combobox', {name:label,exact:true});
    const choice = await filter.evaluate((select, target) => {
      const options = [...select.options].filter(o => !o.disabled && !o.selected && o.value);
      return (options.find(o => o.value === target) ?? options[0])?.value;
    }, preferred);
    assert.ok(choice, 'Expected a second choice for ' + label);
    await filter.selectOption(choice);
    assert.equal(await filter.inputValue(), choice);
    trial.push(label + ' ' + choice);
  }
  const results = await table.innerText();
  assert.notEqual(results, baseline);
  assert.match(results, /Dropback\s+1,999\s+32.1%/);
  assert.match(results, /Run\s+875\s+19.2%/);
  await libraryShot('situational-trends');
  await library.getByLabel('Down', {exact:true}).selectOption('1');
  await library.getByLabel('Distance', {exact:true}).selectOption('1-2');
  await library.getByText(/No matching plays/).waitFor();
  assert.equal(await table.count(), 0);
  await library.getByRole('tab', {name:'Coaching cards'}).click();
  assert.equal(await search.inputValue(), 'mesh');
  await study('Close football library').click();
  console.log('PASS changed play-type results and retained card search', trial.join(', '));

  await input('Formation').selectOption('doubles');
  stage = 'staff Slant-flat';
  await input('Start from').selectOption('staff:slant-flat');
  await button('New play').click();
  await button('Save play').waitFor();
  await input('Defense shown').selectOption('cover-2');
  const original = await routes();
  assert.equal(original.length, 4);
  await page.getByText('Team created successfully!', { exact: true }).waitFor({ state: 'hidden' });
  await panel('Protection', input('Protection call'));
  await input('Protection call').selectOption('half-slide');
  await input('Slide direction').selectOption('right');
  await button('Apply protection').click();
  assert.match(await card(), /Half slide right/i);
  assert.deepEqual(await routes(), original);
  await capture('half-slide');
  console.log('PASS installed Slant-flat plus half slide right with unchanged receiver routes');

  stage = 'pressure, rotation and hot';
  await panel('Defense', input('Post-snap coverage'));
  await input('Post-snap coverage').selectOption('cover-3');
  await button('Rush SAM').click();
  assert.match(await card(), /Unaccounted for · SAM/i);
  assert.doesNotMatch(await card(), /If SAM comes free/i);
  await input('Hot receiver').selectOption('p11');
  await button('Set hot answer').click();
  await checkPass(false);
  await phone('slant-hot-phone');
  console.log('PASS Cover 2 to Cover 3, SAM unaccounted for and coach-selected Z hot');

  stage = 'pass revision 1';
  await saveReopen(1);
  await checkPass(false);
  await capture('slant-hot-right', true);
  await button('Flip').click();
  await checkPass(true);
  assert.notDeepEqual(await routes(), original);
  await button('Undo').click();
  await checkPass(false);
  assert.deepEqual(await routes(), original);
  await button('Redo').click();
  await checkPass(true);
  stage = 'pass revision 2';
  await saveReopen(2);
  await checkPass(true);
  await capture('slant-hot-left', true);
  console.log('PASS half slide, hot target, route geometry and printed jobs after flip, undo, redo and two reloads');

  stage = 'mirrored editor library references';
  const beforeLibrary = await routes();
  await button('Football library').click();
  const refs = library.getByRole('group', {name:'Play references'});
  await refs.getByRole('button', {name:'Cover 2',exact:true}).waitFor();
  const slide = refs.getByRole('button', {name:'Half slide',exact:true});
  await slide.click();
  await study(/Half-slide at the center/).waitFor();
  await refs.getByRole('button', {name:'Cover 3 rotation',exact:true}).click();
  assert.equal(await slide.getAttribute('aria-pressed'), 'false');
  await study(/Cover 3 from a rotating shell/).click();
  await libraryShot('football-library-editor');
  await study('Close football library').click();
  assert.deepEqual(await routes(), beforeLibrary);
  await checkPass(true);
  console.log('PASS editor references match half slide and Cover 2 to Cover 3 rotation without changing the flipped play');

  stage = 'strong Inside Zone';
  await button('All plays').click();
  await input('Run side').selectOption('strong');
  await button('Try Inside Zone').click();
  await page.getByRole('dialog', { name: 'Play rehearsal' }).waitFor();
  await button('Close rehearsal').click();
  await panel('Climbs', input('Release from DT-S'));
  assert.doesNotMatch(await row('C'), /→ MIKE/);
  await input('Release from DT-S').selectOption('p3');
  await input('Linebacker for DT-S').selectOption('d6');
  await button('Set climb for DT-S').click();
  await checkClimb(false);
  await phone('inside-zone-climb-phone');
  await capture('inside-zone-climb-right', true);
  console.log('PASS center releases toward MIKE while right guard holds DT-S');

  stage = 'saved mirrored climb';
  await button('Flip').click();
  await checkClimb(true);
  await saveReopen(1);
  await checkClimb(true);
  await panel('Climbs', input('Release from DT-S'));
  assert.equal(await input('Release from DT-S').inputValue(), 'p3');
  assert.equal(await input('Linebacker for DT-S').inputValue(), 'd6');
  await capture('inside-zone-climb-left', true);
  console.log('PASS mirrored climb retains center and MIKE through save, reload and paper with LG holding DT-S');
  stage = 'second-level motion';
  await input('Playback position').fill('1.15');
  await desk.locator('[data-football]').waitFor();
  assert.equal(await paper.locator('[data-football]').count(),0);
  await button('Back to editing').click();
  await button('Rehearse').click();
  const dialog = page.getByRole('dialog', {name:'Play rehearsal'});
  await button('Inspect climb').click();
  await dialog.locator('canvas[data-figures="blender"][data-joints="17"]').waitFor({timeout:30000});
  await dialog.locator('.ccr-loading').waitFor({state:'detached'});
  assert.equal(await dialog.locator('.ccr-stage').getAttribute('data-selected'),'p3');
  assert.equal(await input('Camera angle').inputValue(),'line');
  assert.equal(await button('Inspect climb').getAttribute('aria-pressed'),'true');
  assert.equal(await button('Inspect line').getAttribute('aria-pressed'),'false');
  const detail = dialog.locator('canvas[data-detail="ready"][data-close-players]:not([data-close-players="0"])');
  await detail.waitFor({timeout:30000});
  assert.equal(await detail.getAttribute('data-finger-controls'),'10');
  const near = Number(await detail.getAttribute('data-close-players'));
  assert.ok(near > 0 && near <= 5);
  console.log('PASS detailed players in real 3D line camera', near);
  await dialog.screenshot({path:resolve(output,'climb-studio.png'),animations:'disabled'});
  console.log('PASS 2D exchange and 3D climb use the saved center and line camera');
  stage = 'player close-up';
  await dialog.locator('.ccr-roles').getByRole('button', {name:'QB',exact:true}).click();
  await input('Camera angle').selectOption('player');
  await input('Rehearsal time').fill('0.3');
  await dialog.locator('.ccr-stage[data-selected="p6"][data-time="0.3"]').waitFor();
  await detail.waitFor();
  await button('Step forward one frame').click();
  await page.waitForFunction(() => Number(document.querySelector('.ccr-stage')?.dataset.time) > .33);
  await dialog.screenshot({path:resolve(output,'qb-studio.png'),animations:'disabled'});
  console.log('PASS selected QB and frame step on saved mirrored rep');
  for (const origin of emulators) assert.ok(contacted.has(origin));
  assert.equal(faults, 0);
  console.log('PASS only loopback origins and no page errors');
} catch (error) {
  // Never echo form values, assertion payloads or network URLs to the console.
  const line = error.stack?.match(/check-offense-browser\.mjs:(\d+)/)?.[1];
  console.error('Offense check failed at', stage, 'line', line ?? '?', 'page or network faults', faults);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
}
