// A private, headed Chromium test on the host display. No phone emulation.
// See device.md for command, privacy boundaries and limitations.
const fs=require('node:fs'),os=require('node:os'),assert=require('node:assert/strict');
const {resolve}=require('node:path'),{pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.CC_PLAYWRIGHT_ROOT||process.cwd()]}));
const root=resolve(process.env.CC_LIVE_OUTPUT);
const quick=process.argv.includes('--quick'),edge=process.argv.includes('--edge');
const file=resolve(root,'Coach-Core-Team.html'),url=pathToFileURL(file).href;
const dir=resolve(root,'device',edge?'edge':'chrome',quick?'quick':'full');
const executablePath=edge?process.env.CC_EDGE_PATH:process.env.CC_CHROME_PATH;
assert.ok(executablePath&&fs.existsSync(executablePath),'Provide the installed browser path');
fs.mkdirSync(dir,{recursive:true});
const round=x=>Math.round(x*100)/100;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const seconds=quick?5:15;
const report={
  started:new Date().toISOString(),packageBytes:fs.statSync(file).size,sha256:createHash('sha256').update(fs.readFileSync(file)).digest('hex'),
  mode:quick?'quick':'full',browserName:edge?'Edge':'Chrome',headed:true,window:'Offscreen normal desktop window, no viewport or DPR emulation',
  host:{os:os.platform(),release:os.release(),arch:os.arch(),cpu:os.cpus()[0]?.model,
    logicalCores:os.cpus().length,memoryGiB:round(os.totalmem()/1048576/1024)},
  viewSeconds:seconds,clockRate:1,checks:[],faults:[],completed:false,
};
const trace={};
function save(){
  for(const [name,value] of [['results',report],['trace',trace]])
    fs.writeFileSync(resolve(dir,name+'.json'),JSON.stringify(value,null,2)+'\n');
}
function stats(numbers){
  assert.ok(numbers.length,'No advancing draws');
  const a=[...numbers].sort((x,y)=>x-y);
  const q=f=>round(a[Math.ceil(f*a.length)-1]);
  return {n:a.length,median:q(.5),p95:q(.95),p99:q(.99),worst:q(1)};
}
// Observe existing draw markers and user input. Never step app time or read pixels.
function install(){
  const w=window.__deviceRun={frames:[],inputs:[],hidden:[]};
  document.addEventListener('visibilitychange',()=>w.hidden.push(document.visibilityState));
  for(const type of ['click','input','change'])document.addEventListener(type,e=>{
    const button=e.target.closest('button,select,input[type=range]');
    if(button&&e.isTrusted)w.inputs.push({at:performance.now(),type,name:button.getAttribute('aria-label')||button.textContent.trim()});
  },true);
  new MutationObserver(list=>{
    for(const {target:c} of list){
      if(c.tagName!=='CANVAS'||c.dataset.figures!=='blender')continue;
      const d=c.dataset;
      w.frames.push({at:performance.now(),t:+d.time,view:d.view,surface:d.surface,draws:+d.draws,
        triangles:+d.triangles,detail:d.detail||'base',lift:d.lifting==='true',width:c.width,height:c.height});
    }
  }).observe(document,{subtree:true,attributes:true,attributeFilter:['data-time']});
}
async function exercise(browser,id){
  const ctx=await browser.newContext({viewport:null,offline:true});
  try{
    const p=await ctx.newPage();
    p.setDefaultTimeout(30000);
    p.on('pageerror',e=>report.faults.push(e.name));
    p.on('request',r=>{if(/^https?:/.test(r.url()))report.faults.push('Unexpected network request');});
    const cdp=await ctx.newCDPSession(p);
    await cdp.send('Performance.enable');
    const cpu=async()=>(await cdp.send('Performance.getMetrics')).metrics.find(m=>m.name==='TaskDuration').value;
    const memory=async()=>{
      const m=await cdp.send('Runtime.getHeapUsage');
      return {jsMiB:round(m.usedSize/1048576),capacityMiB:round(m.totalSize/1048576),backingMiB:round(m.backingStorageSize/1048576)};
    };
    const b=name=>p.getByRole('button',{name,exact:true});
    const click=name=>b(name).click(),label=name=>p.getByLabel(name,{exact:true});
    const canvas=p.locator('.ccr-stage canvas[data-figures=blender]'),stage=p.locator('.ccr-stage');
    const camera=label('Camera angle'),bar=label('Rehearsal time');
    const ready=async(view,time)=>{
      await p.waitForFunction(({view,time})=>{
        const d=document.querySelector('.ccr-stage canvas[data-figures=blender]')?.dataset;
        return d?.view===view&&d.lifting==='false'&&d.detail!=='loading'&&
          (time===undefined||Math.abs(+d.time-time)<.001)&&window.__deviceRun.frames.at(-1)?.view===view;
      },{view,time});
      return p.evaluate(()=>window.__deviceRun.frames.at(-1));
    };
    const response=async(name,type='click')=>round(await p.evaluate(({name,type})=>{
      const w=window.__deviceRun,at=w.inputs.findLast(i=>i.name===name&&i.type===type)?.at;
      const next=w.frames.find(f=>f.at>=at);
      if(!next)throw new Error('No trusted input or subsequent frame for '+name);
      return next.at-at;
    },{name,type}));
    const item={id,views:[],switches:[]};
    report.checks.push(item);
    await p.addInitScript(install);
    await p.goto(url+'#play/'+id,{waitUntil:'domcontentloaded'});
    await canvas.waitFor();
    await ready('broadcast',0);
    item.render=await canvas.evaluate(c=>{
      const gl=c.getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');
      const render=gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER);
      return {renderer:render,version:gl.getParameter(gl.VERSION),joints:+c.dataset.joints,
        logicalScreen:[screen.width,screen.height],viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,
        status:document.visibilityState,firstSubmissionMs:window.__deviceRun.frames[0].at,readyMs:+c.dataset.readyMs};
    });
    console.log(id,JSON.stringify(item.render));
    assert.doesNotMatch(item.render.renderer,/swiftshader|llvmpipe|software|warp\b|basic render/i,'Hardware acceleration unavailable');
    assert.equal(item.render.status,'visible');
    item.coldHeap=await memory();
    await click('More tools');
    await click('Loop rehearsal');
    await label('Rehearsal speed').selectOption('1');
    assert.equal(await b('Loop rehearsal').getAttribute('aria-pressed'),'true');
    assert.equal(await label('Rehearsal speed').inputValue(),'1');
    item.duration=Number(await bar.getAttribute('max'));
    const views=['coach',id==='slant-flat'?'qb':'end','contact'];
    await camera.selectOption('coach');
    await ready('coach',0);
    await p.waitForTimeout(750);
    item.idleRedraws=await p.evaluate(async()=>{
      const w=window.__deviceRun,n=w.frames.length;
      await new Promise(r=>setTimeout(r,600));
      return w.frames.length-n;
    });
    item.startHeap=await memory();
    const cpuStart=await cpu();
    await click('Play rehearsal');
    await b('Pause rehearsal').waitFor();
    for(const [index,view] of views.entries()){
      if(index){
        await camera.selectOption(view);
        await ready(view);
        await p.waitForTimeout(650);
      }
      assert.equal(await b('Pause rehearsal').isVisible(),true);
      // Time each window in the browser. The simulation continues during angle changes.
      const windowFrames=await p.evaluate(async ms=>{
        const w=window.__deviceRun,start=performance.now(),offset=w.frames.length;
        await new Promise(r=>setTimeout(r,ms));
        return {frames:w.frames.slice(offset),seconds:(performance.now()-start)/1000,visible:document.visibilityState};
      },1000*(view==='coach'?seconds*2:seconds));
      const frames=windowFrames.frames.filter((f,i,a)=>!i||a[i-1].t!==f.t);
      assert.equal(windowFrames.visible,'visible');
      assert.ok(frames.length>1&&frames.every(f=>f.view===view&&f.surface==='grass'&&f.t>=0&&f.t<=item.duration+.001));
      const gaps=frames.slice(1).map((f,i)=>f.at-frames[i].at);
      const segment={view,seconds:round(windowFrames.seconds),advancedFrames:frames.length,
        submissionsPerSecond:round(frames.length/windowFrames.seconds),gapMs:stats(gaps),
        over50ms:gaps.filter(g=>g>50).length,wraps:frames.filter((f,i)=>i&&f.t<frames[i-1].t).length,
        drawCalls:stats(frames.map(f=>f.draws)),triangles:stats(frames.map(f=>f.triangles)),
        buffer:[frames[0].width,frames[0].height],heap:await memory()};
      assert.ok(segment.wraps>=1,'Need at least one real loop');
      item.views.push(segment);
      console.log(id,view,segment.submissionsPerSecond,'draws/s',JSON.stringify(segment.gapMs));
    }
    await click('Pause rehearsal');
    item.mainThreadTaskMs=round(1000*((await cpu())-cpuStart));
    item.firstSubmissionFromPlayMs=await response('Play rehearsal');
    item.postPlaybackHeap=await memory();
    await click('Loop rehearsal');
    // Inspect both ends of the clock via real keys, with a fresh 3D renderer at each end.
    const boards=[];
    for(const [key,t] of [['Home',-1],['End',item.duration],['Home',-1]]){
      await bar.press(key);
      const after=await ready('contact',t);
      const keyToDrawMs=await response('Rehearsal time','input');
      const selection=await stage.getAttribute('data-selected');
      await click('2D');
      const board=stage.locator('svg.ccr-sheet');
      await board.waitFor();
      const markers=await board.evaluate(svg=>[...svg.querySelectorAll('g[data-id],g[aria-label^="Defender "]')].map(g=>({
        id:g.dataset.id||g.getAttribute('aria-label'),transform:g.getAttribute('transform')
      })));
      assert.equal(new Set(markers.map(m=>m.id)).size,22);
      boards.push(markers);
      await click('3D');
      const settled=await ready('contact',t);
      assert.equal(await stage.getAttribute('data-selected'),selection);
      assert.equal(after.t,settled.t);
      const d=await canvas.evaluate(c=>({liftMs:+c.dataset.liftMs,setupMs:+c.dataset.readyMs}));
      item.switches.push({key,time:after.t,keyToDrawMs,first3DSubmissionMs:await response('3D'),...d,heap:await memory()});
    }
    assert.deepEqual(boards[0],boards[2]);
    item.movedMarkers=boards[1].filter((p,i)=>p.transform!==boards[0][i].transform).length;
    assert.equal(item.movedMarkers,22,'All 22 markers should move from pre-snap to whistle');
    const state=await p.evaluate(()=>window.__deviceRun);
    assert.ok(!state.hidden.includes('hidden'),'The timing tab was backgrounded');
    trace[id]=state;
    item.lastHeap=await memory();
    save();
  }finally{await ctx.close();}
}

