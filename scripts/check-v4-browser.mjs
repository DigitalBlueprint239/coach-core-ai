// Run from the repo root using Firebase emulators:exec --only auth,firestore --project demo-coach-core.
// Requires playwright-core (or CC_PLAYWRIGHT_ROOT pointing to its parent project) and CC_CHROME_PATH.
// Vite's plugin only runs in this process. No changes to app configuration or cloud projects.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { app, emulators, server } from './v4-emulator.mjs';
import { approveDemoCoach, demoIdentity } from './demo-coach.mjs';

const browserRoot = resolve(process.env.CC_PLAYWRIGHT_ROOT ?? '.');
const { chromium } = createRequire(resolve(browserRoot, 'package.json'))('playwright-core');
const output = resolve(process.env.CC_BROWSER_OUTPUT ?? 'artifacts/v4-browser');
await mkdir(output, { recursive: true });

let browser;
let page;
const faults = [];
const contacted = new Set();
const desktop = { width: 1440, height: 1040 };
const phone = { width: 390, height: 844 };
const team = 'Harbor Falcons';
const first = 'Doubles Corner';
const second = 'Trips Field Draft';
const ownerEmail = 'coach-' + randomUUID().slice(0, 5) + '@example.test';
const ownerPassword = randomUUID();
const button = name => page.getByRole('button', { name, exact: typeof name === 'string' });
const input = name => page.getByLabel(name, { exact: true });
const draft = name => page.getByRole('region', { name: 'Unsaved play' }).filter({ hasText: name });
const player = label => page.locator('.pb2-desk [data-testid="offense-player"][aria-label^="' + label + ',"]');
const geometry = (container = '.pb2-desk') => page.locator(container + ' [data-testid="route"]').evaluateAll(
  paths => paths.map(p => [p.getAttribute('data-player'), p.getAttribute('d')]).sort(),
);
const screenshot = async (name, size) => {
  await page.setViewportSize(size);
  await page.evaluate(() => document.fonts.ready);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  console.log(name, 'viewport', size.width, 'document', width);
  assert.equal(width, size.width, name + ' should fit the viewport');
  await page.screenshot({ path: resolve(output, name + '.png'), fullPage: name !== 'access-approval', animations: 'disabled' });
};
const signupAndCreate = async (address, password, name) => {
  await button('Create account').click();
  await input('Email').fill(address);
  await input('Password').fill(password);
  await button('Create account').click();
  await page.getByRole('navigation').getByRole('button', { name: /Teams$/ }).click();
  await button('Create Team').click();
  const setup = page.getByRole('dialog', { name: 'Create New Team' });
  await setup.waitFor();
  assert.ok(await input('Team Name').evaluate(field => field === document.activeElement));
  await page.keyboard.press('Escape');
  await setup.waitFor({ state: 'hidden' });
  await button('Create Team').click();
  await input('Team Name').fill(name);
  await page.locator('form').getByRole('button', { name: 'Create Team' }).click();
  await page.getByText(/Verify your email and ask your administrator/).first().waitFor();
  assert.equal(await page.getByText(name, { exact: true }).count(), 0);
  await screenshot('access-approval', phone);
  await page.setViewportSize(desktop);
  await approveDemoCoach(address);
  await page.locator('form').getByRole('button', { name: 'Create Team' }).click();
  await page.getByText(name, { exact: true }).first().waitFor();
  console.log('PASS new user blocked before verified coach claim, then team created');
};
const playbook = async () => {
  await page.getByRole('navigation').getByRole('button', { name: /Smart Playbook$/ }).click();
  await button('New play').waitFor();
};
const returnToLibrary = async () => {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await playbook();
};
const begin = async (name, formation) => {
  await input('Formation').selectOption(formation);
  await button('New play').click();
  await input('Play name').fill(name);
};
const assign = async (label, route) => {
  await player(label).press('Enter');
  await input('Assignment').press('ArrowDown');
  assert.equal(await input('Assignment').inputValue(), 'route');
  await input('Route').pressSequentially(route);
  assert.equal(await input('Route').inputValue(), route);
};

