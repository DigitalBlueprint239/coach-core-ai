// From the repo root, run against a packaged team demo in CC_LIVE_OUTPUT.
// All probes use the public UI and the renderer's existing post-draw markers.
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.CC_PLAYWRIGHT_ROOT||process.cwd()]}));
const fs=require('node:fs'),assert=require('node:assert/strict');
const {resolve}=require('node:path'),{pathToFileURL}=require('node:url');
const {createHash}=require('node:crypto');
const os=require('node:os');
const file=resolve(process.env.CC_LIVE_OUTPUT,'Coach-Core-Team.html');
const software=process.argv.includes('--swiftshader');
const out=resolve(process.env.CC_LIVE_OUTPUT,'perf',software?'swiftshader':'.');
fs.mkdirSync(out,{recursive:true});
const link=pathToFileURL(file).href+'#play/slant-flat';
const viewport={width:1250,height:846};
const report={
  generatedAt:new Date().toISOString(),sha256:createHash('sha256').update(fs.readFileSync(file)).digest('hex'),
  page:'#play/slant-flat',viewport,deviceScaleFactor:1,speed:1,packageBytes:fs.statSync(file).size,
  host:{platform:os.platform(),release:os.release(),arch:os.arch(),cpu:os.cpus()[0]?.model,
    logicalCores:os.cpus().length,memoryGiB:Math.round(os.totalmem()/2**30)},
  methodology:[
    'Headless Chrome offline. Two live 1x passes per surface, same open inspector and broadcast angle. Grass then Tactical, repeat both in reverse order.',
    'Times in milliseconds from navigationStart. Input at click dispatch, draw after renderer submission as observed via data-time. Display scanout and GPU completion are unmeasured.',
    'rAF gaps measure browser callbacks. Motion gaps include only new rendered model times. Percentiles use nearest rank. Small sample tails can equal the worst frame.',
    'Heap and backing storage from CDP Runtime.getHeapUsage. Excludes GPU and browser process memory. Task time covers main thread work including probe and control overhead.',
    'Warm 3D timing separates click to first submission from the camera lift. Cold includes opening the self-contained local page. These are launches within one browser process.',
    'Orientation checks use viewport changes. Context recovery uses the app’s 2D fallback and a manual 3D retry.'
  ],playback:[],smoke:{},faults:[],
};
const traces={};
const round=n=>Math.round(n*100)/100;
function stats(values){
  if(!values.length)return {n:0};
  const v=[...values].sort((a,b)=>a-b);
  const at=q=>round(v[Math.ceil(q*v.length)-1]);
  return {n:v.length,min:round(v[0]),median:at(.5),p95:at(.95),p99:at(.99),worst:at(1)};
}
const gaps=times=>stats(times.slice(1).map((t,i)=>t-times[i]));
function write(){
  for(const [name,obj] of [['results',report],['trace',traces]])
    fs.writeFileSync(resolve(out,name+'.json'),JSON.stringify(obj,null,2)+'\n');
}

// Installed before the app mounts. Never replace its animation clock or
// force WebGL reads. The idle observation runs with no probe rAF loop.
function install(){
  const probe=window.__ccPerf={draws:[],clicks:[],raf:[],visibility:[]};
  document.addEventListener('input',e=>{
    if(e.target.getAttribute('aria-label')==='Rehearsal time')
      probe.clicks.push({at:performance.now(),name:'Scrub',trusted:e.isTrusted});
  },true);
  document.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b)return;
    probe.clicks.push({at:performance.now(),name:b.getAttribute('aria-label')||b.textContent.trim(),trusted:e.isTrusted});
    if(b.getAttribute('aria-label')==='Play rehearsal'){
      const tick=t=>{
        probe.raf.push(t);
        const play=document.querySelector('.ccr-play');
        if(play?.getAttribute('aria-label')==='Pause rehearsal')requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  },true);
  document.addEventListener('visibilitychange',()=>probe.visibility.push({at:performance.now(),state:document.visibilityState}));
  new MutationObserver(records=>{
    for(const {target:c} of records){
      if(c.tagName!=='CANVAS'||!c.dataset.figures)continue;
      const d=c.dataset;
      probe.draws.push({at:performance.now(),time:Number(d.time),surface:d.surface,view:d.view,
        draws:Number(d.draws),triangles:Number(d.triangles),close:Number(d.closePlayers),detail:d.detail||'base',
        width:c.width,height:c.height,readyMs:Number(d.readyMs),liftMs:Number(d.liftMs),lifting:d.lifting==='true'});
    }
  }).observe(document,{subtree:true,attributes:true,attributeFilter:['data-time']});
}

