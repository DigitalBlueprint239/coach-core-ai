import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { newZoneRehearsal } from '../../../../football-core/zoneRehearsal';
import { ZONE_CLOCK } from '../../../../football-core/runGame';
import { solveBody } from './body';
import { gaitPlan } from './gaitPlan';

const up = new Vector3(0,1,0);
const { receive, mesh, handoff } = ZONE_CLOCK;
type Plan = ReturnType<typeof gaitPlan>;
function grips(plan: Plan, role: string, time: number) {
  const { positions, motion } = plan.at(time);
  const { id } = plan.play.players.find(p => p.role === role)!;
  const at = positions[id], facing = motion.facing[id], ball = motion.football!;
  const pose = solveBody({
    role, time, attack: true, at, facing, ball, feet: plan.offense.get(id)!(time),
    contacts: motion.contacts.filter(c => c.offenseId === id)
      .map(c => ({ at: motion.defense[c.defenseId], weight: c.weight })),
  });
  const long = new Vector3(0,Math.sin(ball.pitch),-Math.cos(ball.pitch)).applyAxisAngle(up,-ball.yaw);
  return (['L','R'] as const).map(side => {
    // Measure the actual constrained forearm endpoint, independent of its IK target.
    const forearm = pose[`Forearm${side}`];
    const palm = new Vector3(0,-.36,0).applyQuaternion(forearm.q).add(forearm.at)
      .applyAxisAngle(up,-facing).add(new Vector3(at.x,0,-at.y));
    const delta = palm.clone().sub(new Vector3(ball.x,ball.height,-ball.y));
    const axial = delta.dot(long);
    const radial = Math.sqrt(Math.max(0,delta.lengthSq()-axial*axial));
    // Leather plus half a glove. A value of one is surface contact.
    const shell = Math.hypot(axial/.19,radial/.14);
    return { palm, delta, axial, shell };
  });
}

describe.each(['strong','weak'] as const)('%s inside-zone handoff', side => {
  const plan = gaitPlan(newZoneRehearsal('exchange',side),true);
  const top = side === 'strong' ? 1 : 0;

  it('holds the snap through the initial downswing and releases between the legs', () => {
    for (const t of [-.1,0,.01,.02]) {
      const right = grips(plan,'C',t)[1];
      expect(right.delta.y).toBeGreaterThan(.1);
      expect(Math.abs(right.shell-1)).toBeLessThan(.12);
    }
    expect(grips(plan,'C',.06)[1].delta.length()).toBeGreaterThan(.4);
    let previous = grips(plan,'C',0)[1].palm;
    for (let i = 1; i <= 36; i++) {
      const current = grips(plan,'C',i/240)[1].palm;
      expect(current.distanceTo(previous)).toBeLessThan(.055);
      previous = current;
    }
  });

  it('matches the ball velocity entering and leaving each change of possession', () => {
    const center = (time: number) => {
      const b = plan.at(time).motion.football!;
      return new Vector3(b.x,b.height,-b.y);
    };
    const dt = .0001;
    for (const cue of [0,receive,handoff]) {
      const before = center(cue).sub(center(cue-dt)).divideScalar(dt);
      const after = center(cue+dt).sub(center(cue)).divideScalar(dt);
      expect(after.distanceTo(before)).toBeLessThan(.09);
    }
  });

  it('keeps the four palms separated on the rotating ball until release', () => {
    let closest = Infinity, error = 0;
    for (let i = receive*240; i <= 1.7*240; i++) {
      const time = i/240;
      const qb = grips(plan,'QB',time), rb = grips(plan,'RB',time);
      const holding = [
        ...(time <= handoff ? qb : []),
        ...(time < .59 ? [] : time <= .95 ? rb : [rb[top]]),
      ];
      for (const h of holding) error = Math.max(error,Math.abs(h.shell-1));
      if (time >= mesh && time <= .95) {
        for (const a of qb) for (const b of rb) closest = Math.min(closest,a.palm.distanceTo(b.palm));
      }
    }
    expect(error).toBeLessThan(.1);
    if (process.env.CC_CONTACT_REPORT) console.log('Exchange',{closest,error});
    expect(closest).toBeGreaterThan(.145);
  });

  it('accepts above and below, clears the QB and covers the forward point through the cut', () => {
    const slot = grips(plan,'RB',handoff);
    expect(slot[top].delta.y).toBeGreaterThan(.11);
    expect(slot[1-top].delta.y).toBeLessThan(-.08);
    for (const hand of grips(plan,'QB',.92)) expect(hand.delta.length()).toBeGreaterThan(.4);
    const carry = grips(plan,'RB',1.23);
    expect(carry[top].axial).toBeGreaterThan(.135);
    expect(carry[1-top].delta.length()).toBeGreaterThan(.35);
  });
});
