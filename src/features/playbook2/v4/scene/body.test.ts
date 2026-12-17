import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { newZoneRehearsal } from '../../../../football-core/zoneRehearsal';
import { JOINTS, solveBody, solveLimb, type BodyFrame } from './body';
import { gaitPlan } from './gaitPlan';

function poseAt(plan: ReturnType<typeof gaitPlan>, role: string, time: number) {
  const { play, at } = plan;
  const player = play.players.find(p => p.role === role) ?? play.defense!.defenders.find(d => d.role === role)!;
  const attack = 'onLine' in player;
  const { motion, positions } = at(time);
  const frame: BodyFrame = {
    role, at: attack ? positions[player.id] : motion.defense[player.id], attack, time,
    feet: (attack ? plan.offense : plan.defense).get(player.id)!(time),
    facing: (attack ? motion.facing : motion.facingDefense)[player.id],
    ball: motion.football,
    contacts: motion.contacts.filter(c => attack ? c.offenseId === player.id : motion.enabled && c.defenseId === player.id)
      .map(c => ({ at: attack ? motion.defense[c.defenseId] : positions[c.offenseId], weight: c.weight })),
  };
  const field = (local: Vector3) => local.clone().applyAxisAngle(new Vector3(0,1,0),-frame.facing)
    .add(new Vector3(frame.at.x,0,-frame.at.y));
  const pose = solveBody(frame);
  const palms = (['L','R'] as const).map(side => {
    const forearm = pose[`Forearm${side}`];
    return field(new Vector3(0,-.36,0).applyQuaternion(forearm.q).add(forearm.at));
  });
  return { frame, pose, palms, field };
}

