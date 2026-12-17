// From the repo root, use firebase emulators:exec --only auth,firestore --project demo-coach-core "node scripts/check-settings-browser.mjs".
// Two independent editor snapshots, one synthetic team owner. Only the emulator module selects V2.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { approveDemoCoach, revokeDemoCoach } from './demo-coach.mjs';

process.env.CC_SETTINGS_BROWSER_TEST = 'true';
const { app, emulators, server } = await import('./v4-emulator.mjs');
const { chromium } = createRequire(resolve(process.env.CC_PLAYWRIGHT_ROOT ?? '.', 'package.json'))('playwright-core');
const address = 'settings-' + randomUUID() + '@example.test';
const faults = [];
let browser;

const button = (page, name) => page.getByRole('button', { name, exact: true });
const term = (page, role) => page.getByRole('textbox', { name: new RegExp('^Your word for ' + role + ' ') });
async function openEditor(page) {
  await page.getByRole('navigation').getByRole('button', { name: /Smart Playbook$/ }).click();
  await button(page, 'More').click();
  await page.getByRole('menuitem', { name: 'Terminology' }).click();
  await term(page, 'H').waitFor();
}
async function edit(page, role, value) {
  const word = term(page, role);
  await word.fill(value);
  await word.press('Enter');
}
const saved = page => page.getByText('Team settings saved.', { exact: true }).waitFor();
const reload = async page => {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await openEditor(page);
};

try {
  await server.listen();
  browser = await chromium.launch({
    headless: true, executablePath: process.env.CC_CHROME_PATH,
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  });
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 } });
  context.setDefaultTimeout(30000);
  await context.route('**/*', route => {
    const origin = new URL(route.request().url()).origin;
    if (origin === app || emulators.includes(origin)) return route.continue();
    faults.push('Unexpected network request');
    return route.abort();
  });
  context.on('page', page => page.on('pageerror', e => faults.push(e.name)));
  const first = await context.newPage();
  await first.goto(app, { waitUntil: 'domcontentloaded' });
  await button(first, 'Close onboarding').click();
  await button(first, 'Create account').click();
  await first.getByLabel('Email', { exact: true }).fill(address);
  await first.getByLabel('Password', { exact: true }).fill(randomUUID());
  await button(first, 'Create account').click();
  await first.getByRole('navigation').getByRole('button', { name: /Teams$/ }).click();
  await approveDemoCoach(address);
  await button(first, 'Create Team').click();
  await first.getByLabel('Team Name', { exact: true }).fill('Harbor Owls');
  await button(first.locator('form'), 'Create Team').click();
  await first.getByText('Harbor Owls', { exact: true }).first().waitFor();
  await openEditor(first);
  const second = await context.newPage();
  await second.goto(app, { waitUntil: 'domcontentloaded' });
  await openEditor(second);

  await Promise.all([edit(first, 'H', 'Fox'), edit(second, 'X', 'Eagle')]);
  await Promise.all([saved(first), saved(second)]);
  await Promise.all([reload(first), reload(second)]);
  for (const page of [first, second]) {
    assert.equal(await term(page, 'H').inputValue(), 'Fox');
    assert.equal(await term(page, 'X').inputValue(), 'Eagle');
  }
  console.log('PASS two tabs keep separate terminology changes after reload');

  await edit(first, 'H', 'Flash');
  await saved(first);
  await edit(second, 'H', 'Wing');
  await second.getByRole('alert').filter({ hasText: /same word/i }).waitFor();
  assert.equal(await term(second, 'H').inputValue(), 'Flash');
  await reload(first);
  assert.equal(await term(first, 'H').inputValue(), 'Flash');
  console.log('PASS conflicting word rejected and stored value displayed without reloading');

  await edit(second, 'H', 'Switch');
  await saved(second);
  await reload(first);
  assert.equal(await term(first, 'H').inputValue(), 'Switch');
  assert.equal(await term(first, 'X').inputValue(), 'Eagle');
  assert.deepEqual(faults, []);
  console.log('PASS deliberate edit after conflict saves and preserves unrelated word, loopback only');

  // Simulate a server-side claim change. Refresh inside each browser context.
  // No ID token leaves the page or gets recorded in test evidence.
  await revokeDemoCoach(address);
  for (const tab of [first, second]) {
    await tab.evaluate(async () => {
      const { auth } = await import('/src/firebase.ts');
      if (!auth.currentUser) throw new Error('Expected the signed-in synthetic owner');
      await auth.currentUser.getIdToken(true);
    });
    await tab.getByText('No team selected', { exact: true }).first().waitFor();
    assert.equal(await term(tab, 'H').count(), 0);
    assert.equal(await tab.getByText('Harbor Owls', { exact: true }).count(), 0);
  }
  assert.deepEqual(faults, []);
  console.log('PASS refreshed revoked claim clears private settings and team data in both tabs');
} finally {
  await browser?.close();
  await server.close();
}
