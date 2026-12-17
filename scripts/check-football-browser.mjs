// Run from the repository root with CC_CHROME_PATH and CC_PLAYWRIGHT_ROOT set.
// firebase emulators:exec --only auth,firestore --project demo-coach-core "node scripts/check-football-browser.mjs"
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { app, emulators, server } from './v4-emulator.mjs';
import { approveDemoCoach } from './demo-coach.mjs';

const root = resolve(process.env.CC_PLAYWRIGHT_ROOT ?? '.');
const { chromium } = createRequire(resolve(root, 'package.json'))('playwright-core');
const output = resolve(process.env.CC_BROWSER_OUTPUT ?? 'artifacts/football-browser');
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
  context.on('page', tab => tab.on('pageerror', () => faults++));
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
    await button('Save play').click();
    const saved = page.locator('.pb4-context').getByText('Revision ' + revision, { exact: true });
    await saved.waitFor();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await nav(/Smart Playbook$/);
    await button('Open Smash').click();
    await saved.waitFor();
    assert.deepEqual(await routes(), before);
    assert.deepEqual(await routes(paper), before);
  };

  stage = 'synthetic coach';
  const email = 'film-' + randomUUID().slice(0, 8) + '@example.test';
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
  await input('Formation').selectOption('doubles');
  await input('Start from').selectOption('smash');
  await button('New play').click();
  await button('Save play').waitFor();

  stage = 'Doubles Smash';
  const original = await routes();
  assert.equal(original.length, 4);
  assert.match(await card(), /Quarterback read/i);
  assert.match(await card(), /hitch/i);
  assert.match(await card(), /corner/i);
  await page.getByText('Team created successfully!', { exact: true }).waitFor({ state: 'hidden' });
  await capture('smash', true);
  console.log('PASS unchanged Doubles Smash and print geometry');

  for (const label of ['X', 'H', 'Y', 'Z']) {
    stage = 'route edit ' + label;
    await desk.locator('[data-testid="offense-player"][aria-label^="' + label + ',"]').press('Enter');
    await input('Route').selectOption('go');
    assert.equal(await input('Route').inputValue(), 'go');
    assert.match(await card(), /QB review required/i);
    if (label === 'X') {
      await button('Undo').click();
      assert.deepEqual(await routes(), original);
      assert.match(await card(), /Quarterback read/i);
      await button('Redo').click();
      assert.match(await card(), /QB review required/i);
    }
  }
  stage = 'four Go routes';
  const go = await routes();
  assert.deepEqual(go.map(([id]) => id), original.map(([id]) => id));
  assert.ok(go.every(([, d], i) => d !== original[i][1]));
  assert.doesNotMatch(await card(), /hitch|corner/i);
  await saveReopen(1);
  assert.match(await card(), /QB review required/i);
  assert.doesNotMatch(await card(), /hitch|corner/i);
  await capture('four-go', true);
  console.log('PASS changed routes, undo, redo, reload and printed review warning');

  stage = 'reviewed progression';
  for (const name of ['Set QB progression', 'Add H to progression', 'Add Z to progression', 'Confirm progression']) {
    await button(name).click();
    if (name === 'Add Z to progression') {
      await page.setViewportSize({ width: 390, height: 844 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await capture('progression-phone');
      await page.setViewportSize({ width: 1440, height: 1040 });
    }
  }
  const progression = /H · Go.*Z · Go/;
  assert.match(await card(), progression);
  await button('Flip').click();
  assert.match(await card(), progression);
  await saveReopen(2);
  assert.match(await card(), progression);
  for (const scope of [paper, desk]) {
    assert.equal(await scope.locator('[data-player="p9"] [data-read-order]').textContent(), '1');
    assert.equal(await scope.locator('[data-player="p11"] [data-read-order]').textContent(), '2');
  }
  assert.doesNotMatch(await card(), /hitch|corner/i);
  await capture('reviewed-flip', true);
  console.log('PASS H then Z retained through mirror and second revision reload');

  const matrix = [];
  for (const flipped of [true, false]) {
    if (!flipped) await button('Flip').click();
    for (const hash of ['left', 'middle', 'right']) {
      stage = 'hash ' + hash + (flipped ? ' flipped' : ' original');
      await input('Ball hash').selectOption(hash);
      const spot = await desk.locator('[data-testid="ball-spot"]').textContent();
      assert.ok(spot.toLowerCase().includes(hash));
      const line = await desk.locator('[data-testid="offense-player"]').evaluateAll(players =>
        players.filter(p => /^p[1-5]$/.test(p.dataset.player)).map(p => ({
          id: p.dataset.player, role: p.querySelector('text').textContent, x: p.transform.baseVal.getItem(0).matrix.e,
        })).sort((a, b) => a.x - b.x));
      assert.deepEqual(line.map(p => p.role), ['LT', 'LG', 'C', 'RG', 'RT']);
      const ids = ['p1', 'p2', 'p3', 'p4', 'p5'];
      assert.deepEqual(line.map(p => p.id), flipped ? ids.reverse() : ids);
      const outside = await desk.locator('[data-testid="offense-player"][data-outside="true"]').count();
      assert.equal(outside, hash === 'middle' ? 0 : 1);
      assert.deepEqual(await routes(), await routes(paper));
      if (!flipped) assert.deepEqual(await routes(), go);
      matrix.push({ hash, flipped, line, outside });
    }
  }
  await writeFile(resolve(output, 'hash-matrix.json'), JSON.stringify(matrix, null, 2));
  console.log('PASS six hash and orientation combinations, double flip and stable line IDs');

  stage = 'weak Inside Zone';
  await button('All plays').click();
  await input('Run side').selectOption('weak');
  await button('Try Inside Zone').click();
  const dialog = page.getByRole('dialog', { name: 'Play rehearsal' });
  await dialog.getByText(/DT-S/).first().waitFor();
  await button('Close rehearsal').click();
  for (const role of ['RT', 'LT']) {
    stage = 'weak side ' + role;
    if (role === 'LT') await button('Flip').click();
    assert.match(await card(), /DT-S/);
    assert.match(await card(), /Unresolved block/i);
    assert.match(await card(), /draft/i);
    const row = paper.locator('tr').filter({ hasText: /Unresolved block/i });
    assert.match(await row.first().textContent(), new RegExp(role));
    for (const scope of [paper, desk]) {
      assert.equal(await scope.locator('[data-player="p5"] [data-open-block]').count(), 1);
      assert.equal(await scope.locator('[data-unblocked="DT-S"]').count(), 1);
    }
    if (role === 'LT') {
      await page.setViewportSize({ width: 390, height: 844 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await capture('weak-flip-phone');
      await page.setViewportSize({ width: 1440, height: 1040 });
    }
    await capture('weak-' + role.toLowerCase(), true);
  }
  console.log('PASS free DT-S and unresolved tackle on both weak-side cards');
  for (const origin of emulators) assert.ok(contacted.has(origin));
  assert.equal(faults, 0);
  console.log('PASS only loopback origins and no page errors');
} catch (error) {
  // Never echo form values, assertion payloads or network URLs to the console.
  const line = error.stack?.match(/check-football-browser\.mjs:(\d+)/)?.[1];
  console.error('Football check failed at', stage, 'line', line ?? '?', 'page or network faults', faults);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
}
