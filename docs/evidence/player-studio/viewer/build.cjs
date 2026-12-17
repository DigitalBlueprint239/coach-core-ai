// From the repository root, run node docs/evidence/player-studio/viewer/build.cjs
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const out = buildSync({
  entryPoints: [path.join(__dirname,'viewer.ts')], outfile:'viewer.js', bundle:true, write:false,
  loader:{'.glb':'dataurl','.woff2':'dataurl','.woff':'dataurl','.png':'dataurl'},
  legalComments:'inline',minify:true,define:{'process.env.NODE_ENV':'"production"'},
});
const bundle = ext => out.outputFiles.find(file=>file.path.endsWith(ext)).text;
const notices = fs.readFileSync('public/THIRD-PARTY-NOTICES.txt','utf8').replaceAll('--','- -');
const html = fs.readFileSync(path.join(__dirname,'viewer.html'),'utf8')
  .replace('/*CSS*/',()=>bundle('.css'))
  .replace('/*CODE*/',()=>bundle('.js').replace(/<\/script/gi,'<\\/script'))
  .replace('<!--NOTICES-->',()=>'<!--\n'+notices+'\n-->');
const destination=path.resolve(process.env.CC_BROWSER_OUTPUT || '../../outputs');
fs.mkdirSync(destination,{recursive:true});
const file=path.join(destination,'Coach-Core-Athlete.html');
fs.writeFileSync(file,html);
console.log(file,Buffer.byteLength(html),'bytes');
