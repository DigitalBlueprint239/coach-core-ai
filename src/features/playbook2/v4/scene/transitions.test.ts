// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { SPREAD_FORMATIONS } from '../../../../football-core/content/formations.spread';
import { createPlayDocV4 } from '../../../../football-core/playDocumentV4';
import { flipPlay, moveRoutePoint, setRoutePoints } from '../../../../football-core/playEditsV4';
import { solveBody, solveChest } from './body';
import { gaitPlan } from './gaitPlan';
import { transitionPose, runningPose } from './capture';
import { balanceCue } from './footwork';
import { start, brake, bankGain } from './transitionData';

describe('captured starts, braking and cuts', () => {
  it('retains the measured forward load and settle, and reverses the bank on a mirrored cut', () => {
    expect([start.length,brake.length]).toEqual([38,33]);
    expect(start.concat(brake).flat().every(Number.isFinite)).toBe(true);
    expect(bankGain).toBeCloseTo(.132238,6);
    expect(transitionPose(.72,8,0).lean).toBeGreaterThan(.13);
    expect(transitionPose(8,1.2,0).lean).toBeLessThan(-.10);
    expect(transitionPose(4,4,-1).roll).toBeCloseTo(-transitionPose(4,4,1).roll);
    expect(transitionPose(0,0,0).hip).toBeCloseTo(0);
    const h=1/24000;
    const diff=(i:number)=>runningPose(i+h).left.palm.sub(runningPose(i).left.palm).divideScalar(h);
    expect(diff(0).distanceTo(diff(-h))).toBeLessThan(.03);
  });

  const doc=createPlayDocV4('synthetic',SPREAD_FORMATIONS.find(f=>f.id==='doubles')!);
  const target=doc.players.find(p=>p.role==='X')!;
  const base=setRoutePoints(doc,target.id,[{x:0,y:7},{x:6,y:7}]);
  const changed=moveRoutePoint(base,target.id,0,{x:0,y:9});
  for (const [play,version] of [[base,'original'],[changed,'edited'],[flipPlay(changed),'mirrored edit']] as const) {
    it('tracks grounded cleats after the final body solve on the '+version+' route', () => {
      const plan=gaitPlan(play,false);
      const id=target.id;
      const sample=plan.offense.get(id)!;
      const initial=structuredClone(sample(0));
      const axis=new Vector3(0,1,0);
      const old: Partial<Record<'left'|'right',Vector3>>={};
      let drift=0, travel=0, contacts=0, shifted=0, released=0, bank=0;
      const end=plan.model.routes.find(r=>r.playerId===id)!.endsAt;
      for(let tick=0;tick<=end*240;tick++) {
        const time=tick/240;
        const {positions,motion}=plan.at(time);
        const at=positions[id], facing=motion.facing[id], feet=sample(time);
        const frame={role:'X',attack:true,at,facing,feet,time,contacts:[]};
        const pose=solveBody(frame);
        if (tick%73===0) expect(solveChest(frame)).toEqual(pose.Torso);
        const cue=balanceCue(feet);
        if (cue.airborne) {
          expect(cue.shift).toBe(0);
          released++;
        } else if (Math.abs(cue.shift)>.3) {
          if (pose.Pelvis.at.x*cue.shift>0) shifted++;
        }
        bank=Math.max(bank,Math.abs(feet.bank));
        for (const side of ['left','right'] as const) {
          if (!feet[side].planted) { delete old[side]; continue; }
          const boot=side==='left'?pose.BootL:pose.BootR;
          const toe=new Vector3(0,-.094,-.194).applyQuaternion(boot.q)
            .add(boot.at).applyAxisAngle(axis,-facing).add(new Vector3(at.x,0,-at.y));
          if (!old[side]) { old[side]=toe; contacts++; }
          drift=Math.max(drift,toe.distanceTo(old[side]!));
        }
        travel=Math.max(travel,feet.travel?.into ?? 0);
      }
      if (process.env.CC_CONTACT_REPORT) console.log('Route',version,{drift,contacts,shifted,bank,travel});
      expect(travel).toBeGreaterThan(10);
      expect(contacts).toBeGreaterThan(5);
      expect(shifted).toBeGreaterThan(50);
      expect(released).toBeGreaterThan(0);
      expect(bank).toBeGreaterThan(.45);
      expect(drift*.9144).toBeLessThan(.02);
      expect(sample(0)).toEqual(initial);
    });
  }
});
