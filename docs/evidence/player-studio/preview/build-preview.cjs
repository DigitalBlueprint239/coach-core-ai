// Run from the repository root. The studio renders are separate from the application.
const path = require('node:path');
const fs = require('node:fs');
const { buildSync } = require(require.resolve('esbuild', { paths: [process.cwd()] }));
const assets = path.resolve(process.env.CC_STUDIO_ASSETS || '../studio');
const destination = path.resolve(process.env.CC_BROWSER_OUTPUT || '../../outputs');
const has = file => fs.existsSync(path.join(assets, file + '.png'));
function png(file) {
  const data = fs.readFileSync(path.join(assets, file + '.png'));
  if (!data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) throw new Error('Invalid image ' + file);
  return 'data:image/png;base64,' + data.toString('base64');
}
const imageSet = {
  portrait: png(has('finish-full') ? 'finish-full' : 'base-full'),
  portraitFinished: has('finish-full'),
  base: png('base-detail'),
  finish: has('finish-detail') ? png('finish-detail') : null,
};
const out = buildSync({
  entryPoints: [path.join(__dirname, 'preview.tsx')],
  outfile: 'preview.js',
  bundle: true,
  write: false,
  legalComments: 'inline',
  minify: true,
  loader: { '.woff2': 'dataurl', '.woff': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"production"' },
});
const [js, css] = ['js', 'css'].map(ext => out.outputFiles.find(f => f.path.endsWith('.' + ext)).text);
const notices = fs.readFileSync('public/THIRD-PARTY-NOTICES.txt', 'utf8').replaceAll('--', '- -');
const source = [
  '<!doctype html><html lang="en"><head><meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width, initial-scale=1">',
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; font-src data:; img-src data:; base-uri \'none\'; form-action \'none\'">',
  '<meta name="theme-color" content="#09182a"><meta name="referrer" content="no-referrer">',
  '<title>Coach Core · Football study</title><style>', css, '</style></head>',
  '<body><div id="root"></div><script>const STUDIO = ', JSON.stringify(imageSet), ';\n',
  js.replace(/<\/script/gi, '<\\/script'), '</script></body><!--\n', notices, '\n--></html>',
].join('');
fs.mkdirSync(destination, { recursive: true });
const target = path.join(destination, 'Coach-Core-Study.html');
fs.writeFileSync(target, source);
console.log(JSON.stringify({ target, bytes: Buffer.byteLength(source), portrait: imageSet.portraitFinished ? 'finish' : 'base', compare: !!imageSet.finish }));
