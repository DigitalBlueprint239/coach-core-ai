import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { newZoneRehearsal } from '../../../../football-core/zoneRehearsal';
import { solveBody, type BodyFrame } from './body';
import { gaitPlan } from './gaitPlan';
import { blockLoad, fitHands } from './blockFit';

const upright = new Vector3(0,1,0);
type Plan = ReturnType<typeof gaitPlan>;

// Work in the opponent's actual, posed chest coordinate system. Distances
// from player roots alone cannot detect a glove buried in a rotating sleeve.
function poseAt(plan: Plan, id: string, attack: boolean, time: number) {
  const { play, at, fit } = plan;
  const actor = (attack ? play.players : play.defense!.defenders).find(p=>p.id===id)!;
  const { motion, positions } = at(time);
  const frame: BodyFrame = {
    role:actor.role, at:attack ? positions[id] : motion.defense[id], attack, time, fit,
    feet:(attack ? plan.offense : plan.defense).get(id)!(time),
    facing:(attack ? motion.facing : motion.facingDefense)[id], ball:motion.football,
    contacts:motion.contacts.filter(c=>attack ? c.offenseId===id : fit && c.defenseId===id)
      .map(c=>({
        at:attack ? motion.defense[c.defenseId] : positions[c.offenseId], weight:c.weight,
        facing:attack ? motion.facingDefense[c.defenseId] : motion.facing[c.offenseId],
      })),
  };
  const world = (local: Vector3) => local.clone().applyAxisAngle(upright,-frame.facing)
    .add(new Vector3(frame.at.x,0,-frame.at.y));
  const pose = solveBody(frame);
  const gloves = (['L','R'] as const).map(key=>{
    const arm = pose[`Forearm${key}`];
    return world(new Vector3(0,-.36,0).applyQuaternion(arm.q).add(arm.at));
  });
  const onChest = (p: Vector3) => p.clone().sub(world(pose.Torso.at))
    .applyAxisAngle(upright,frame.facing).applyQuaternion(pose.Torso.q.clone().invert());
  const forearms = () => (['L','R'] as const).flatMap((key,index)=>{
    const elbow = world(pose[`Forearm${key}`].at);
    return Array.from({length:7},(_,i)=>elbow.clone().lerp(gloves[index],i/6));
  });
  return { frame, gloves, onChest, forearms, helmet:world(pose.Head.at) };
}

// This is a tapered pad envelope based on the shirt and sleeve cross
// sections plus glove thickness. It does not claim mesh-level collision.
function padError(p:Vector3) {
  const depth = .254 - .042*Math.min(1,Math.max(0,(Math.abs(p.x)-.13)/.18));
  return Math.abs(p.z+depth);
}

