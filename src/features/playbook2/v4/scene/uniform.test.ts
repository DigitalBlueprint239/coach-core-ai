import { ShaderLib, Texture, Vector4, type WebGLRenderer, type WebGLProgramParametersWithUniforms } from 'three';
import { describe, expect, it } from 'vitest';
import { newZoneRehearsal } from '../../../../football-core/zoneRehearsal';
import { buildProfile, shirtPositions, syntheticNumber } from './uniform';
import { uniformMaterial } from './uniformMaterial';

describe('display-only practice uniforms',() => {
  it('assigns a distinct two-digit number for every role and leaves unknowns blank',() => {
    const numbers = shirtPositions.map(([,number]) => number);
    expect(shirtPositions.length).toBeLessThanOrEqual(32);
    expect(numbers.every(n => n >= 10 && n <= 99)).toBe(true);
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(syntheticNumber('QB',false)).toBeUndefined();
    expect(syntheticNumber('unlisted',true)).toBeUndefined();
    expect(syntheticNumber('constructor',false)).toBeUndefined();
  });

  it('keeps the number keyed to position on both sides of the study',() => {
    const strong = newZoneRehearsal('synthetic','strong');
    const weak = newZoneRehearsal('synthetic','weak');
    for (const draft of [strong,weak]) {
      const attack = draft.players.map(p => syntheticNumber(p.role,true));
      const defense = draft.defense!.defenders.map(p => syntheticNumber(p.role,false));
      expect(attack.concat(defense)).not.toContain(undefined);
      expect(new Set([...attack,...defense]).size).toBe(22);
      expect(attack[draft.players.findIndex(p => p.role === 'QB')]).toBe(12);
      expect(attack[draft.players.findIndex(p => p.role === 'RB')]).toBe(28);
    }
    expect(buildProfile('RG')).toBe('line');
    expect(buildProfile('RB')).toBe('regular');
    expect(buildProfile('CB-W')).toBe('light');
  });

  it('updates the atlas cell on a reused skeleton and binds the same shader to first-person gloves',() => {
    const atlas = new Texture();
    const { material, dress } = uniformMaterial(atlas,false);
    const shader = { vertexShader: ShaderLib.phong.vertexShader, fragmentShader: ShaderLib.phong.fragmentShader,
      uniforms: {} } as WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader,{} as WebGLRenderer);
    expect(shader.vertexShader).toContain('vCloth=vec4(position,surfaceType)');
    expect(shader.fragmentShader).toContain('texture2D(map,');
    expect(shader.fragmentShader).toContain('reflect(-V,normal)');
    const kit: Vector4 = shader.uniforms.kit.value;
    dress('QB',true);
    const qb = kit.clone();
    expect(qb.z).toBe(1);
    expect(qb.w).toBe(1);
    dress('RB',true);
    expect(kit.equals(qb)).toBe(false);
    dress('MIKE',false);
    expect(kit.z).toBe(0);
    expect(kit.w).toBe(1);
    dress('missing',false);
    expect(kit.w).toBe(0);
    dress('QB',true);
    expect(kit.equals(qb)).toBe(true);
    const eye = uniformMaterial(atlas,true);
    expect(eye.material.map).toBe(atlas);
    expect(eye.material.customProgramCacheKey()).toBe(material.customProgramCacheKey());
  });
});
