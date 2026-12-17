import { readFileSync } from 'node:fs';
import {
  Bone, BufferGeometry, DataTexture, Float32BufferAttribute, Group, InterleavedBuffer, InterleavedBufferAttribute,
  LinearMipmapLinearFilter, Matrix4, MeshDepthMaterial, MeshStandardMaterial, RepeatWrapping, ShaderLib,
  Skeleton, SkinnedMesh, Texture, Uint16BufferAttribute, type WebGLProgramParametersWithUniforms, type WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it, vi } from 'vitest';
import { makeAthletes, unpackAthlete } from './athlete';
import { JOINTS } from './body';
import { buildFootwork } from './footwork';
import { surfaces, uniformMaterial } from './uniformMaterial';

vi.mock('./jerseyAtlas', () => ({ jerseyAtlas: () => new Texture() }));

// Three triangles overlap in bind space. Two carry separate UV charts and
// the third represents an older asset with no authored texture coordinates.
function fixture() {
  const scene = new Group();
  const bones = JOINTS.map(name => Object.assign(new Bone(), { name }));
  bones[0].add(...bones.slice(1));
  const rig = new Skeleton(bones);
  scene.add(bones[0]);
  for (const name of ['Jersey', 'Glove', 'Pants']) {
    const g = new BufferGeometry();
    g.setAttribute('position',new Float32BufferAttribute([0,0,0, 1,0,0, 0,1,0],3));
    g.setAttribute('normal',new Float32BufferAttribute([0,0,1, 0,0,1, 0,0,1],3));
    const joint = JOINTS.indexOf(name === 'Glove' ? 'WristL' : 'Pelvis');
    g.setAttribute('skinIndex',new Uint16BufferAttribute([joint,0,0,0, joint,0,0,0, joint,0,0,0],4));
    g.setAttribute('skinWeight',new Float32BufferAttribute([1,0,0,0, 1,0,0,0, 1,0,0,0],4));
    if (name === 'Jersey') g.setAttribute('uv',new Float32BufferAttribute([.5,-1, 1.5,0, .5,0],2));
    if (name === 'Glove') {
      const buffer = new InterleavedBuffer(new Uint8Array([42,0,255, 42,51,102, 42,204,153]),3);
      g.setAttribute('uv',new InterleavedBufferAttribute(buffer,2,1,true));
      g.setIndex([0,2,1]);
    }
    const mesh = new SkinnedMesh(g,new MeshStandardMaterial({ name }));
    mesh.bind(rig);
    scene.add(mesh);
  }
  return unpackAthlete(scene);
}

function compileInputs(atlas: Texture, eye: boolean, supplied?: Texture) {
  const { material } = uniformMaterial(atlas, eye, supplied);
  const shader = {
    vertexShader: ShaderLib.phong.vertexShader, fragmentShader: ShaderLib.phong.fragmentShader, uniforms: {},
  } as WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader,{} as WebGLRenderer);
  return { shader, tile: shader.uniforms.kitFabric.value as DataTexture };
}

describe('player studio surface detail', () => {
  it('transports every authored UV from the shipped GLB without a generated fallback', async () => {
    const bytes = readFileSync('src/features/playbook2/v4/scene/athlete.glb');
    const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer,'');
    const authored: number[] = [], slots = new Set<string>();
    scene.traverse(object => {
      if (!(object instanceof SkinnedMesh)) return;
      const { position, uv } = object.geometry.attributes;
      slots.add(object.material.name);
      expect(uv.count).toBe(position.count);
      for (let i = 0; i < uv.count; i++) authored.push(uv.getX(i),uv.getY(i));
    });
    expect(slots).toEqual(new Set(Object.keys(surfaces)));
    const merged = unpackAthlete(scene);
    expect(merged.uvs).toEqual(authored);
    expect(merged.uvs.every(Number.isFinite)).toBe(true);
    expect(merged.layout).toHaveLength(JOINTS.length);
  });

  it('retains seams, repeat ranges and normalized UVs while projecting old primitives', () => {
    const asset = fixture();
    expect(asset.uvs).toEqual([.5,-1, 1.5,0, .5,0, 0,1, .2,.4, .8,.6, .5,1, 1.5,1, .5,0]);
    expect(asset.faces).toEqual([0,1,2, 3,5,4, 6,7,8]);
    expect(asset.arms).toEqual([3,5,4]);
    expect(asset.surfaceIDs.slice(3,6)).toEqual(Array(3).fill(surfaces.Glove));
  });

  it('shares the UV buffer across body profiles, teams and the indexed eye-camera arms', () => {
    const group = new Group();
    const players = makeAthletes(group, fixture(), new MeshDepthMaterial());
    const at = { x: 0, y: 0 };
    for (const role of ['QB','LG','CB-W','QB']) {
      const feet = buildFootwork(() => ({ at, heading: 0 }),0,role)(0);
      players.pose(new Matrix4(), { role, at, facing: 0, feet, time: 0, attack: role !== 'CB-W', contacts: [] },
        group.children.length === 3);
    }
    const geometry = group.children.map(o => (o as SkinnedMesh).geometry);
    expect(geometry).toHaveLength(4);
    expect(geometry[0].attributes.uv.count).toBe(9);
    expect(geometry.every(g => g.attributes.uv === geometry[0].attributes.uv)).toBe(true);
    expect(geometry[1].attributes.position).not.toBe(geometry[0].attributes.position);
    expect(Array.from(geometry[3].index!.array)).toEqual([3,5,4]);
  });

  it('uses the map UVs for detail, preserves the number atlas and shares one mipmapped tile', () => {
    const atlas = new Texture();
    const { shader, tile } = compileInputs(atlas,false);
    expect(shader.vertexShader).toContain('#include <uv_vertex>');
    expect(shader.fragmentShader).toContain('vMapUv * 12.5');
    expect(shader.fragmentShader).toContain('textureGrad(kitFabric');
    expect(shader.fragmentShader).toContain('texture2D(map, (kit.xy');
    expect(shader.fragmentShader).toContain('material.specularShininess = cage');
    expect(compileInputs(atlas,true).tile).toBe(tile);
    expect(tile.generateMipmaps).toBe(true);
    expect(tile.minFilter).toBe(LinearMipmapLinearFilter);
    expect([tile.wrapS,tile.wrapT]).toEqual([RepeatWrapping,RepeatWrapping]);
    const release = vi.spyOn(tile,'dispose');
    atlas.dispose();
    atlas.dispose();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('accepts a caller-owned seamless reference without taking ownership', () => {
    const atlas = new Texture(), reference = new Texture();
    const release = vi.spyOn(reference,'dispose');
    expect(compileInputs(atlas,true,reference).tile).toBe(reference);
    atlas.dispose();
    expect(release).not.toHaveBeenCalled();
  });
});