(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CC_CHROME_PATH,
    args:['--disable-background-networking','--enable-unsafe-swiftshader',...(software?['--use-angle=swiftshader']:[])]});
  report.browser=browser.version();
  try{
    const context=await browser.newContext({viewport,offline:true,deviceScaleFactor:1});
    const p=await context.newPage();
    p.setDefaultTimeout(45000);
    p.on('pageerror',e=>report.faults.push(e.message.slice(0,200)));
    p.on('request',r=>{if(/^https?:/.test(r.url()))report.faults.push('Unexpected external request');});
    const cdp=await p.context().newCDPSession(p);
    await cdp.send('Performance.enable');
    const memory=async()=>{
      const h=await cdp.send('Runtime.getHeapUsage');
      return {usedMiB:round(h.usedSize/1048576),totalMiB:round(h.totalSize/1048576),
        backingStorageMiB:round(h.backingStorageSize/1048576)};
    };
    const tasks=async()=>(await cdp.send('Performance.getMetrics')).metrics.find(m=>m.name==='TaskDuration')?.value;
    const button=name=>p.getByRole('button',{name,exact:true});
    const click=name=>button(name).click();
    const camera=p.getByLabel('Camera angle',{exact:true});
    const speed=p.getByLabel('Rehearsal speed',{exact:true});
    const bar=p.getByLabel('Rehearsal time',{exact:true});
    const stage=p.locator('.ccr-stage');
    const canvas=stage.locator('canvas[data-figures="blender"]');
    const last=()=>p.evaluate(()=>window.__ccPerf.draws.at(-1));
    const ready=async(view='broadcast',surface,time)=>{
      await p.waitForFunction(({view,surface,time})=>{
        const c=document.querySelector('.ccr-stage canvas[data-figures=blender]');
        const d=c?.dataset;
        return c?.width>0&&d.view===view&&d.lifting==='false'&&d.detail!=='loading'&&
          (!surface||d.surface===surface)&&(time===undefined||Math.abs(+d.time-time)<.001);
      },{view,surface,time});
      return last();
    };
    const latency=async(name,frame)=>{
      const event=await p.evaluate(name=>window.__ccPerf.clicks.findLast(c=>c.name===name),name);
      assert.ok(event?.trusted&&frame.at>=event.at,'Missing trusted input or draw for '+name);
      return {inputAt:event.at,drawAt:frame.at,ms:round(frame.at-event.at)};
    };
    const idle=async()=>{
      const cpu=await tasks();
      const sample=await p.evaluate(async()=>{
        const probe=window.__ccPerf,at=performance.now(),count=probe.draws.length;
        await new Promise(r=>setTimeout(r,1000));
        return {elapsedMs:performance.now()-at,redraws:probe.draws.length-count};
      });
      return {...sample,mainThreadTaskMs:round(1000*((await tasks())-cpu))};
    };
    await p.addInitScript(install);
    await p.goto(link,{waitUntil:'domcontentloaded'});
    await canvas.waitFor();
    const cold=await ready('broadcast','grass');
    report.cold=await p.evaluate(()=>{
      const nav=performance.getEntriesByType('navigation')[0];
      const first=window.__ccPerf.draws[0];
      return {domContentLoadedMs:nav.domContentLoadedEventEnd,firstDrawMs:first.at,sceneReadyMs:first.readyMs};
    });
    report.cold.settledDrawMs=cold.at;
    report.cold.cameraLiftMs=cold.liftMs;
    report.cold.heap=await memory();
    report.graphics=await canvas.evaluate(c=>{
      const gl=c.getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');
      return {renderer:gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER),
        vendor:gl.getParameter(ext?.UNMASKED_VENDOR_WEBGL??gl.VENDOR),version:gl.getParameter(gl.VERSION),
        antialias:gl.getContextAttributes().antialias,joints:Number(c.dataset.joints)};
    });
    report.graphics.swiftShader=/swiftshader/i.test(report.graphics.renderer);
    if(software)assert.equal(report.graphics.swiftShader,true,'SwiftShader requested but unavailable');
    console.log('Renderer',report.graphics.renderer,'first draw',round(report.cold.firstDrawMs),'ms');
    await click('Inspect');
    await button('Tactical 3D').waitFor();
    await speed.selectOption('1');
    await click('Restart at snap');
    await ready('broadcast','grass',0);
    const duration=Number(await bar.getAttribute('max'));
    // Use the real 2D / 3D switch to re-open a warm model before timing.
    await click('2D');
    await stage.locator('svg').first().waitFor();
    await click('3D');
    const settled=await ready('broadcast','grass',0);
    const warm=await latency('3D',settled);
    const first=await p.evaluate(t=>window.__ccPerf.draws.find(d=>d.at>=t),warm.inputAt);
    report.warm3D={...warm,firstDrawAfterClickMs:round(first.at-warm.inputAt),
      sceneReadyMs:first.readyMs,cameraLiftMs:settled.liftMs};
    for(const [index,surface] of ['grass','tactical','tactical','grass'].entries()){
      if(index){
        const previous=report.playback[index-1].surface;
        await click('Restart at snap');
        await ready('broadcast',previous,0);
        if(surface!==previous){
          await click('Tactical 3D');
          const draw=await ready('broadcast',surface,0);
          if(index===1)report.tacticalSwitch=await latency('Tactical 3D',draw);
        }
      }
      assert.equal(await button('Inspect').getAttribute('aria-pressed'),'true');
      assert.equal(await speed.inputValue(),'1');
      await p.waitForTimeout(300);
      const start=await last(),before=await memory();
      const rest=await idle();
      const cpu=await tasks();
      await click('Play rehearsal');
      await ready('broadcast',surface,duration);
      const mainThreadTaskMs=round(((await tasks())-cpu)*1000);
      const trace=await p.evaluate(()=>{
        const {clicks,draws,raf}=window.__ccPerf;
        const event=clicks.findLast(e=>e.name==='Play rehearsal');
        return {event,draws:draws.filter(d=>d.at>=event.at),raf:raf.filter(t=>t>=event.at)};
      });
      assert.ok(trace.event.trusted);
      const frames=trace.draws.filter((d,i,list)=>d.time>(list[i-1]?.time??0));
      assert.ok(frames.length>1&&frames.every(d=>d.surface===surface&&d.view==='broadcast'));
      assert.ok(frames.every(d=>d.width===start.width&&d.height===start.height));
      const end=frames.at(-1),at=trace.event.at;
      const pass=index<2?'first':'repeat';
      const sample={surface,pass,mainThreadTaskMs,framebuffer:[start.width,start.height],modelSeconds:duration,
        inputAt:at,firstSubmittedAt:trace.draws[0].at,firstMotionAt:frames[0].at,whistleAt:end.at,
        firstSubmissionMs:round(trace.draws[0].at-at),firstMotionMs:round(frames[0].at-at),
        elapsedMs:round(end.at-at),motionFps:round(frames.length*1000/(end.at-at)),
        rafGapsMs:gaps(trace.raf),motionGapsMs:gaps(frames.map(d=>d.at)),
        draws:stats(frames.map(d=>d.draws)),triangles:stats(frames.map(d=>d.triangles)),
        detailedPlayers:stats(frames.map(d=>d.close)),heap:{before,after:await memory()},idle:rest};
      report.playback.push(sample);
      traces[surface+'-'+pass]=trace;
      console.log(surface,sample.motionFps,'motion fps',sample.motionGapsMs,'idle draws',rest.redraws);
      write();
    }
    for(const sample of report.playback)assert.deepEqual(sample.framebuffer,report.playback[0].framebuffer);
    // Separate smoke checks. Playwright can force focus in headless
    // Chrome, preventing genuine hidden events even with a second tab.
    const other=await context.newPage();
    await p.bringToFront();
    await click('Restart at snap');
    await ready('broadcast','grass',0);
    await click('Play rehearsal');
    await p.waitForFunction(()=>+document.querySelector('.ccr-stage').dataset.time>.18);
    await other.bringToFront();
    await new Promise(r=>setTimeout(r,350));
    await p.bringToFront();
    await other.close();
    const events=await p.evaluate(()=>window.__ccPerf.visibility);
    const native=events.some(e=>e.state==='hidden');
    if(!native){
      // Check the listener in isolation. This is deliberately marked
      // synthetic and never counts as a native tab transition.
      await p.evaluate(()=>{
        Object.defineProperty(document,'hidden',{value:true,configurable:true});
        try{document.dispatchEvent(new Event('visibilitychange'));}
        finally{delete document.hidden;}
      });
    }
    await p.waitForTimeout(200);
    const paused=await button('Play rehearsal').isVisible();
    const from=Number(await bar.inputValue());
    await p.waitForTimeout(450);
    const to=Number(await bar.inputValue());
    report.smoke.visibility={events,native,source:native?'tab':'synthetic handler only',paused,from,to};
    assert.ok(paused&&from===to&&from<duration,'Play did not stay paused after visibility loss');
    await ready('broadcast','grass',to);
    write();
    report.smoke.viewport=[];
    for(const size of [{width:390,height:844},{width:844,height:390},viewport]){
      const baseline=(await last()).at;
      await p.setViewportSize(size);
      await p.waitForFunction(at=>{
        const c=document.querySelector('.ccr-stage canvas[data-figures=blender]');
        return window.__ccPerf.draws.at(-1).at>at&&c?.clientWidth>0&&c?.clientHeight>0&&
          c.width===c.clientWidth&&c.height===c.clientHeight;
      },baseline);
      const draw=await ready('broadcast','grass',to);
      report.smoke.viewport.push({size,draw});
    }
    write();
    report.smoke.camera=[];
    for(const view of ['qb','contact','broadcast']){
      await camera.selectOption(view);
      report.smoke.camera.push(await ready(view,'grass',to));
    }
    write();
    const lost=await canvas.evaluate(c=>{
      const ext=c.getContext('webgl2').getExtension('WEBGL_lose_context');
      if(!ext)return false;
      ext.loseContext();
      return true;
    });
    if(lost){
      await p.locator('.ccr-stage[data-view="2d"] svg').first().waitFor();
      const fallback=Number(await bar.inputValue());
      assert.ok(await button('Play rehearsal').isVisible()&&Math.abs(fallback-to)<.001);
      await click('3D');
      const retry=await ready('broadcast','grass',to);
      report.smoke.contextLoss={fallbackSeconds:fallback,retry,latency:await latency('3D',retry)};
    }else report.smoke.contextLoss={unsupported:'WEBGL_lose_context unavailable'};
    report.smoke.scrub=[];
    for(const [key,t] of [['End',duration],['Home',-1],['End',duration]]){
      await bar.press(key);
      const draw=await ready('broadcast','grass',t);
      report.smoke.scrub.push({key,seconds:draw.time,latency:await latency('Scrub',draw)});
    }
    assert.deepEqual(report.faults,[]);
    report.completed=true;
    console.log('Smoke checks',Object.keys(report.smoke),'visibility',report.smoke.visibility);
  }catch(e){
    report.faults.push(e.message.slice(0,400));
    throw e;
  }finally{
    write();
    await browser.close();
  }
})().catch(e=>{console.error(e.stack?.slice(0,1050));process.exitCode=1;});