describe('skeletal posing in the field coordinate system', () => {
  it('respects the two bone lengths at reach limits and degeneracies', () => {
    const root = new Vector3(.3,.8,-.2);
    for (const offset of [new Vector3(), new Vector3(0,-.5,0), new Vector3(.3,.1,-.4), new Vector3(7,9,4)]) {
      const aim = root.clone().add(offset);
      const { mid, end, a, b } = solveLimb(root,aim,new Vector3(0,-1,0),.342,.36);
      expect(mid.distanceTo(root)).toBeCloseTo(.342,8);
      expect(mid.distanceTo(end)).toBeCloseTo(.36,8);
      expect(new Vector3(0,-.342,0).applyQuaternion(a).add(root).distanceTo(mid)).toBeLessThan(1e-7);
      expect(new Vector3(0,-.36,0).applyQuaternion(b).add(mid).distanceTo(end)).toBeLessThan(1e-7);
      if (offset.length() > .02 && offset.length() < .7) expect(end.distanceTo(aim)).toBeLessThan(1e-7);
    }
  });

  for (const side of ['strong','weak'] as const) {
    const play = newZoneRehearsal('synthetic',side);
    const plan = gaitPlan(play,true);
    it(side + ' starts assigned linemen low, drives from the down hand and keeps held defenders static', () => {
      const frozen = gaitPlan(play,false);
      for (const role of ['LG','RG','NT']) {
        const stance = poseAt(plan,role,0);
        const contact = poseAt(plan,role,.6);
        const hand = Math.min(...stance.palms.map(p => p.y));
        expect(hand).toBeGreaterThan(.07);
        expect(hand).toBeLessThan(.16);
        expect(contact.pose.Head.at.y - stance.pose.Head.at.y).toBeGreaterThan(.28);
        expect(contact.palms.every(p => p.y > .8)).toBe(true);
      }
      for (const role of ['DT-S','MIKE','FS','X']) {
        expect(poseAt(frozen,role,.67).pose).toEqual(poseAt(frozen,role,0).pose);
      }
    });

    it(side + ' keeps the QB and the receiving defender’s hands continuous as contacts change', () => {
      // Inspect a finer grid than the playback control. There used to be
      // a half-yard jump when a second lineman came within reach.
      for (const role of ['NT','DT-S','QB']) {
        let prior = poseAt(plan,role,0).palms;
        let maximum = 0;
        for (let i = 1; i <= 245; i++) {
          const { palms } = poseAt(plan,role,i / 240);
          maximum = Math.max(maximum,...palms.map((p,j) => p.distanceTo(prior[j])));
          prior = palms;
        }
        expect(maximum,role).toBeLessThan(.055);
      }
    });

    it(side + ' wraps the off arm in front of the jersey during the give', () => {
      const { pose } = poseAt(plan,'RB',.8);
      const far = side === 'strong' ? pose.ForearmL : pose.ForearmR;
      const localElbow = far.at.clone().sub(pose.Torso.at).applyQuaternion(pose.Torso.q.clone().invert());
      expect(localElbow.z).toBeLessThan(-.19);
    });

    it(side + ' preserves foot contacts after applying inverse kinematics and player rotation', () => {
      let error = 0, count = 0;
      for (let tick = -12; tick <= 102; tick++) {
        for (const role of ['C','RG','LG','RB','QB']) {
          const { frame, pose, field } = poseAt(plan,role,tick / 60);
          for (const limb of ['L','R'] as const) {
            const foot = limb === 'L' ? frame.feet.left : frame.feet.right;
            if (!foot.planted) continue;
            const ankle = field(pose[`Boot${limb}`].at);
            error = Math.max(error, ankle.distanceTo(new Vector3(foot.at.x,foot.height,-foot.at.y)));
            count++;
          }
        }
      }
      expect(count).toBeGreaterThan(300);
      expect(error).toBeLessThan(1e-6);
    });

    it(side + ' brings a glove to the snap, catch, exchange and carry on either side of release', () => {
      for (const [role, times] of [['C',[-1,0]],['QB',[.25,.31,.4,.5,.6,.7,.799]],['RB',[.78,.8,.82,.91,1,1.25,1.7]]] as const) {
        for (const time of times) {
          const { frame, palms } = poseAt(plan,role,time);
          const b = frame.ball!;
          const ball = new Vector3(b.x,b.height,-b.y);
          expect(Math.min(...palms.map(p => p.distanceTo(ball))),role + ' at ' + time).toBeLessThan(.18);
        }
      }
    });

    it(side + ' keeps the planted QB base under his hips while the shoulders turn', () => {
      for (const t of [.4,.6,.8,1,1.4,1.7]) {
        const { frame, pose } = poseAt(plan,'QB',t);
        const facing = new Vector3(0,0,-1).applyQuaternion(pose.Pelvis.q);
        const hips = frame.facing + Math.atan2(facing.x,-facing.z);
        const stance = (frame.feet.left.heading + frame.feet.right.heading) / 2;
        expect(Math.abs(stance-hips)).toBeLessThan(.5);
      }
    });

    it(side + ' maintains stable bone orientation and a repeatable pose after a seek', () => {
      const before = poseAt(plan,'RB',.8);
      for (const time of [1,1.7,.6,.1,-1,.79]) {
        const { pose } = poseAt(plan,'RB',time);
        for (const key of JOINTS) {
          expect(pose[key].q.length()).toBeCloseTo(1,8);
          expect(pose[key].at.toArray().every(Number.isFinite)).toBe(true);
        }
      }
      expect(poseAt(plan,'RB',.8).pose).toEqual(before.pose);
    });

    it(side + ' directs each contact pose toward its assigned defender only within reach', () => {
      for (const role of ['C',side === 'strong' ? 'RG' : 'LG']) {
        const { frame, palms } = poseAt(plan,role,.6);
        expect(frame.contacts).toHaveLength(1);
        const target = frame.contacts[0].at;
        const pad = new Vector3(target.x,1.17,-target.y);
        expect(frame.contacts[0].weight).toBeGreaterThan(.5);
        expect(Math.min(...palms.map(p => p.distanceTo(pad)))).toBeLessThan(.54);
      }
    });
  }
});
