// Render the same 3 phases shown in the lesson using the live paired viewer.
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.CC_PLAYWRIGHT_ROOT||process.cwd()]}));
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const dest=resolve(__dirname,'../../../src/features/coachDemo/stills');
const html=resolve(process.env.CC_LIVE_OUTPUT||'../pairs','Coach-Core-Pairs.html');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CC_CHROME_PATH,args:['--enable-unsafe-swiftshader','--disable-background-networking']});
 try {
   const page=await browser.newPage({viewport:{width:1200,height:780},offline:true,reducedMotion:'reduce'});
   await page.goto(pathToFileURL(html).href);
   await page.addStyleTag({content:'.ccp-stage{position:fixed!important;inset:0 auto auto 0!important;height:540px!important;width:1000px!important;z-index:100;}'});
   for(const [k,times] of Object.entries({handoff:[.65,.8,1.12],block:[.12,.30,1.18],tackle:[.72,1.18,1.88],catch:[.76,1,1.49]})){
     await page.locator('button[data-rep="'+k+'"]').evaluate(el=>el.click());
     for(const t of times){
       await page.getByLabel('Rep clock').fill(t.toFixed(3));
       const sel='.ccp-stage canvas[data-detail="ready"][data-rep="'+k+'"][data-time="'+t.toFixed(3)+'"]';
       await page.locator(sel).screenshot({type:'jpeg',quality:91,path:resolve(dest,k+'-'+Math.round(t*100)+'.jpg')});
       console.log('Rendered',k,t);
     }
   }
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
