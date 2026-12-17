// @vitest-environment node
import { readFileSync } from 'node:fs';
import { CanvasTexture, Group, Matrix4, MeshDepthMaterial, PerspectiveCamera, Quaternion, SkinnedMesh } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { ZONE_CLOCK } from '../../../../football-core/runGame';
import { newZoneRehearsal } from '../../../../football-core/zoneRehearsal';
import { makeAthletes, unpackAthlete, type AthleteData } from './athlete';
import { JOINTS, type BodyFrame } from './body';
import { gaitPlan } from './gaitPlan';
import { closePlayers, MAX_NEAR, resetDetailSelection } from './playerDetail';
import { surfaces } from './uniformMaterial';

async function asset(name: string) {
  const bytes = readFileSync('src/features/playbook2/v4/scene/' + name + '.glb');
  return (await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '')).scene;
}

describe('close-camera player export', () => {
  it('preserves the authored UV and cavity channels without tinting either uniform', async () => {
    const scene = await asset('athlete-detail');
    const slots = new Set<string>();
    const cavity: number[] = [], uvPairs: number[] = [];
    scene.traverse(node => {
      if (!(node instanceof SkinnedMesh)) return;
      const { position, color, uv } = node.geometry.attributes;
      slots.add(node.material.name);
      expect(color.count).toBe(position.count);
      expect(uv.count).toBe(position.count);
      expect(uv.itemSize).toBe(2);
      let valid = true;
      for (let i = 0; i < position.count; i++) {
        const value = color.getX(i);
        valid &&= Number.isFinite(uv.getX(i)) && Number.isFinite(uv.getY(i))
          && value > .1 && value <= 1 && color.getY(i) === value && color.getZ(i) === value;
        cavity.push(value);
        uvPairs.push(uv.getX(i), uv.getY(i));
      }
      expect(valid, node.material.name).toBe(true);
    });
    expect(slots).toEqual(new Set(Object.keys(surfaces)));
    expect(cavity.some(n => n < .5)).toBe(true);
    expect(cavity.some(n => n > .95)).toBe(true);

    const kit = unpackAthlete(scene);
    expect(kit.cavity.length).toBe(cavity.length);
    expect(kit.cavity.every((v, i) => v === cavity[i])).toBe(true);
    expect(kit.uvs.length).toBe(uvPairs.length);
    expect(kit.uvs.every((v, i) => v === uvPairs[i])).toBe(true);
    const helmet = kit.surfaceIDs.indexOf(surfaces.Helmet) * 3;
    expect(helmet).toBeGreaterThanOrEqual(0);
    const [offense, defense] = kit.shades;
    expect(offense[helmet + 2]).toBeGreaterThan(offense[helmet]);
    expect(defense[helmet]).toBeGreaterThan(defense[helmet + 2]);
    expect(kit.shades.every(rgb => rgb.length === cavity.length * 3 &&
      rgb.every(n => n >= 0 && n <= 1))).toBe(true);
  });

  it('keeps close-up detail inside the Blender triangle budget and compatible with the field skeleton', async () => {
    const near = unpackAthlete(await asset('athlete-detail'));
    const base = unpackAthlete(await asset('athlete'));
    expect(near.faces.length % 3).toBe(0);
    expect(near.faces.length / 3).toBeGreaterThan(20000);
    expect(near.faces.length / 3).toBeLessThan(45000);
    expect(near.layout.map(b => b.name)).toEqual(JOINTS);
    expect(near.layout).toHaveLength(17);
    near.layout.forEach((bone, i) => {
      expect(bone.parent).toBe(base.layout[i].parent);
      bone.inverse.elements.forEach((n, j) => expect(n).toBeCloseTo(base.layout[i].inverse.elements[j], 5));
    });
    const n = near.positions.length / 3;
    expect(near.faces.every(i => i >= 0 && i < n)).toBe(true);
    expect(near.weights).toHaveLength(n * 4);
    expect(near.indices).toHaveLength(n * 4);
    const used = new Set<number>();
    const head = JOINTS.indexOf('Head');
    for (let i = 0; i < n; i++) {
      const shell = near.surfaceIDs[i] === surfaces.Helmet || near.surfaceIDs[i] === surfaces.Visor;
      let sum = 0;
      for (let j = i * 4; j < i * 4 + 4; j++) {
        const w = near.weights[j], bone = near.indices[j];
        if (!(w >= 0 && w <= 1)) throw new Error('Invalid weight at vertex ' + i);
        if (w > 0) {
          if (shell && bone !== head) throw new Error('Helmet or visor moves independently of head');
          used.add(bone);
        }
        sum += w;
      }
      if (Math.abs(1 - sum) > 1e-5) throw new Error('Weights do not sum to one at vertex ' + i);
    }
    expect(used).toEqual(new Set(JOINTS.map((_, i) => i)));
    const eye = new Set(near.arms.map(i => near.surfaceIDs[i]));
    expect(eye.has(surfaces.Glove)).toBe(true);
    expect(eye.has(surfaces.Helmet) || eye.has(surfaces.Visor)).toBe(false);
  });
});