try {
  await server.listen();
  browser = await chromium.launch({
    headless: true, executablePath: process.env.CC_CHROME_PATH,
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  });
  console.log('Chrome', browser.version(), 'Node', process.version, 'Synthetic Auth + Firestore');
  const context = await browser.newContext({ viewport: desktop, serviceWorkers: 'block' });
  await context.route('**/*', route => {
    const origin = new URL(route.request().url()).origin;
    if (origin === app || emulators.includes(origin)) {
      contacted.add(origin);
      return route.continue();
    }
    faults.push('Blocked non-local origin ' + origin + ' (' + route.request().resourceType() + ')');
    return route.abort();
  });
  context.on('page', tab => tab.on('pageerror', e => faults.push(e.name + ' ' + e.message.slice(0, 120))));
  context.setDefaultTimeout(15000);
  page = await context.newPage();
  await page.goto(app, { waitUntil: 'domcontentloaded' });
  await button('Close onboarding').click();
  await signupAndCreate(ownerEmail, ownerPassword, team);
  console.log('PASS account sign-up and team creation');
  await button('Archive team').click();
  await button('Confirm archive').click();
  await button('Restore ' + team).waitFor();
  const archived = page.getByText('Team archived.', { exact: true });
  await archived.waitFor();
  await archived.waitFor({ state: 'hidden' });
  await screenshot('access-archive', phone);
  await button('Restore ' + team).click();
  await button('Archive team').waitFor();
  await page.setViewportSize(desktop);
  console.log('PASS owner archives and restores the team');
  await playbook();
  // Actual WebGL2 rehearsal on synthetic content, including revision round trip and context loss.
  const dialog = page.getByRole('dialog', { name: 'Play rehearsal' });
  const stage = dialog.locator('.ccr-stage');
  const capture = async (name, size = desktop) => {
    await page.setViewportSize(size);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(240);
    assert.ok(await page.locator('dialog.ccr').evaluate(d => d.scrollWidth <= d.clientWidth + 1), 'No horizontal overflow at ' + size.width);
    await page.screenshot({ path: resolve(output, name + '.png') });
  };
  const view3 = async () => {
    const start = Date.now();
    await button('3D').click();
    await dialog.locator('canvas').first().waitFor();
    await dialog.locator('.ccr-loading').waitFor({ state: 'detached' });
    assert.equal(await dialog.locator('canvas').first().getAttribute('data-figures'), 'blender');
    console.log('3D wall clock to first frame in ms including browser automation', Date.now() - start);
    await page.waitForTimeout(1050);
  };
  await button('Try Inside Zone').click();
  await dialog.waitFor();
  await capture('inside-zone');
  await button('Check a blocker').click();
  await dialog.getByRole('button', { name: 'Defender NT', exact: true }).click();
  await dialog.locator('.ccr-feedback').waitFor();
  await button('Next blocker').click();
  await capture('block-check');
  await button('End check').click();
  await button('RB').click();
  await button('Handoff').click();
  assert.equal(await stage.getAttribute('data-time'), '0.8');
  assert.equal(await dialog.locator('.ccr-ball').textContent(), 'Ball · RB');
  console.log('PASS target check, checkpoint navigation and possession');
  await view3();
  await capture('handoff-3d');
  assert.equal(await dialog.locator('canvas[data-figures=blender]').getAttribute('data-joints'), '17');
  await button('Inspect handoff').click();
  await page.waitForTimeout(850);
  await capture('app-exchange');
  assert.equal(await input('Camera angle').inputValue(),'exchange');
  await button('Illustrative fit').click();
  await button('Step back one frame').click();
  assert.equal(await dialog.locator('.ccr-ball').textContent(), 'Ball · QB');
  await button('Step forward one frame').click();
  assert.equal(await dialog.locator('.ccr-ball').textContent(), 'Ball · RB');
  await button('Clean view').click();
  console.log('PASS skinned model, exchange close-up, optional fit and possession on both sides of release');
  const current = await stage.getAttribute('data-selected');
  await input('Camera angle').selectOption('end');
  await page.waitForTimeout(800);
  await capture('end-zone');
  await input('Camera angle').selectOption('feet');
  await dialog.locator('canvas[data-joints="17"][aria-description*="Left foot"]').waitFor();
  await capture('plant');
  await input('Camera angle').selectOption('qb');
  await page.waitForTimeout(800);
  await capture('qb');
  await input('Camera angle').selectOption('coach');
  await page.waitForTimeout(850);
  await capture('tablet-rehearsal', { width: 768, height: 1024 });
  await capture('phone-rehearsal', phone);
  await page.setViewportSize(desktop);
  await button('2D').click();
  assert.equal(await stage.getAttribute('data-time'), '0.8');
  assert.equal(await stage.getAttribute('data-selected'), current);
  assert.equal(await dialog.locator('canvas').count(), 0);
  await input('Rehearsal speed').selectOption('0.25');
  await button('Loop rehearsal').click();
  await button('Play rehearsal').click();
  await page.waitForFunction(() => Number(document.querySelector('.ccr-stage').dataset.time) > .81);
  await button('Pause rehearsal').click();
  console.log('PASS 2D and 3D retain player and time through camera change, screen resize and return');
  await button('Mesh').click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await view3();
  await dialog.locator('canvas').first().evaluate(c => c.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await dialog.getByText(/3D is unavailable/).waitFor();
  assert.equal(await stage.getAttribute('data-time'), '0.4');
  await button('3D').click();
  await button('2D').click();
  await button('Close rehearsal').click();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await button('Save play').click();
  await button('Delete').waitFor();
  await returnToLibrary();
  await button('Open Inside Zone · Strong').click();
  await button('Rehearse').click();
  assert.equal(await button('Illustrative fit').getAttribute('aria-pressed'),'false');
  await button('Inspect line').click();
  await dialog.locator('canvas[data-joints="17"]').waitFor();
  await button('Illustrative fit').click();
  await page.waitForTimeout(850);
  await capture('app-line');
  const draw = page.locator('.ccr-paper canvas');
  await button('Draw on frame').click();
  await page.locator('.ccr-paper canvas').waitFor();
  const area = await draw.boundingBox();
  await page.mouse.move(area.x + .35*area.width,area.y + .55*area.height);
  await page.mouse.down();
  await page.mouse.move(area.x + .5*area.width,area.y+.45*area.height,{steps:8});
  await page.mouse.up();
  await page.keyboard.press('Control+z');
  assert.ok(await button('Undo mark').isDisabled());
  await page.keyboard.press('Control+Shift+z');
  assert.ok(await button('Redo mark').isDisabled());
  assert.ok(await button('Undo mark').isEnabled());
  await input('Teaching point').fill('Find the center and right guard. Which defender do they share?');
  const save = page.waitForEvent('download');
  await button('Save PNG').click();
  await (await save).saveAs(resolve(output,'signed-in-3d.png'));
  await button('Pin frame').click();
  await button('Handoff').click();
  await button('Open pinned frame 1').click();
  assert.equal(await input('Teaching point').inputValue(), 'Find the center and right guard. Which defender do they share?');
  await button('Go to play').click();
  assert.equal(await stage.getAttribute('data-time'),'0.6');
  console.log('PASS saved play, 3D marked card, keyboard undo/redo, pinned frame return');
  await button('Record walkthrough').click();
  await button('Cancel recording').waitFor();
  await page.keyboard.press('Escape');
  await button('Cancel recording').waitFor({state:'hidden'});
  assert.equal(await page.getByRole('link',{name:'Save video'}).count(),0);
  assert.equal(await dialog.count(),1);
  await button('Record walkthrough').click();
  await button('Cancel recording').waitFor();
  const clip = page.getByRole('link',{name:'Save video'});
  await clip.waitFor({timeout:48000});
  const vid = page.waitForEvent('download');
  await clip.click();
  const result = await vid;
  const movie = resolve(output,result.suggestedFilename());
  await result.saveAs(movie);
  const size = (await import('node:fs')).statSync(movie).size;
  assert.ok(size>90000);
  const video = await page.evaluate(async url=>{
    const el=document.createElement('video');
    el.muted=true;
    const ready= new Promise((res,rej)=>{el.onloadeddata=()=>res();el.onerror=()=>rej(Error('decode'));});
    el.src=url;
    await ready;
    const info={w:el.videoWidth,h:el.videoHeight,seconds:el.duration};
    el.removeAttribute('src');el.load();return info;
  },await clip.getAttribute('href'));
  assert.equal(video.w,1280);
  assert.equal(video.h,720);
  console.log('PASS escape cancels recording and second take saves a decodable video', JSON.stringify(video),size,'bytes');
  await button('Inspect line').click();

  assert.equal(await stage.getAttribute('data-time'), '0.6');
  await button('2D').click();
  await button('Handoff').click();
  assert.equal(await dialog.locator('.ccr-ball').textContent(), 'Ball · RB');
  await button('Close rehearsal').click();
  await player('Left guard').press('Enter');
  await input('Block type').selectOption('down');
  await button('Rehearse').click();
  await dialog.locator('.ccr-notice').filter({ hasText: 'Run paused' }).waitFor();
  assert.equal(await button('Play rehearsal').isDisabled(), true);
  await button('Close rehearsal').click();
  await button('Undo').click();
  await button('Rehearse').click();
  await button('Handoff').waitFor();
  await button('Close rehearsal').click();
  await button('Save play').click();
  await page.locator('.pb4-context').getByText('Revision 2', { exact: true }).waitFor();
  await button('All plays').click();
  console.log('PASS context loss, rapid view switch, saved Inside Zone reload, unsafe inference pause and Undo');
  // A manual run-game editing fixture, never presented as reviewed scheme or simulated execution.
  await begin('Run assignment check', 'doubles');
  await input('Defense shown').selectOption({ index: 1 });
  const look = await page.locator('.pb2-desk [data-testid="defender"]').evaluateAll(nodes =>
    nodes.map(el => el.getAttribute('transform')));
  assert.ok(look.length > 0);
  await player('Left guard').press('Enter');
  await input('Assignment').selectOption('block');
  await input('Block type').selectOption('combo');
  await button('Save play').click();
  await button('Delete').waitFor();
  await returnToLibrary();
  await button('Open Run assignment check').click();
  await player('Left guard').press('Enter');
  assert.equal(await input('Block type').inputValue(), 'combo');
  assert.deepEqual(await page.locator('.pb2-desk [data-testid="defender"]').evaluateAll(nodes =>
    nodes.map(el => el.getAttribute('transform'))), look);
  await button('All plays').click();
  console.log('PASS manually assigned run block and stored defensive alignment survive reload');
  await begin(first, 'doubles');
  await context.setOffline(true);
  await assign('X', 'go');
  await assign('Y', 'corner');
  await assign('Z', 'hitch');
  await assign('H', 'slant');
  await player('H').press('ArrowRight');
  const original = await geometry();
  assert.equal(original.length, 4);
  assert.equal(await page.locator('.pb4-state').innerText(), 'Saved locally');
  await context.setOffline(false);
  await button('All plays').click();
  await begin(second, 'trips-right');
  await assign('Y', 'go');
  const other = await geometry();
  await returnToLibrary();
  await draft(first).waitFor();
  await draft(second).waitFor();
  console.log('PASS two independent drafts after reload');
  await screenshot('recovery-desktop', desktop);
  await screenshot('recovery-phone', phone);
  await page.setViewportSize(desktop);
  await draft(first).getByRole('button', { name: 'Restore' }).click();
  await button('Save play').waitFor();
  assert.deepEqual(await geometry(), original);
  await button('Save play').click();
  await button('Delete').waitFor();
  await returnToLibrary();
  await button('Open ' + first).waitFor();
  assert.equal(await draft(first).count(), 0);
  await draft(second).waitFor();
  console.log('PASS saved team play and unrelated local draft after reload');
  await screenshot('library-desktop', desktop);
  await screenshot('library-phone', phone);
  await page.setViewportSize(desktop);
  await button('Open ' + first).click();
  await button('Save play').waitFor();
  assert.deepEqual(await geometry(), original);
  assert.deepEqual(await geometry('.pb4-print'), original);
  await page.emulateMedia({ media: 'print' });
  await page.locator('.pb4-print').screenshot({ path: resolve(output, 'print-preview.png') });
  assert.equal(await page.locator('.pb4-toolbar').isVisible(), false);
  const print = await page.pdf({ format: 'Letter', path: resolve(output, 'print-check.pdf') });
  console.log('Chrome letter print pages', print.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length);
  assert.equal(print.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length, 1, 'The short play card should fit on one sheet');
  await page.emulateMedia({ media: 'screen' });
  await input('Playback position').press('End');
  await button('Back to editing').click();
  assert.deepEqual(await geometry(), original);
  await player('Y').press('Enter');
  await page.locator('.pb4-context').click();
  await screenshot('field-desktop', desktop);
  await page.evaluate(() => window.scrollTo({ left: 0, top: 0, behavior: 'instant' }));
  const playback = await page.getByRole('group', { name: 'Playback', exact: true }).boundingBox();
  const toolbar = await page.locator('.pb4-context').boundingBox();
  const inspector = await page.getByRole('region', { name: 'Selected player' }).boundingBox();
  const bottom = Math.max(playback.y + playback.height, inspector.y + inspector.height) + 5;
  await page.screenshot({
    path: resolve(output, 'editor-detail.png'),
    fullPage: true, clip: { x: toolbar.x, y: toolbar.y, width: toolbar.width, height: bottom - toolbar.y },
  });
  await screenshot('field-tablet', { width: 768, height: 1024 });
  await screenshot('field-phone', phone);
  await page.setViewportSize(desktop);
  console.log('PASS stored paths and player ids match reopened editor, print DOM and scrubbed playback');
  // Two tabs share the same authenticated owner. No cross-coach access is enabled.
  const originalTab = page;
  page = await context.newPage();
  await page.goto(app, { waitUntil: 'domcontentloaded' });
  await playbook();
  await button('Open ' + first).click();
  await button('Plan practice').click();
  assert.equal(await input('Practice name').inputValue(), 'Practice: ' + first);
  await button('Game Prep').click();
  await input('Coaching notes').fill('Review the slot receiver’s landmark.');
  await button('Save practice plan').click();
  await page.getByText('Plan saved to ' + team + ' with revision 1.').waitFor();
  console.log('PASS saved practice linked to revision 1');
  await playbook();
  await button('Open ' + first).click();
  await player('H').press('ArrowLeft');
  const changed = await geometry();
  assert.notDeepEqual(changed, original);
  await button('Save play').click();
  await page.locator('.pb4-context').getByText('Revision 2', { exact: true }).waitFor();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('navigation').getByRole('button', { name: /Practice Plans$/ }).click();
  await button('Open saved plan Practice: ' + first).click();
  const pin = page.getByRole('region', { name: 'Pinned play revision 1' });
  await pin.waitFor();
  assert.deepEqual(await geometry('.practice-pin'), original);
  await pin.screenshot({ path: resolve(output, 'practice-pin.png') });
  console.log('PASS practice retained revision 1 geometry after revision 2 and reload');
  await button('Rehearse practice play').click();
  const practiceDialog = page.getByRole('dialog', { name: 'Play rehearsal' });
  const practiceStage = practiceDialog.locator('.ccr-stage');
  await practiceDialog.getByText(/Practice · Rev 1/).waitFor();
  await button('Close rehearsal').click();
  await button('Compare with playbook').click();
  await button('Practice · Rev 1').waitFor();
  await practiceDialog.getByText('1 position changed').waitFor();
  await practiceDialog.getByText(/0.5 yd left/).waitFor();
  await button('Finish').click();
  const t = await practiceStage.getAttribute('data-time');
  await capture('practice-compare');
  await button('Draw on frame').click();
  await page.locator('.ccr-paper canvas').waitFor();
  await input('Teaching point').fill('Practice revision one');
  await button('Pin frame').click();
  await button('Playbook · Rev 2').click();
  assert.equal(await button('Playbook · Rev 2').getAttribute('aria-pressed'),'true');
  await button('Open pinned frame 1').click();
  assert.equal(await input('Teaching point').inputValue(),'Practice revision one');
  await button('Go to play').click();
  assert.equal(await button('Practice · Rev 1').getAttribute('aria-pressed'),'true');
  assert.equal(await practiceStage.getAttribute('data-time'), t);
  console.log('PASS cross-revision frame recall restores practice version and cursor');

  await button('Playbook · Rev 2').click();
  assert.equal(await practiceStage.getAttribute('data-time'), t);
  await capture('compare-mobile', phone);
  await page.setViewportSize(desktop);
  await button('Close rehearsal').click();
  assert.deepEqual(await geometry('.practice-pin'), original);
  console.log('PASS pinned rehearsal, player-level change, same cursor after revision switch and unchanged practice');
  await page.close();
  page = originalTab;
  await player('H').press('ArrowRight');
  const mine = await geometry();
  assert.notDeepEqual(mine, changed);
  await button('Save play').click();
  await button('Load the saved version').waitFor();
  assert.deepEqual(await geometry(), mine);
  await button('Load the saved version').click();
  await page.locator('.pb4-context').getByText('Revision 2', { exact: true }).waitFor();
  assert.deepEqual(await geometry(), changed);
  await draft(first).waitFor();
  console.log('PASS stale owner tab rejected, server revision 2 loaded and local alternative retained');
  await button('All plays').click();
  await draft(second).getByRole('button', { name: 'Restore' }).click();
  await button('Save play').waitFor();
  assert.deepEqual(await geometry(), other);
  await button('Sign out').click();
  await signupAndCreate('other-' + randomUUID().slice(0, 5) + '@example.test', randomUUID(), 'East Harbor');
  await playbook();
  await page.getByText(/No plays yet/).waitFor();
  assert.equal(await draft(second).count(), 0);
  assert.equal(await draft(first).count(), 0);
  assert.equal(await button('Open ' + first).count(), 0);
  await button('Sign out').click();
  await input('Email').fill(ownerEmail);
  await input('Password').fill(ownerPassword);
  await button('Sign in').click();
  await playbook();
  await draft(second).waitFor();
  await draft(first).getByRole('button', { name: 'Restore' }).click();
  await button('Save play').waitFor();
  assert.deepEqual(await geometry(), mine);
  console.log('PASS same-browser account isolation and full owner conflict draft recovered after sign-in');
  // This deletes only our synthetic fixture in the disposable demo project.
  await button('All plays').click();
  await button('Delete ' + first).click();
  await button('Delete play').click();
  await page.getByText('Play deleted.', { exact: true }).waitFor();
  await page.getByRole('navigation').getByRole('button', { name: /Practice Plans$/ }).click();
  await button('Open saved plan Practice: ' + first).click();
  await button('Retry revision 1').waitFor();
  assert.equal(await page.locator('.practice-pin').count(), 0);
  console.log('PASS deleted revision produces an unavailable state without a substitute');
  // Provision a single membership for an unapproved account via the isolated
  // emulator. No live project, user-supplied host or browser admin privilege.
  await button('Sign out').click();
  const memberEmail = 'member-' + randomUUID().slice(0, 8) + '@example.test';
  await button('Create account').click();
  await input('Email').fill(memberEmail);
  await input('Password').fill(randomUUID());
  await button('Create account').click();
  await page.getByRole('navigation').getByRole('button', { name: /Teams$/ }).click();
  const memberId = await demoIdentity(memberEmail);
  const coachId = await demoIdentity(ownerEmail);
  const fixture = async (path, fields) => {
    const response = await fetch('http://127.0.0.1:8080/v1/projects/demo-coach-core/databases/(default)/documents/' + path, {
      redirect: 'error', method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
      body: JSON.stringify({ fields }),
    });
    assert.ok(response.ok, 'Local fixture failed: ' + response.status);
  };
  const fixtureId = 'guest-' + randomUUID();
  const summary = { name: { stringValue: 'Guest Falcons' }, ownerId: { stringValue: coachId } };
  await fixture('teams/' + fixtureId, {
    ...summary, memberIds: { arrayValue: { values: [coachId, memberId].map(stringValue => ({ stringValue })) } },
    playbook: { stringValue: 'Coach-only fixture strategy' },
  });
  await fixture('teamMemberships/' + memberId + '/entries/' + fixtureId, summary);
  await button('Leave Team').waitFor();
  assert.equal(await page.getByText('Team created successfully!', { exact: true }).count(), 0);
  assert.equal(await button('Archive team').count(), 0);
  assert.equal(await page.getByText('Coach-only fixture strategy').count(), 0);
  await screenshot('access-member', phone);
  await button('Leave Team').click();
  await button('Confirm leave').click();
  // An optimistic membership deletion may empty the list before the write is
  // durable. Require the post-commit success message before exercising reload.
  await page.getByText('You left the team.', { exact: true }).waitFor();
  await page.getByText(/No active team/).waitFor();
  await page.reload({ waitUntil: 'domcontentloaded' });
  // The team tab can show its empty state while membership is still loading.
  await page.locator('.cc-overview .cc-shortcuts').waitFor();
  await page.getByRole('navigation').getByRole('button', { name: /Teams$/ }).click();
  await page.getByText(/No active team/).waitFor();
  assert.equal(await button('Leave Team').count(), 0);
  console.log('PASS non-owner leaves their only team and stays removed after reload');
  for (const origin of emulators) assert.ok(contacted.has(origin));
  assert.deepEqual(faults, []);
  console.log('PASS second draft retained, only loopback origins used');
} catch (error) {
  if (page) {
    await page.screenshot({ path: resolve(output, 'failure.png'), fullPage: true }).catch(() => {});
    console.error('UI state:', (await page.locator('body').innerText({ timeout: 2000 }).catch(() => '')).slice(0, 1300));
    console.error('Browser errors:', faults.slice(0, 3));
  }
  throw error;
} finally {
  await browser?.close();
  await server.close();
}
