// Regenerate after an install: node scripts/third-party-notices.mjs --write --graph
// The postbuild hook checks installed versions, license texts and the distributed copy.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const filename = 'THIRD-PARTY-NOTICES.txt';
const read = path => readFileSync(join(root, path), 'utf8').replaceAll('\r\n', '\n');
const lock = JSON.parse(read('package-lock.json')).packages;

// Include shared package text once. The MIT terms bundled with Vite's browser
// module-preload helper stop before the build tool's separate dependency list.
const firebase = [
  'firebase', '@firebase/analytics', '@firebase/app', '@firebase/auth',
  '@firebase/component', '@firebase/firestore', '@firebase/installations',
  '@firebase/logger', '@firebase/storage', '@firebase/util', '@firebase/webchannel-wrapper',
];
const fonts = ['@fontsource/caveat', '@fontsource/public-sans', '@fontsource/saira-stencil-one'];
const webVitals = '@sentry/browser-utils/node_modules/web-vitals';
const packages = [
  'react', 'react-dom', 'scheduler', 'three', 'lucide-react', 'idb', 'tslib',
  '@sentry/browser', '@sentry/browser-utils', '@sentry/conventions', '@sentry/core',
  '@sentry/react', webVitals, ...firebase,
];

function noticeText() {
  const notices = new Map();
  for (const installed of [...packages, 'vite', 'tailwindcss', ...fonts]) {
    const dir = 'node_modules/' + installed;
    const name = installed.split('/node_modules/').at(-1);
    const pkg = JSON.parse(read(dir + '/package.json'));
    assert.equal(pkg.name, name);
    assert.equal(pkg.version, lock[dir]?.version, 'Reinstall the locked version of ' + name);
    let terms;
    if (firebase.includes(name)) {
      // Firebase distributes copyright headers in its JS. Its packages and
      // web-vitals share the standard Apache-2.0 license text.
      assert.equal(pkg.license, 'Apache-2.0');
      terms = read('node_modules/' + webVitals + '/LICENSE');
    } else if (name === 'vite') {
      terms = read(dir + '/LICENSE.md').split('# Licenses of bundled dependencies')[0];
      assert.ok(terms.includes('Vite contributors') && terms.includes('THE SOFTWARE IS PROVIDED'));
    } else {
      terms = read(dir + (name === 'tslib' ? '/LICENSE.txt' : '/LICENSE'));
    }
    terms = terms.trimEnd().replace(/[ \t]+$/gm, '');
    assert.ok(terms.length > 500, 'Review missing license text for ' + name);
    const labels = notices.get(terms) ?? [];
    labels.push(name + '@' + pkg.version + ' (' + pkg.license + ')');
    notices.set(terms, labels);
  }

  const blocks = [`Coach Core AI | Third-party notices

Motion data

The data used in this project was obtained from mocap.cs.cmu.edu.
The database was created with funding from NSF EIA-0196217.
Carnegie Mellon University Graphics Lab Motion Capture Database
https://mocap.cs.cmu.edu/

Trials 09_01 (running), 143_22 (receiving and throwing), 82_06 (resistance) and
143_02, 143_03, 143_04 (stopping, starting and turning) were adapted
for the player animation system.
CMU does not permit the resale of the motion data itself, including in
converted form.

Football film

Normalized movement curves adapted from the following Atlanta Falcons
practice recordings under Creative Commons Attribution 3.0 Unported.
https://creativecommons.org/licenses/by/3.0/
Atlanta Falcons, Minicamp day 1 highlights of TE Eric Saubert (2018)
https://commons.wikimedia.org/wiki/File:Minicamp_day_1_highlights_of_TE_Eric_Saubert.webm
Atlanta Falcons, Minicamp day 1 highlights of WR Calvin Ridley (2018)
https://commons.wikimedia.org/wiki/File:Minicamp_day_1_highlights_of_WR_Calvin_Ridley.webm
Paired body landmarks and movement were sampled, filtered and retimed for
generic animated players. No footage, likenesses or logos are included.

Additional movement observations via DVIDS
AFN Naples, Caleb M. Foote, school football (939802)
https://www.dvidshub.net/video/939802/afn-naples-naples-middle-high-school-football-b-roll
Carmine Cocchia and Richard Odell, Army Football B-Roll 1 (629067)
https://www.dvidshub.net/video/629067/army-football-b-roll-1
James Stanfield, 125th Army-Navy football game (947000)
https://www.dvidshub.net/video/947000/125th-army-navy-football-game-b-roll
Christina Carter, Kansas City football training camp (854987)
https://www.dvidshub.net/video/854987/kansas-city-chiefs-host-military-appreciation-day-during-training-camp
AFN Stuttgart, Marie Alth, Army vs Navy flag football (866633)
https://www.dvidshub.net/video/866633/army-vs-navy-flag-football-b-roll
No endorsement by the teams, participants or U.S. government is implied.`];
  for (const [terms, labels] of notices) {
    let text = labels.join('\n');
    if (labels.some(label => label.startsWith('firebase@'))) {
      text += '\n\nFirebase JavaScript SDK\nhttps://github.com/firebase/firebase-js-sdk\n';
      for (let year = 2017; year <= 2025; year++) text += 'Copyright ' + year + ' Google LLC\n';
      text += 'WebChannel and Bloom modules\nCopyright The Closure Library Authors.';
    }
    blocks.push(text + '\n\n' + terms);
  }
  return blocks.join('\n\n' + '-'.repeat(72) + '\n\n') + '\n';
}

// A deliberate fresh bundle inspection for release or dependency changes.
// No emitted files, source maps, server, environment file or upload token.
async function checkGraph() {
  delete process.env.SENTRY_AUTH_TOKEN;
  const { build } = await import('vite');
  const result = await build({
    root, envFile: false, configLoader: 'runner', logLevel: 'error',
    build: { write: false, sourcemap: false },
  });
  const seen = new Set();
  for (const entry of result.output) {
    if (entry.type !== 'chunk') continue;
    for (const id of Object.keys(entry.modules)) {
      const file = id.replaceAll('\\', '/');
      const [, ...parts] = file.split('/node_modules/');
      const module = parts.pop();
      if (!module) continue;
      const leaf = module.split('/').slice(0, module.startsWith('@') ? 2 : 1).join('/');
      const name = [...parts, leaf].join('/node_modules/');
      assert.ok(packages.includes(name) || fonts.includes(name) || name === 'tailwindcss',
        'Review browser dependency and add its notices: ' + name);
      seen.add(name);
    }
  }
  assert.ok(seen.has('three') && seen.has('react'), 'Expected the full browser build');
  console.log('Reviewed ' + seen.size + ' browser packages against the notices inventory.');
  const extra = packages.filter(name => !seen.has(name));
  if (extra.length) console.log('Additional package notices retained:', extra.join(', '));
}

export function checkNotices(built = true) {
  const expected = noticeText();
  const message = 'Run node scripts/third-party-notices.mjs --write --graph and rebuild.';
  assert.ok(read('public/' + filename) === expected, 'Third-party notices are stale. ' + message);
  if (built) assert.ok(read('build/' + filename) === expected, 'Build notices differ. ' + message);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv.includes('--graph')) await checkGraph();
  if (process.argv.includes('--write')) writeFileSync(join(root, 'public', filename), noticeText());
  checkNotices(process.argv.includes('--built'));
  console.log(filename + ' verified.');
}