describe('live glove articulation', () => {
  const plan = gaitPlan(newZoneRehearsal('gloves', 'strong'), true);
  function frame(role: string, time: number): BodyFrame {
    const { id } = plan.play.players.find(p => p.role === role)!;
    const { positions, motion } = plan.at(time);
    return {
      role, time, at: positions[id], facing: motion.facing[id], attack: true,
      feet: plan.offense.get(id)!(time), ball: motion.football, fit: true, contacts: [],
    };
  }

  function actor(data: AthleteData) {
    const group = new Group();
    const players = makeAthletes(group, data, new MeshDepthMaterial(), undefined, new CanvasTexture());
    return (pose: BodyFrame) => {
      players.reset();
      players.pose(new Matrix4(), pose);
      players.finish();
      group.updateMatrixWorld(true);
      const mesh = group.children.find((m): m is SkinnedMesh => m instanceof SkinnedMesh && m.visible)!;
      mesh.skeleton.update();
      expect(mesh.skeleton.boneMatrices?.every(Number.isFinite)).toBe(true);
      return mesh;
    };
  }

  it('flexes each labelled glove panel along one joint without splitting triangles or reweighting the kit', async () => {
    const data = unpackAthlete(await asset('athlete-detail'));
    const { digits, faces } = data;
    const indices = data.indices.slice(), weights = data.weights.slice();
    const mesh = actor(data)(frame('QB', ZONE_CLOCK.receive));
    const { skinIndex, skinWeight } = mesh.geometry.attributes;
    const { bones } = mesh.skeleton;
    expect(bones).toHaveLength(JOINTS.length + 10);
    expect(digits).toHaveLength(skinWeight.count);
    expect(faces.every((i, j) => digits[i] === digits[faces[j - j % 3]])).toBe(true);
    expect(data.indices.every((n, i) => n === indices[i])).toBe(true);
    expect(data.weights.every((n, i) => n === weights[i])).toBe(true);

    // Base, blended hinge and fingertip all need vertices on each of the ten panels.
    const regions = Array.from({ length: 10 }, () => new Set<string>());
    digits.forEach((id, i) => {
      let sum = 0, distal = 0;
      for (let k = 0; k < 4; k++) {
        const joint = skinIndex.getComponent(i, k), w = skinWeight.getComponent(i, k);
        if (!(w >= 0 && w <= 1)) throw new Error('Invalid runtime weight at vertex ' + i);
        if (!id && (joint !== indices[4*i+k] || w !== Math.fround(weights[4*i+k]))) {
          throw new Error('Unlabelled vertex changed at ' + i);
        }
        if (joint >= JOINTS.length) {
          if (joint !== JOINTS.length + id - 1) throw new Error('Wrong finger at vertex ' + i);
          distal += w;
        }
        sum += w;
      }
      if (Math.abs(sum - 1) > 1e-5) throw new Error('Unnormalized runtime weights at vertex ' + i);
      if (id) regions[id - 1].add(distal === 0 ? 'base' : distal < .99 ? 'hinge' : 'tip');
    });
    regions.forEach((parts, i) => {
      const side = i < 5 ? 'L' : 'R';
      const parent = JOINTS.indexOf(i % 5 === 4 ? `Wrist${side}` : `Fingers${side}`);
      expect(bones[JOINTS.length + i].parent).toBe(bones[parent]);
      expect(parts).toEqual(new Set(['base', 'hinge', 'tip']));
    });
  });

  it('closes around the snap, opens for pad contact and reproduces a backwards seek on the same rig', async () => {
    const show = actor(unpackAthlete(await asset('athlete-detail')));
    const field = actor(unpackAthlete(await asset('athlete')));
    const ready = frame('QB', -.1), catchBall = frame('QB', ZONE_CLOCK.receive);
    expect(catchBall.ball).toBeDefined();
    const mesh = show(ready);
    const start = mesh.skeleton.boneMatrices!.slice();
    // Local rotations separate finger flexion from IK motion of the entire arm.
    const bends = (m: SkinnedMesh) => m.skeleton.bones.slice(JOINTS.length)
      .map(b => new Quaternion().setFromRotationMatrix(b.matrix).normalize());
    const open = bends(mesh);
    const closed = bends(show(catchBall));
    const base = field(catchBall).skeleton;
    expect(base.bones).toHaveLength(JOINTS.length);
    expect(mesh.skeleton.boneMatrices!.slice(0, base.boneMatrices!.length)).toEqual(base.boneMatrices);
    open.forEach((q, i) => expect(q.angleTo(closed[i])).toBeGreaterThan(.1));
    expect(show(ready)).toBe(mesh);
    expect(mesh.skeleton.boneMatrices).toEqual(start);

    const guard = frame('LG', ZONE_CLOCK.combo);
    const free = bends(show(guard));
    const contacts = [{ at: { x: guard.at.x, y: guard.at.y + .8 }, weight: 1, facing: Math.PI }];
    const strike = bends(show({ ...guard, contacts }));
    open.forEach((q, i) => expect(q.angleTo(strike[i])).toBeLessThan(q.angleTo(free[i])));
  });
});

