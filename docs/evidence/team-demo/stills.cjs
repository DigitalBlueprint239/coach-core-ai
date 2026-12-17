// Regenerate the four thumbnails from the live rig. No external images.
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.CC_PLAYWRIGHT_ROOT||process.cwd()]}));
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {mkdirSync}=require('node:fs');
const dest=resolve(__dirname,'../../../src/features/coachDemo/stills');
const html=resolve(process.env.CC_LIVE_OUTPUT||'../pairs','Coach-Core-Pairs.html');
mkdirSync(dest,{recursive:true});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CC_CHROME_PATH,args:['--enable-unsafe-swiftshader','--disable-background-networking']});
 try{
   const page=await browser.newPage({viewport:{width:1200,height:780},offline:true,reducedMotion:'reduce'});
   await page.goto(pathToFileURL(html).href);
   await page.addStyleTag({content:'.ccp-stage{position:fixed!important;inset:0 auto auto 0!important;height:600px!important;width:1140px!important;z-index:100;}'});
   for(const [k,t] of [['handoff','.650'],['block','.518'],['tackle','1.18'],['catch','1.000']]){
     await page.locator('button[data-rep="'+k+'"]').evaluate(el=>el.click());
     await page.getByLabel('Rep clock').fill(Number(t).toFixed(3));
     const sel='.ccp-stage canvas[data-detail="ready"][data-rep="'+k+'"][data-time="'+Number(t).toFixed(3)+'"]';
     await page.locator(sel).screenshot({type:'jpeg',quality:94,path:resolve(dest,k+'.jpg')});
   }
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message.slice(0,350));process.exitCode=1});
