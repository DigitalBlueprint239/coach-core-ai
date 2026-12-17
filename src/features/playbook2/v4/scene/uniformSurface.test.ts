import { DataTexture, NoColorSpace, ShaderLib, Texture, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { uniformMaterial } from './uniformMaterial';

function prepare(eye: boolean) {
  const atlas = new Texture();
  const { material } = uniformMaterial(atlas, eye);
  const shader = {
    vertexShader: ShaderLib.phong.vertexShader, fragmentShader: ShaderLib.phong.fragmentShader, uniforms: {},
  } as WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as WebGLRenderer);
  return { shader, dispose: () => { material.dispose(); atlas.dispose(); } };
}

describe('live kit shading', () => {
  it.each([false, true])('binds fabric relief before direct lighting and baked cavities after lighting (eye %s)', eye => {
    const { shader, dispose } = prepare(eye);
    try {
      expect(shader.vertexShader).toContain('attribute float cavity;');
      expect(shader.vertexShader).toContain('vCavity = cavity > 0. ? cavity : 1.');
      // Keep Three.js hook upgrades from silently dropping a material layer.
      let last = -1;
      for (const marker of [
        '#include <color_fragment>', 'textureGrad(kitFabric', 'texture2D(map,',
        '#include <normal_fragment_begin>', 'dFdx(height)', '#include <lights_fragment_begin>',
        '#include <lights_fragment_end>', 'reflectedLight.indirectDiffuse *= contactLight',
        'vec3 outgoingLight =', 'reflect(-V,normal)', '#include <opaque_fragment>',
      ]) {
        const at = shader.fragmentShader.indexOf(marker);
        expect(at, marker).toBeGreaterThan(last);
        last = at;
      }
    } finally {
      dispose();
    }
  });

  it('uses one compact linear tile with three independently varying material channels', () => {
    const { shader, dispose } = prepare(false);
    try {
      const tile = shader.uniforms.kitFabric.value as DataTexture;
      const { data, width, height } = tile.image;
      if (!(data instanceof Uint8Array)) throw new Error('Expected a packed fabric tile');
      expect(tile.colorSpace).toBe(NoColorSpace);
      expect(data.byteLength).toBeLessThanOrEqual(256 * 256 * 4);
      const sums = [0, 0, 0], minima = [255, 255, 255], maxima = [0, 0, 0];
      let distinct = 0;
      for (let i = 0; i < data.length; i += 4) {
        for (let slot = 0; slot < 3; slot++) {
          const n = data[i + slot];
          sums[slot] += n;
          minima[slot] = Math.min(minima[slot], n);
          maxima[slot] = Math.max(maxima[slot], n);
        }
        if (data[i] !== data[i+1] && data[i] !== data[i+2] && data[i+1] !== data[i+2]) distinct++;
      }
      expect(distinct).toBeGreaterThan(width * height * .8);
      for (let slot = 0; slot < 3; slot++) {
        expect(maxima[slot] - minima[slot]).toBeGreaterThan(90);
        // Distant mip levels should converge to neutral, not tint the player.
        expect(Math.abs(sums[slot] / (width * height) - 127.5)).toBeLessThan(10);
      }
    } finally {
      dispose();
    }
  });
});