describe('fitted line contacts',()=>{
  for (const side of ['strong','weak'] as const) for (const fit of [false,true]) {
    const plan = gaitPlan(newZoneRehearsal('study',side),fit);
    const label = side + (fit ? ' illustrative fit' : ' held defense');
    it(label+' meets the pad and leaves the other blocker a distinct hand position',()=>{
      let combo = Infinity, opposition = Infinity, helmets = Infinity;
      let error = 0, worst = 0, lateral = 0, top = 0, bottom = Infinity, count = 0;
      let counter = 0, counterCount = 0;
      let arms = Infinity, hands = Infinity;
      for (let tick=0; tick<=408; tick++) {
        const t = tick/240;
        const groups = new Map<string,Vector3[]>();
        for (const c of plan.at(t).motion.contacts) {
          const a = poseAt(plan,c.offenseId,true,t);
          const d = poseAt(plan,c.defenseId,false,t);
          // Check the approach at 240 Hz. Glove centers can look clear
          // while a glove crosses the other player's elbow mid-strike.
          hands = Math.min(hands,a.gloves[0].distanceTo(a.gloves[1]));
          const opposing = d.forearms();
          for (const p of a.forearms()) for (const q of opposing) arms = Math.min(arms,p.distanceTo(q));
          helmets = Math.min(helmets,a.helmet.distanceTo(d.helmet));
          const prior = groups.get(c.defenseId) ?? [];
          for (const glove of a.gloves) {
            for (const other of prior) combo = Math.min(combo,other.distanceTo(glove));
            for (const other of d.gloves) opposition = Math.min(opposition,other.distanceTo(glove));
            if (t < .6) continue;
            const pad = d.onChest(glove);
            error += padError(pad);
            worst = Math.max(worst,padError(pad));
            lateral = Math.max(lateral,Math.abs(pad.x));
            top = Math.max(top,pad.y);
            bottom = Math.min(bottom,pad.y);
            count++;
          }
          if (fit && t >= .6) {
            // One defending hand can be on the other half of the double.
            counter += Math.min(...d.gloves.map(g=>a.onChest(g)).map(padError));
            counterCount++;
          }
          groups.set(c.defenseId,[...prior,...a.gloves]);
        }
      }
      expect(count).toBeGreaterThan(500);
      if (process.env.CC_CONTACT_REPORT) console.log('Pad',label,{mean:error/count,worst,combo,opposition,arms,helmets});
      expect(error/count).toBeLessThan(.035);
      expect(worst).toBeLessThan(.10);
      expect(lateral).toBeLessThan(.38);
      expect(bottom).toBeGreaterThan(.29);
      expect(top).toBeLessThan(.56);
      expect(arms).toBeGreaterThan(.08);
      expect(hands).toBeGreaterThan(.13);
      expect(combo).toBeGreaterThan(.16);
      expect(opposition).toBeGreaterThan(.09);
      expect(helmets).toBeGreaterThan(.46);
      if (fit) expect(counter/counterCount).toBeLessThan(.046);
    });

    it(label+' avoids glove jumps through first contact, re-fit and release freezes',()=>{
      const pairs = plan.at(.6).motion.contacts;
      const actors = [
        ...pairs.map(c=>({id:c.offenseId,attack:true})),
        ...[...new Set(pairs.map(c=>c.defenseId))].map(id=>({id,attack:false})),
      ];
      let peak = 0;
      const last = actors.map(a=>poseAt(plan,a.id,a.attack,.20).gloves);
      for (let tick=49;tick<=408;tick++) {
        for (const [index,a] of actors.entries()) {
          const now = poseAt(plan,a.id,a.attack,tick/240).gloves;
          peak = Math.max(peak,...now.map((g,i)=>g.distanceTo(last[index][i])));
          last[index] = now;
        }
      }
      expect(peak).toBeLessThan(.055);
    });
  }

  it('absorbs the approach, transfers pressure and reproduces the load after a seek',()=>{
    const plan = gaitPlan(newZoneRehearsal('study'),true);
    const guard = plan.play.players.find(p=>p.role==='RG')!;
    const get = (t:number)=>blockLoad(poseAt(plan,guard.id,true,t).frame);
    const first = get(.70);
    expect(get(.35).hip).toBeLessThan(get(.65).hip);
    expect(first.shiftX * get(.89).shiftX).toBeLessThan(0);
    expect(get(.70)).toEqual(first);
    expect(get(0)).toEqual({hip:0,lean:0,roll:0,twist:0,shiftX:0,shiftZ:0});
  });

  it('stages the near and far hands separately, with no drift after the press',()=>{
    const aim = (sign:number,weight:number)=>{
      const hand = new Vector3(sign*.23,.91,-.30);
      fitHands({ aim:hand, sign, shoulder:new Vector3(sign*.305,1.09,-.16),
        role:'LG', attack:true, time:.45, fit:true,
        partner:[{ aim:new Vector3(0,1.19,-1.04),weight,relativeFacing:Math.PI }] });
      return hand;
    };
    expect(aim(-1,.5).z).toBeLessThan(aim(1,.5).z-.05);
    expect(aim(-1,1).z).toBeCloseTo(aim(1,1).z);
    expect(aim(-1,0)).toEqual(new Vector3(-.23,.91,-.30));
  });
});
