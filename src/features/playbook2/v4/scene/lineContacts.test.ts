// @vitest-environment node
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { flipPlay, setBlock } from '../../../../football-core/playEditsV4';
import { newZoneRehearsal, setZoneRelease, zoneReview } from '../../../../football-core/zoneRehearsal';
import { solveBody, type BodyFrame } from './body';
import { gaitPlan } from './gaitPlan';
import { pairedPads } from './pairedPads';

type Plan = ReturnType<typeof gaitPlan>;
const up = new Vector3(0,1,0);
const sides = ['L','R'] as const;

function actorsAt(plan: Plan, time: number) {
  const { motion, positions } = plan.at(time);
  const { play, fit } = plan;
  const contactsFor = pairedPads(plan,time,motion,positions);
  return (id: string, attack: boolean) => sample({
    role: (attack ? play.players : play.defense!.defenders).find(p => p.id === id)!.role,
    attack, time, fit, contacts:contactsFor(id,attack),
    at: (attack ? positions : motion.defense)[id], ball: motion.football,
    feet: (attack ? plan.offense : plan.defense).get(id)!(time),
    facing: (attack ? motion.facing : motion.facingDefense)[id],
  });
}

function sample(frame: BodyFrame) {
  const pose = solveBody(frame);
  const field = (p: Vector3) => p.clone().applyAxisAngle(up,-frame.facing)
    .add(new Vector3(frame.at.x,0,-frame.at.y));
  const local = (p: Vector3) => p.clone().sub(field(pose.Torso.at))
    .applyAxisAngle(up,frame.facing).applyQuaternion(pose.Torso.q.clone().invert());
  const wrists = sides.map(side => pose[`Wrist${side}`]);
  const palms = wrists.map(w => field(new Vector3(0,-.070,0).applyQuaternion(w.q).add(w.at)));
  const arms = sides.flatMap((side,i) => {
    const elbow = field(pose[`Forearm${side}`].at);
    return Array.from({length:7},(_,j) => elbow.clone().lerp(palms[i],j/6));
  });
  return { wrists, local, palms, arms, head:field(pose.Head.at) };
}

type Seen = ReturnType<typeof sample>;
function envelope(player: Seen, other: Seen) {
  return Math.max(...player.palms.map(palm => {
    const p = other.local(palm);
    const depth = .254 - .042*Math.min(1,Math.max(0,(Math.abs(p.x)-.13)/.18));
    return Math.abs(p.z+depth);
  }));
}

