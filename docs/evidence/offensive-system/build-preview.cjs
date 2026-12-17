const path = require('node:path'), fs = require('node:fs')
const {buildSync}=require(require.resolve('esbuild',{paths:[process.cwd()]}))
const out=buildSync({
  stdin:{contents: fs.readFileSync(path.join(__dirname,'preview.tsx'),'utf8'), resolveDir:__dirname,loader:'tsx'},
  outdir:'preview', bundle:true, write:false, legalComments:'inline', minify:true,
  loader:{'.woff2':'dataurl','.woff':'dataurl'},define:{'process.env.NODE_ENV':'"production"'},
})
const [js,css]=['js','css'].map(ext=>out.outputFiles.find(f=>f.path.endsWith('.'+ext)).text)
const source='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\';style-src \'unsafe-inline\'; font-src data:; img-src data:"><title>Coach Core · Offensive system</title><style>'+css+'</style><div id="root"></div><script>'+js.replace(/<\/script/gi,'<\\/script')+'</script><!--\n'+fs.readFileSync('public/THIRD-PARTY-NOTICES.txt','utf8').replaceAll('--','- -')+'\n--></html>'
const dest = path.resolve(process.env.CC_BROWSER_OUTPUT || 'artifacts/v4-browser')
fs.mkdirSync(dest, {recursive:true})
fs.writeFileSync(path.join(dest, 'Coach-Core-Offense.html'),source)
console.log('Built offline preview',source.length)
