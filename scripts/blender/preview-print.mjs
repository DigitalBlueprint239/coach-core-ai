// Optional. Regenerate the archived Blender QB artwork after changing the
// web uniform atlas. Run from the repository root using the browser test env.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const { chromium } = createRequire(resolve(process.env.CC_PLAYWRIGHT_ROOT ?? '.', 'package.json'))('playwright-core');
const { outputFiles } = await build({
  stdin: {
    contents: `
      import { jerseyAtlas } from './src/features/playbook2/v4/scene/jerseyAtlas';
      import { shirtPositions } from './src/features/playbook2/v4/scene/uniform';
      const cell = shirtPositions.findIndex(([role]) => role === 'QB');
      const surface = jerseyAtlas().image;
      const pixels = surface.getContext('2d').getImageData(cell%8*256, Math.floor(cell/8)*256, 256,256);
      const c = document.querySelector('canvas').getContext('2d');
      const rgb = pixels.data;
      for (let i = 0; i < rgb.length; i += 4) {
        const coverage = rgb[i]/255, keyline = rgb[i+1]/255, outline = rgb[i+2]/255;
        for (let k = 0; k < 3; k++) {
          rgb[i+k] = coverage*[14,39,90][k]+keyline*[195,158,83][k]+outline*[10,23,58][k]+
            (1-coverage-keyline-outline)*[237,243,250][k];
        }
      }
      c.fillStyle = '#edf3fa';
      c.fillRect(0,0,512,256);
      c.putImageData(pixels,0,0);
      c.putImageData(pixels,256,0,0,51,256,205);
    `,
    resolveDir: process.cwd(),
  },
  bundle: true, write: false, format: 'iife',
});
const browser = await chromium.launch({ executablePath:process.env.CC_CHROME_PATH, headless:true });
try {
  const page = await browser.newPage({ offline:true });
  await page.setContent('<canvas width="512" height="256"></canvas>');
  await page.addScriptTag({ content:outputFiles[0].text });
  const url = await page.locator('canvas').evaluate(el => el.toDataURL('image/png'));
  await writeFile(new URL('qb-print.png', import.meta.url), Buffer.from(url.split(',')[1], 'base64'));
} finally { await browser.close(); }