// Playwright pages request focus emulation. A separate normal test tab
// in the same ephemeral browser can receive Chrome's native hidden signal.
async function nativeSwitch(browser){
  const c=await browser.newBrowserCDPSession();
  const page=await c.send('Target.createTarget',{url:'about:blank'});
  let other,serial=0;
  try{
    const {sessionId}=await c.send('Target.attachToTarget',{targetId:page.targetId,flatten:false});
    const child=(method,params={})=>new Promise((ok,fail)=>{
      const id=++serial;
      const clean=()=>{clearTimeout(timer);c.off('Target.receivedMessageFromTarget',receive);};
      const receive=e=>{
        if(e.sessionId!==sessionId)return;
        const m=JSON.parse(e.message);
        if(m.id!==id)return;
        clean();
        if(m.error)fail(new Error(m.error.message));else ok(m.result);
      };
      const timer=setTimeout(()=>{clean();fail(new Error(method+' timed out'));},20000);
      c.on('Target.receivedMessageFromTarget',receive);
      c.send('Target.sendMessageToTarget',{sessionId,message:JSON.stringify({id,method,params})})
        .catch(e=>{clean();fail(e);});
    });
    const read=async fn=>{
      const val=await child('Runtime.evaluate',{expression:'('+String(fn)+')()',returnByValue:true});
      if(val.exceptionDetails)throw new Error('Unable to read native tab state');
      return val.result.value;
    };
    const until=async fn=>{
      const start=Date.now();
      while(Date.now()-start<30000){
        const value=await read(fn);
        if(value)return value;
        await wait(100);
      }
      throw new Error('Timed out waiting for native tab');
    };
    await child('Network.enable');
    await child('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    await child('Page.navigate',{url:url+'#play/slant-flat'});
    const pos=await until(()=>{
      const button=document.querySelector('button[aria-label="Play rehearsal"]');
      if(!button||button.disabled||!document.querySelector('canvas[data-figures=blender]'))return;
      window.__native=[];
      document.addEventListener('visibilitychange',e=>window.__native.push({
        state:document.visibilityState,trusted:e.isTrusted,time:+document.querySelector('.ccr-stage').dataset.time
      }));
      button.scrollIntoView({block:'center'});
      const b=button.getBoundingClientRect();
      return {x:b.x+b.width/2,y:b.y+b.height/2};
    });
    for(const type of ['mousePressed','mouseReleased'])
      await child('Input.dispatchMouseEvent',{...pos,type,button:'left',clickCount:1});
    const before=await until(()=>+document.querySelector('.ccr-stage').dataset.time>.12
      &&+document.querySelector('.ccr-stage').dataset.time);
    const host=await c.send('Browser.getWindowForTarget',page);
    other=await c.send('Target.createTarget',{url:'about:blank'});
    const second=await c.send('Browser.getWindowForTarget',other);
    assert.equal(second.windowId,host.windowId);
    await c.send('Target.activateTarget',other);
    await wait(800);
    const hidden=await read(()=>document.visibilityState);
    await c.send('Target.activateTarget',page);
    await wait(350);
    const after=await read(()=>({events:window.__native,paused:!!document.querySelector('button[aria-label="Play rehearsal"]'),
      now:+document.querySelector('.ccr-stage').dataset.time,end:+document.querySelector('[aria-label="Rehearsal time"]').max}));
    await wait(600);
    const later=await read(()=>+document.querySelector('.ccr-stage').dataset.time);
    report.visibility={sameWindow:true,before,hidden,...after,later};
    console.log('Native switch',JSON.stringify(report.visibility));
    assert.equal(hidden,'hidden');
    assert.deepEqual(after.events.map(e=>[e.state,e.trusted]),[['hidden',true],['visible',true]]);
    assert.ok(after.paused&&later===after.now&&after.now<after.end,'Tab did not stay paused before the whistle');
  }finally{
    if(other)await c.send('Target.closeTarget',other);
    await c.send('Target.closeTarget',page);
    await c.detach();
  }
}

(async()=>{
  const browser=await chromium.launch({headless:false,executablePath,
    args:['--disable-background-networking','--window-position=-22000,-22000','--window-size=1280,960']});
  report.browser=browser.version();
  try{
    await nativeSwitch(browser);
    save();
    for(const id of ['inside-zone@1','slant-flat'])await exercise(browser,id);
    assert.deepEqual(report.faults,[]);
    report.completed=true;
    console.log('Complete',report.sha256);
  }catch(e){
    report.faults.push(e.name);
    throw e;
  }finally{
    report.finished=new Date().toISOString();save();
    await browser.close();
  }
})().catch(e=>{console.error(e.stack?.slice(0,760));process.exitCode=1;});
