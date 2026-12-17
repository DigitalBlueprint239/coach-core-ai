// Run from the repo root after npm ci. Uses the lockfile's esbuild and the
// same CC_CHROME_PATH / CC_PLAYWRIGHT_ROOT options as check-v4-browser.mjs.
// Isolated GPU smoke test. No Firebase, network, saved browser profile or fixtures.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const root = resolve(process.env.CC_PLAYWRIGHT_ROOT ?? '.');
const { chromium } = createRequire(resolve(root, 'package.json'))('playwright-core');
const { outputFiles } = await build({
  stdin: {
    contents: `
      import { createRoot } from 'react-dom/client';
      import { teachingMotion } from './src/football-core/teachingMotion';
      import FieldScene from './src/features/playbook2/v4/scene/FieldScene';
      import { newZoneRehearsal, resolveRehearsal } from './src/football-core/zoneRehearsal';

      const root = createRoot(document.querySelector('main'));
      const play = newZoneRehearsal('synthetic-team'), model = resolveRehearsal(play);
      window.change = (t, camera = 'coach') => {
        root.render(t === null ? null :
          <FieldScene box play={play} model={model} motion={teachingMotion(play, model, t, true)} {...model.sample(t)} paths={model.paths}
            time={t} selected="p7" camera={camera} clean={camera==="exchange"} hidePaths={false}
            onSelect={id => { window.picked = id; }}
            onFailure={() => { window.failures++; }}
            onReady={() => { window.ready.push(performance.now() - window.start); }}
          />);
      };
      window.start = performance.now();
      window.change(0);
    `,
    loader: 'tsx',
    resolveDir: process.cwd(),
  },
  bundle: true,
  loader: { '.glb': 'dataurl' },
  write: false,
  platform: 'browser',
  format: 'iife',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
});

const browser = await chromium.launch({
  executablePath: process.env.CC_CHROME_PATH,
  headless: true,
  args: ['--disable-background-networking'],
});
try {
  const page = await browser.newPage({ viewport: { width: 990, height: 518 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    errors.push('Unexpected request');
    return route.abort();
  });
  await page.setContent('<style>body{margin:0}main{width:100vw;height:100vh}</style><main></main>');
  await page.evaluate(() => {
    window.counts = {};
    window.paints = [];
    window.ready = [];
    window.failures = 0;
    const api = WebGL2RenderingContext.prototype;
    for (const type of ['Buffer', 'Texture', 'Program', 'Shader', 'VertexArray', 'Framebuffer', 'Renderbuffer']) {
      const created = 'create' + type, deleted = 'delete' + type;
      const create = api[created], release = api[deleted];
      const counts = window.counts[type] = { created: 0, deleted: 0 };
      api[created] = function (...args) {
        const v = create.apply(this, args);
        if (v) counts.created++;
        return v;
      };
      api[deleted] = function (...args) {
        if (args[0]) counts.deleted++;
        return release.apply(this, args);
      };
    }
    // One annotation pass follows each 3D draw. This times submission, not the
    // GPU fence or physical display refresh. Instrumentation adds some overhead.
    const proto = CanvasRenderingContext2D.prototype;
    const clear = proto.clearRect;
    proto.clearRect = function (...args) {
      window.paints.push(performance.now());
      return clear.apply(this, args);
    };
  });
  await page.addScriptTag({ content: outputFiles[0].text });
  await page.waitForFunction(() => window.ready.length || window.failures);
  assert.equal(await page.evaluate(() => window.failures), 0, 'WebGL2 scene unavailable');
  await page.waitForTimeout(1100);
  const lift = await page.evaluate(() => {
    const gl = document.querySelector('canvas').getContext('webgl2');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      figures: document.querySelector('canvas').dataset.figures,
      joints: Number(document.querySelector('canvas').dataset.joints),
      illustrativeFit: true,
      renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'undisclosed',
      mountToReadyMs: Math.round(window.ready[0]),
      liftMs: Math.round(window.paints.at(-1) - window.paints[0]),
      drawCount: window.paints.length,
    };
  });
  await page.waitForTimeout(500);
  assert.equal(lift.figures, 'blender', 'The Blender kit must load');
  assert.equal(lift.joints,17,'The complete skin must be loaded');
  const idleDraws = await page.evaluate(() => window.paints.length) - lift.drawCount;
  assert.equal(idleDraws, 0, 'Idle 3D view kept rendering');
  const measure = camera => page.evaluate(async camera => {
    window.change(0,camera);
    await new Promise(r=>setTimeout(r,1000));
    window.paints.length = 0;
    for (let i = 0; i < 180; i++) {
      window.change((i % 120) / 110,camera);
      await new Promise(requestAnimationFrame);
    }
    await new Promise(r => setTimeout(r, 120));
    const gaps = window.paints.map((t, i, a) => t - a[i - 1]).slice(1).sort((a, b) => a - b);
    const quantile = p => Number(gaps[Math.floor(gaps.length * p)]?.toFixed(1));
    return { updates: 180, submissions: window.paints.length, medianMs: quantile(.5), p95Ms: quantile(.95) };
  },camera);
  const cadence = await measure("coach");
  const exchange = await measure("exchange");
  assert.ok(cadence.submissions > 1 && exchange.submissions > 1);
  const remove = async () => {
    await page.evaluate(() => window.change(null));
    await page.waitForFunction(() => !document.querySelector('canvas'));
  };
  await remove();
  // Unmount during the lift. A lost context should call the fallback exactly once.
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => {
      window.start = performance.now();
      window.change(.4);
    });
    await page.waitForFunction(n => window.ready.length === n, i + 2);
    await page.waitForTimeout(100);
    await remove();
  }
  const resources = await page.evaluate(() => window.counts);
  assert.equal(await page.evaluate(() => window.failures), 0);
  await page.evaluate(() => window.change(0));
  await page.waitForFunction(() => window.ready.length === 5);
  const canLose = await page.evaluate(() => {
    const ext = document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context');
    ext?.loseContext();
    return !!ext;
  });
  if (canLose) await page.waitForFunction(() => window.failures === 1);
  await remove();
  assert.deepEqual(errors, []);
  const failures = await page.evaluate(() => window.failures);
  assert.equal(failures, canLose ? 1 : 0);
  console.log(JSON.stringify({
    browser: 'Chrome ' + browser.version(), viewport: page.viewportSize(), dpr: 1,
    ...lift, idleDrawsOver500Ms: idleDraws, cadence, exchange, remountsInterrupted: 3,
    webglLossFallback: canLose ? 'called once' : 'extension unavailable',
    explicitResourceCallsAcrossFourMounts: resources,
    limits: 'One local renderer. Intervals are submission times. Driver memory, GPU completion, app loading and mobile hardware are unmeasured. Context disposal may release additional resources.',
  }, null, 2));
} finally {
  await browser.close();
}
