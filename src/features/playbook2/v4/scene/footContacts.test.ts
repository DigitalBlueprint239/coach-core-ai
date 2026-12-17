import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { newZoneRehearsal } from '../../../../football-core/zoneRehearsal';
import { gaitPlan } from './gaitPlan';
import { buildFootwork, type FootPose } from './footwork';
import { solveBody } from './body';

describe('cleat support through a teaching rep', () => {
  for (const direction of ['strong','weak'] as const) {
    const play = newZoneRehearsal('synthetic',direction);
    const plan = gaitPlan(play,true);
    const runner = plan.offense.get(play.players.find(p=>p.role==='RB')!.id)!;

    it(direction+' keeps the line on its feet and maintains ankle clearance through the mesh', () => {
      let unsupported = 0, slip = 0, minimum = Infinity, clearance = Infinity;
      const previous = new Map<string,FootPose>();
      const players = [...play.players, ...play.defense!.defenders];
      // Sample every 1/240 second, four times finer than the plan.
      for (let i=0; i<=408; i++) {
        const t = i/240;
        const { positions,motion } = plan.at(t);
        for (const player of players) {
          const attack = 'onLine' in player;
          const { id,role } = player;
          const feet = (attack ? plan.offense : plan.defense).get(id)!(t);
          if (!feet.moving) continue;
          if (role!=='RB' && !feet.left.planted && !feet.right.planted) unsupported++;
          const old = previous.get(role);
          const facing = (attack ? motion.facing : motion.facingDefense)[id];
          const at = (attack ? positions : motion.defense)[id];
          const contacts = motion.contacts.filter(c=>attack ? c.offenseId===id : c.defenseId===id)
            .map(c=>({at:attack ? motion.defense[c.defenseId] : positions[c.offenseId],weight:c.weight}));
          const pose = solveBody({ at,facing,role,attack,feet,contacts,time:t,ball:motion.football });
          minimum = Math.min(minimum,pose.BootL.at.distanceTo(pose.BootR.at));
          for (const side of ['left','right'] as const) {
            const foot = feet[side];
            const boot = side==='left' ? pose.BootL : pose.BootR;
            // Envelope of the front and rear studs in the Blender bind pose.
            for (const toe of [-.063,.194]) {
              const stud = new Vector3(0,-.094,-toe).applyQuaternion(boot.q).add(boot.at);
              clearance = Math.min(clearance,stud.y);
            }
            if (!foot.planted) continue;
            const target = new Vector3(foot.at.x-at.x,foot.height,at.y-foot.at.y)
              .applyAxisAngle(new Vector3(0,1,0),facing);
            slip = Math.max(slip,boot.at.distanceTo(target));
            if (old?.[side].planted) {
              slip = Math.max(slip,Math.hypot(foot.at.x-old[side].at.x,foot.at.y-old[side].at.y));
            }
          }
          previous.set(role,feet);
        }
      }
      if (process.env.CC_CONTACT_REPORT) console.log('Plant',direction,{unsupported,slip,minimum,clearance});
      expect(unsupported).toBe(0);
      expect(minimum).toBeGreaterThan(.19);
      expect(slip).toBeLessThan(1e-6);
      expect(clearance).toBeGreaterThan(-1e-6);
    });

    it(direction+' leads laterally, plants the outside boot to turn and gathers on a split step', () => {
      const side = direction === 'strong' ? 'right' : 'left';
      expect(runner(.04)[side].planted).toBe(false);
      expect(runner(.8)[side].planted).toBe(true);
      expect(runner(.8).runWeight).toBeLessThan(.3);
      const close = runner(1.68);
      expect(close.left.planted).not.toBe(close.right.planted);
      expect(runner(1.7)).toMatchObject({left:{planted:true},right:{planted:true}});
    });

    it(direction+' resets both boots under pressure while held defenders stay planted', () => {
      const held = gaitPlan(play,false);
      const fixed = new Map([...held.defense].map(([id,sample])=>[id,sample(0)]));
      for (const c of plan.at(.6).motion.contacts.filter(c=>c.weight>.45)) {
        for (const sample of [plan.offense.get(c.offenseId)!,plan.defense.get(c.defenseId)!]) {
          const settle = sample(1.7);
          const lifted = new Set<string>();
          for (let i=40; i<=100; i++) {
            const p = sample(i/60);
            for (const limb of ['left','right'] as const) if (!p[limb].planted) lifted.add(limb);
          }
          expect(lifted.size).toBe(2);
          expect(settle).toEqual(sample(1.7));
          expect(settle.left.planted && settle.right.planted).toBe(true);
        }
        expect(held.defense.get(c.defenseId)!(1.16)).toEqual(fixed.get(c.defenseId));
      }
    });
  }

  it('locks capture phase to alternating touches without cloning parallel route footfalls', () => {
    const landings = new Set<number>();
    for (const role of ['X','Y','H','Z']) {
      const run = buildFootwork(t=>({at:{x:0,y:6*t},heading:0}),2,role);
      const seek = run(.85);
      let prev = run(0), peak = 0, step = 0, contact = 0, phase = 0, blend = 0;
      for (let i=1; i<=480; i++) {
        const now = run(i/240);
        peak = Math.max(peak,now.runWeight);
        phase = Math.max(phase,(1 + now.cycle - prev.cycle) % 1);
        blend = Math.max(blend,Math.abs(now.runWeight - prev.runWeight));
        for (const side of ['left','right'] as const) {
          const a = now[side], b = prev[side];
          step = Math.max(step,Math.hypot(a.at.x-b.at.x,a.at.y-b.at.y,a.height-b.height));
          if (a.planted && !b.planted && i<480) {
            if (!contact++) landings.add(i);
            expect(Math.abs(now.cycle-(side==='left' ? 0 : .5))).toBeLessThan(.025);
          }
        }
        prev = now;
      }
      expect(peak).toBe(1);
      expect(step).toBeLessThan(.11);
      expect(phase).toBeLessThan(.015);
      expect(blend).toBeLessThan(.065);
      expect(run(.85)).toEqual(seek);
    }
    expect(landings.size).toBe(4);
  });

  it('keeps the shoulders and elbows continuous at phase wraps and through a 90 degree plant', () => {
    for (const sign of [-1, 1]) {
      const track = (t: number) => ({
        at: { x: sign * 6 * Math.max(0, t - 1), y: 6 * Math.min(t, 1) },
        heading: sign * Math.PI / 2 * Math.max(0, Math.min(1, (t - .9) * 5)),
      });
      const sample = buildFootwork(track, 2, 'X');
      const solve = (time: number) => solveBody({
        role: 'X', attack: true, contacts: [], time, feet: sample(time),
        at: track(time).at, facing: track(time).heading,
      });
      let prev = solve(0), jump = 0, angle = 0;
      for (let i = 1; i <= 2400; i++) {
        const pose = solve(i / 1200);
        for (const joint of ['Pelvis','Torso','ArmL','ArmR','ForearmL','ForearmR'] as const) {
          jump = Math.max(jump, pose[joint].at.distanceTo(prev[joint].at));
          angle = Math.max(angle, pose[joint].q.angleTo(prev[joint].q));
        }
        prev = pose;
      }
      expect(jump).toBeLessThan(.012);
      expect(angle).toBeLessThan(.05);
      expect(sample(1).runWeight).toBe(0);
    }
  });
});
