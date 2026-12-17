// Run from the repo root. Includes the actual rehearsal and both skinned meshes.
const path = require('node:path');
const fs = require('node:fs');
const { buildSync } = require('esbuild');
const trial = process.argv.includes('--trial');
const team = trial || process.argv.includes('--team');
const pairs = process.argv.includes('--pairs');
const film = pairs || process.argv.includes('--film');
const motion = film || process.argv.includes('--motion');
const out = buildSync({
  entryPoints: [path.join(__dirname, trial ? '../team-demo/trial.tsx' : team ? '../team-demo/entry.tsx' : motion ? '../live-motion/practice.tsx' : 'live.tsx')],
  outfile: 'live.js', bundle: true, write: false, jsx: 'automatic',
  minify: true, legalComments: 'inline',
  loader: { '.svg':'dataurl', '.woff2': 'dataurl', '.woff': 'dataurl', '.glb': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl', '.mp4': 'dataurl' },
  define: { PAIR_STUDY: JSON.stringify(pairs), 'process.env.NODE_ENV': '"production"' },
});
const [js, css] = ['js', 'css'].map(ext => out.outputFiles.find(f => f.path.endsWith('.' + ext)).text);
const notices = fs.readFileSync('public/THIRD-PARTY-NOTICES.txt', 'utf8').replaceAll('--', '- -');
const title=team ? 'Coach Core AI · '+(trial?'Team pilot':'Team demo')+' · Presented by Digital Blueprint AI' : 'Coach Core AI · Live rehearsal';
const inter=team?fs.readFileSync('src/features/coachDemo/brand/Inter-LICENSE.txt','utf8').replaceAll('--','- -'):'';
const source = [
  '<!doctype html><html lang="en"><head><meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width, initial-scale=1">',
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; font-src data:; img-src data: blob:; media-src blob: data:; base-uri \'none\'; form-action \'none\'">',
  '<meta name="theme-color" content="#0B1628"><meta name="referrer" content="no-referrer">',
  '<title>'+title+'</title><style>', css, '</style></head>',
  '<body><div id="root"></div><script>', js.replace(/<\/script/gi, '<\\/script'), '</script></body><!--\n', notices, '\n', inter, '\n--></html>',
].join('');
const destination = path.resolve(process.env.CC_LIVE_OUTPUT || '../../outputs');
fs.mkdirSync(destination, { recursive: true });
fs.writeFileSync(path.join(destination, trial ? 'Coach-Core-First-Use.html' : team ? 'Coach-Core-Team.html' : pairs ? 'Coach-Core-Pairs.html' : film ? 'Coach-Core-Film.html' : motion ? 'Coach-Core-Motion.html' : 'Coach-Core-Live.html'), source);
console.log('Wrote live rehearsal', Buffer.byteLength(source), 'bytes');
