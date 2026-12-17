// One local, self-contained file. The full app keeps its separate lazy scene chunk.
import { build } from 'vite';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import assert from 'node:assert/strict';

const output = resolve(process.argv[2] || 'artifacts/Coach-Core-Rehearsal.html');
const result = await build({
  configFile: false, envDir: false, publicDir: false, css: { postcss: { plugins: [] } },
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    write: false, target: 'es2022', minify: true,
    lib: { entry: 'scripts/rehearsal-sample.tsx', formats: ['iife'], name: 'CoachCoreRehearsal' },
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
const assets = (Array.isArray(result) ? result[0] : result).output;
const js = assets.filter(f => f.type === 'chunk');
const css = assets.filter(f => f.fileName.endsWith('.css'));
assert.equal(js.length, 1);
assert.equal(css.length, 1);
assert.equal(assets.length, 2);
assert.ok(Object.keys(js[0].modules).every(m => !/node_modules\/(?:@firebase|firebase|@sentry)\//.test(m.replaceAll('\\', '/'))));
const packages = ['react','react-dom','scheduler','lucide-react','three','@fontsource/public-sans','@fontsource/caveat','@fontsource/saira-stencil-one'];
const notices = await Promise.all(packages.map(async pkg => pkg + '\n' + await readFile('node_modules/' + pkg + '/LICENSE','utf8')));
const html = `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>Coach Core · Private rehearsal</title>
<style>${css[0].source}
body {margin:0;background:#091a29} .pb2.sample {background:transparent;min-height:100dvh;display:grid;place-items:center;color:white}
.sample-menu {max-width:860px;padding:28px 20px}.sample-menu b {font:24px 'Saira Stencil One';color:#ffb462}
.sample-menu h1 {font-size:clamp(30px,5vw,52px);margin:12px 0;letter-spacing:-.04em}
.sample-menu div {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,310px),1fr));gap:14px;margin-block:32px}
.sample-menu p {color:#b8cadd;line-height:1.5}.sample-menu button {font:500 16px/1.45 'Public Sans';color:#c8dbed;cursor:pointer;background:#112b40;text-align:left;border-radius:14px;padding:24px;border:1px solid #345368}
.sample-menu em {color:#ffc377;font:700 12px 'Public Sans';letter-spacing:.12em}
.sample-menu strong {color:white;display:block;margin:10px 0 6px;font-size:24px}.sample-menu button:hover,.sample-menu button:focus-visible {border-color:#ffb462;background:#17334a}
</style></head>
<body><div id="root"></div><script>${js[0].code.replace(/<\/script/gi,'<\\/script')}</script>
<!-- Bundled software licenses
${notices.join('\n\n').replaceAll('-->', '-- >')}
--></body></html>`;
await mkdir(dirname(output), { recursive: true });
await writeFile(output, html);
console.log('Wrote', Buffer.byteLength(html), 'bytes to', output);
