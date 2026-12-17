// @vitest-environment node
import { readFileSync } from 'node:fs';
import { CanvasTexture, Group, Matrix4, MeshDepthMaterial, Quaternion, SkinnedMesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { flipPlay } from '../../../../football-core/playEditsV4';
import { ZONE_CLOCK } from '../../../../football-core/runGame';
import { newZoneRehearsal } from '../../../../football-core/zoneRehearsal';
import { makeAthletes, unpackAthlete, type AthleteData } from './athlete';
import { solveBody, type BodyFrame } from './body';
import { makeFootball } from './footballMesh';
import { gaitPlan } from './gaitPlan';

const up = new Vector3(0,1,0);
const { receive, handoff, landmark } = ZONE_CLOCK;
const hands = ['L','R'] as const;
const dimensions = makeFootball(new MeshDepthMaterial()).children[0].scale;
type Plan = ReturnType<typeof gaitPlan>;
let kit: AthleteData;
beforeAll(async () => {
  const bytes = readFileSync('src/features/playbook2/v4/scene/athlete-detail.glb');
  kit = unpackAthlete((await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer,'')).scene);
});

function sample(plan:Plan, role:string, time:number):BodyFrame {
  const { id } = plan.play.players.find(p => p.role === role)!;
  const { positions, motion } = plan.at(time);
  return {
    role, time, attack:true, at:positions[id], facing:motion.facing[id], fit:plan.fit,
    feet:plan.offense.get(id)!(time), ball:motion.football,
    contacts:motion.contacts.filter(c => c.offenseId === id).map(c => ({
      at:motion.defense[c.defenseId], facing:motion.facingDefense[c.defenseId], weight:c.weight,
    })),
  };
}

describe.each(['strong','weak','mirrored'] as const)('glove contact · %s', direction => {
  const base = newZoneRehearsal('synthetic', direction === 'weak' ? 'weak' : 'strong');
  const plan = gaitPlan(direction === 'mirrored' ? flipPlay(base) : base, direction !== 'mirrored');

  it('keeps the skinned wrist, cuff and fingers at the leather during each hold', () => {
    // The palm endpoint alone can hide a forearm passing through the ball.
    // Sample the actual detailed mesh after skinning, including all ten
    // procedural controls and vertices on shared cuff material seams.
    const group = new Group();
    const actors = makeAthletes(group,kit,new MeshDepthMaterial(),undefined,new CanvasTexture());
    const vertices = hands.map(side => kit.digits.flatMap((_,i) => {
      for (let j=i*4;j<i*4+4;j++) {
        const name = kit.layout[kit.indices[j]].name;
        if (kit.weights[j]>0 && (name==='Wrist'+side || name==='Fingers'+side)) return [i];
      }
      return [];
    }));
    for (const ids of vertices) expect(ids.length).toBeGreaterThan(1000);
    const vertex = new Vector3(), identity = new Matrix4();
    let penetration = 0, separation = 0, held = 0, clearing = 0;
    function inspect(frame: BodyFrame) {
      const { role, time, facing, at } = frame;
      const ball = frame.ball!;
      const axis = new Vector3(0,Math.sin(ball.pitch),-Math.cos(ball.pitch)).applyAxisAngle(up,facing-ball.yaw);
      const center = new Vector3(ball.x-at.x,ball.height,at.y-ball.y).applyAxisAngle(up,facing);
      actors.reset();
      actors.pose(identity,frame);
      actors.finish();
      group.updateMatrixWorld(true);
      const mesh = group.children.find((p): p is SkinnedMesh => p instanceof SkinnedMesh && p.visible)!;
      mesh.skeleton.update();
      for (const [side,ids] of vertices.entries()) {
        if (role==='C' && side===0) continue;
        const covering = ball.exchangeSide === (side===1 ? 1 : -1);
        const holding = role==='C' ? time<=.02 : role==='QB' ? time>=receive && time<=handoff :
          time>=ZONE_CLOCK.mesh+.19 && (covering || time<=handoff+.15);
        let closest = Infinity;
        for (const i of ids) {
          mesh.getVertexPosition(i,vertex).sub(center);
          const length = vertex.length();
          const longitudinal = axis.dot(vertex);
          const transverse = Math.sqrt(Math.max(0,length*length-longitudinal*longitudinal));
          const ratio = Math.hypot(longitudinal/dimensions.z,transverse/dimensions.x);
          // Radial signed clearance in yards relative to the smooth ellipsoid.
          closest = Math.min(closest,ratio>0 ? length*(1-1/ratio) : -dimensions.x);
        }
        penetration = Math.max(penetration,-closest);
        // A hand approaching or leaving the ball can clear the leather
        // without passing through it. Only require contact during the hold.
        if (holding) {
          separation = Math.max(separation,closest);
          held++;
        } else clearing++;
      }
    }
    for (let tick=0;tick<=landmark*60;tick++) {
      const t=tick/60;
      if (t<=.15) inspect(sample(plan,'C',t));
      if (t>=receive-.05 && t<=handoff+.15) inspect(sample(plan,'QB',t));
      if (t>=ZONE_CLOCK.mesh) inspect(sample(plan,'RB',t));
    }
    if (process.env.CC_CONTACT_REPORT) console.log('Leather', {direction,held,clearing,penetration,separation});
    expect(held).toBeGreaterThan(150);
    expect(clearing).toBeGreaterThan(90);
    expect(penetration).toBeLessThan(.011);
    expect(separation).toBeLessThan(.005);
  });

  it('limits world-space wrist roll during catch, release, cover and transfer to the arm pump', () => {
    let rotation=0, catchRoll=0;
    for (const role of ['QB','RB']) {
      const prior = new Map<string,Quaternion>();
      for (let tick=0;tick<=landmark*240;tick++) {
        const frame = sample(plan,role,tick/240);
        const pose = solveBody(frame);
        for (const side of hands) {
          const q = new Quaternion().setFromAxisAngle(up,-frame.facing).multiply(pose[`Wrist${side}`].q);
          const angle = prior.get(side)?.angleTo(q) ?? 0;
          rotation=Math.max(rotation,angle);
          if (role==='QB' && frame.time<=receive) catchRoll=Math.max(catchRoll,angle);
          prior.set(side,q);
        }
      }
    }
    if (process.env.CC_CONTACT_REPORT) console.log('Exchange roll',{direction,rotation,catchRoll});
    expect(catchRoll).toBeLessThan(.07);
    expect(rotation).toBeLessThan(.165);
  });
});