describe('reciprocal line contacts', () => {
  it('squares the linebacker to a direct climb without a combo release, including the mirror', () => {
    const draft = newZoneRehearsal('test','weak');
    const sam = draft.defense!.defenders.find(d => d.role === 'SAM')!;
    sam.at = {x:4,y:4.5};
    const tackle = draft.players.find(p => p.role === 'RT')!.id;
    const play = setBlock(draft,tackle,'zone-playside');
    for (const call of [play,flipPlay(play)]) {
      const plan = gaitPlan(call,true);
      expect(plan.model.jobs[tackle]?.target).toBe('SAM');
      const saved = call.defense!.defenders.find(d => d.id === sam.id)!.at;
      const {motion,positions} = plan.at(1.7);
      const at = motion.defense[sam.id], blocker = positions[tackle];
      const target = Math.atan2(blocker.x-at.x,blocker.y-at.y);
      expect(Math.cos(motion.facingDefense[sam.id]-target)).toBeCloseTo(1,8);
      expect(at).toEqual(saved);
      expect(motion.contacts).toContainEqual({offenseId:tackle,defenseId:sam.id,weight:1});
      expect(plan.at(.9).motion.defense[sam.id]).not.toEqual(saved);
      expect(plan.at(1.7).motion).toEqual(motion);
    }
  });

  for (const side of ['strong','weak'] as const) for (const fit of [true,false]) {
    it(`${side} ${fit ? 'active' : 'held'} clears the first partner before fitting every permitted climb and mirror`, () => {
      const play = newZoneRehearsal('test',side);
      let rotations=0, motion=0, error=0, head=Infinity, arms=Infinity, count=0;
      for (const combo of zoneReview(play)!.combos) {
        const first = combo.defender.id;
        for (const player of combo.players) for (const lb of combo.linebackers) {
          const assigned = setZoneRelease(play,first,player.id,lb.id);
          if (assigned === play) continue;
          for (const call of [assigned,flipPlay(assigned)]) {
            const plan = gaitPlan(call,fit);
            count++;
            const read = (t:number) => {
              const actor = actorsAt(plan,t);
              return [actor(player.id,true),actor(first,false),actor(lb.id,false)];
            };
            const held = read(.6);
            let last = held;
            for (let tick=145; tick<=408; tick++) {
              const now = read(tick/240);
              const [blocker, down, backer] = now;
              for (const [j,athlete] of now.entries()) for (let h=0; h<2; h++) {
                rotations = Math.max(rotations,athlete.wrists[h].q.angleTo(last[j].wrists[h].q));
                motion = Math.max(motion,athlete.palms[h].distanceTo(last[j].palms[h]));
              }
              for (const target of [down,backer]) {
                head = Math.min(head,blocker.head.distanceTo(target.head));
                for (const p of blocker.arms) for (const q of target.arms) arms = Math.min(arms,p.distanceTo(q));
              }
              if (tick===408) {
                error = Math.max(error,envelope(blocker,backer));
                if (fit) error = Math.max(error,envelope(backer,blocker));
                else expect(backer.palms).toEqual(held[2].palms);
              }
              last = now;
            }
            expect(read(.6)[0].palms).toEqual(held[0].palms);
          }
        }
      }
      if (process.env.CC_CONTACT_REPORT) console.log('Climbs',side,{fit,count,rotations,motion,error,head,arms});
      expect(count).toBeGreaterThanOrEqual(12);
      expect(rotations).toBeLessThan(.25);
      expect(motion).toBeLessThan(.065);
      expect(arms).toBeGreaterThan(.08);
      expect(head).toBeGreaterThan(.44);
      expect(error).toBeLessThan(.035);
    });
  }

  it('sends the hands through separate strike lanes before the first double team', () => {
    for (const side of ['strong','weak'] as const) for (const fit of [false,true]) {
      const plan = gaitPlan(newZoneRehearsal('test',side),fit);
      const pairs = plan.at(.6).motion.contacts;
      const start = actorsAt(plan,.2);
      const last = pairs.map(p => start(p.offenseId,true));
      let turn=0, step=0, gap=Infinity;
      for (let tick=49; tick<=144; tick++) {
        const actor = actorsAt(plan,tick/240);
        for (const [index,pair] of pairs.entries()) {
          const now = actor(pair.offenseId,true), other = actor(pair.defenseId,false);
          for (let h=0; h<2; h++) {
            turn = Math.max(turn,now.wrists[h].q.angleTo(last[index].wrists[h].q));
            step = Math.max(step,now.palms[h].distanceTo(last[index].palms[h]));
          }
          for (const p of now.arms) for (const q of other.arms) gap=Math.min(gap,p.distanceTo(q));
          last[index] = now;
        }
      }
      expect(turn).toBeLessThan(.25);
      expect(step).toBeLessThan(.055);
      expect(gap).toBeGreaterThan(.08);
    }
  });

  it('keeps the palm on the moving jersey while the drive feet reset', () => {
    const plan = gaitPlan(newZoneRehearsal('test'),true);
    const pairs = plan.at(.6).motion.contacts;
    const last: Vector3[][] = [];
    const distance = pairs.map(()=>[0,0]);
    let worst=0;
    for (let tick=144;tick<=408;tick++) {
      const actor = actorsAt(plan,tick/240);
      for (const [index,pair] of pairs.entries()) {
        const blocker = actor(pair.offenseId,true);
        const defender = actor(pair.defenseId,false);
        const current = blocker.palms.map(defender.local);
        worst = Math.max(worst,envelope(blocker,defender));
        if (last[index]) for (let i=0; i<2; i++) distance[index][i] += current[i].distanceTo(last[index][i]);
        last[index] = current;
      }
    }
    const travel = Math.max(...distance.flat());
    const mean = distance.flat().reduce((a,b)=>a+b,0)/(pairs.length*2);
    if (process.env.CC_CONTACT_REPORT) console.log('Drive in pad coordinates',{mean,travel,worst});
    expect(travel).toBeGreaterThan(.001);
    expect(travel).toBeLessThan(.06);
    expect(worst).toBeLessThan(.012);
  });
});