function camera() {
  const lens = new PerspectiveCamera(90, 1, .05, 100);
  lens.position.y = .95;
  return lens;
}
function player(id: string, y: number, x = 0) {
  return { id, at: { x, y }, selected: false, firstPerson: false };
}

describe('live close-camera selection', () => {
  it('holds a player through small distance changes but releases them for a wide shot', () => {
    const lens = camera();
    // At 90 degrees the athlete spans 19%, 15.8% and 13.6% of the image at 5, 6 and 7 yards.
    const at = (y: number, previous = new Set<string>()) => closePlayers(lens, [player('o:QB', y)], previous);
    const entered = at(5);
    expect(entered.has('o:QB')).toBe(true);
    expect(at(6).size).toBe(0);
    expect(at(6, entered)).toEqual(entered);
    expect(at(7, entered).size).toBe(0);
    expect(entered.has('o:QB')).toBe(true);
    lens.fov = 42;
    expect(at(7).has('o:QB')).toBe(true);
  });

  it('settles on the same detail meshes after a cut as a direct open', () => {
    const lens = camera();
    const players = Array.from({ length: 6 }, (_, i) => player('o:' + i, 3 + i * .1));
    const last = new Set(['o:5']);
    const direct = closePlayers(lens, players, new Set<string>());
    expect(closePlayers(lens, players, last)).not.toEqual(direct);
    resetDetailSelection(lens);
    expect(closePlayers(lens, players, last)).toEqual(direct);
    expect(closePlayers(lens, players, last)).not.toEqual(direct);
  });

  it('reserves the limited pool for eye-camera hands, focus and the nearest central players', () => {
    const candidates = Array.from({ length: 20 }, (_, i) => player('d:' + i, 2 + i * .1));
    candidates.push({ ...player('o:QB', 0), firstPerson: true }, { ...player('o:X', 5, 3), selected: true });
    const previous = new Set(['d:3']);
    const picked = closePlayers(camera(), candidates, previous);
    expect(MAX_NEAR).toBe(5);
    expect(picked).toEqual(new Set(['o:QB', 'o:X', 'd:0', 'd:1', 'd:3']));
    expect(previous).toEqual(new Set(['d:3']));
  });

  it('rejects hidden or undersized targets even when selected and updates after a camera turn', () => {
    const lens = camera();
    const players = [
      player('front', 4), player('behind', -4),
      { ...player('far', 20), selected: true },
      { ...player('sideline', 4, 7), selected: true },
    ];
    const near = closePlayers(lens, players, new Set(['behind', 'sideline']));
    expect(near).toEqual(new Set(['front']));
    lens.aspect = 2;
    expect(closePlayers(lens, players, near)).toEqual(new Set(['front', 'sideline']));
    lens.rotation.y = Math.PI;
    expect(closePlayers(lens, players, near)).toEqual(new Set(['behind']));
  });
});
