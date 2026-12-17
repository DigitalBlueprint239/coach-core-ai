import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { newZoneRehearsal } from '../../../../football-core/zoneRehearsal';
import { ZONE_CLOCK } from '../../../../football-core/runGame';
import { plantTimes } from './plants';
import { footballRoll } from './footballMesh';
import { gaitPlan } from './gaitPlan';
import { solveBody, type Pose } from './body';
import { runningPose, runningSwing, receivingPose, resistancePose } from './capture';

describe('retargeted movement and grip continuity', () => {
  it('loops a full stride without mirroring one arm, and clamps one-shot actions', () => {
    const a=runningPose(0);
    expect(a).toEqual(runningPose(1));
    const pump=runningPose(.25);
    expect(pump.left.palm.distanceTo(pump.right.palm)).toBeGreaterThan(.25);
    expect(pump.left.palm.y).toBeGreaterThan(pump.right.palm.y);
    const opposite=runningPose(.75);
    expect(opposite.right.palm.y).toBeGreaterThan(opposite.left.palm.y);
    expect(a.left.palm.distanceTo(runningPose(.9999).left.palm)).toBeLessThan(.002);
    expect(runningSwing(.5).height).toBeGreaterThan(0);
    for (const action of [receivingPose,resistancePose]) {
      expect(action(-1)).toEqual(action(0));
      expect(action(2)).toEqual(action(1));
      expect(action(.37)).not.toEqual(action(.75));
    }
  });
  it('stops the snap spin and exposes opposite panels for mirrored exchanges',()=>{
    const {receive,mesh}=ZONE_CLOCK;
    expect(footballRoll(0,1)).toBe(footballRoll(-1,1));
    expect(footballRoll(receive,1)).toBeCloseTo(0);
    expect(footballRoll(receive,1)-footballRoll(0,1)).toBeGreaterThan(Math.PI*2);
    expect(footballRoll(mesh,1)).toBeCloseTo(-footballRoll(mesh,-1));
    expect(footballRoll(mesh,-1)).toBeCloseTo(footballRoll(1.7,-1));
    for(const sign of [1,-1]) for(let k=1;k<=408;k++){
      expect(Math.abs(footballRoll(k/240,sign)-footballRoll((k-1)/240,sign))).toBeLessThan(.21);
    }
  });
  it('indexes actual landings including post-contact steps and excludes stationary athletes',()=>{
    const plan=gaitPlan(newZoneRehearsal('synthetic','strong'),true);
    const sample=(role:string)=>plan.offense.get(plan.play.players.find(p=>p.role===role)!.id)!;
    for(const role of ['RB','QB','C','RG']){
      const read=sample(role);
      const stops=plantTimes(read,plan.model.duration);
      expect(stops.length).toBeGreaterThan(1);
      if(role==='RG') expect(stops.at(-1)).toBeGreaterThan(.65);
      for(const time of [...stops].reverse()){
        const prior=read(Math.max(0,time-1/120-.000001)), at=read(time);
        expect((!prior.left.planted && at.left.planted)||(!prior.right.planted && at.right.planted)).toBe(true);
      }
      expect(plantTimes(read,plan.model.duration)).toEqual(stops);
    }
    expect(plantTimes(sample('X'),plan.model.duration)).toEqual([]);
  });
  for(const dir of ['strong','weak'] as const) for(const fit of [true,false]) {
    it(dir+' '+(fit?'active':'held')+' keeps each wrist connected and continuous',()=>{
      const play=newZoneRehearsal('synthetic',dir);
      const plan=gaitPlan(play,fit);
      const previous=new Map<string,Pose>();
      let error=0, speed=0, rotation=0, bend=0;
      for(let i=-84;i<=408;i++){
        const t=i/240;
        const {motion,positions}=plan.at(t);
        for (const p of [...play.players,...play.defense!.defenders]){
          const attack='onLine' in p;
          const {id,role}=p;
          if(!/^(QB|RB|C|LG|RG|LT|RT|NT|DE-S|DE-W|DT-S)$/.test(role))continue;
          const at=(attack?positions:motion.defense)[id];
          const facing=(attack?motion.facing:motion.facingDefense)[id];
          const feet=(attack?plan.offense:plan.defense).get(id)!(t);
          const contacts=motion.contacts.filter(c=>attack?c.offenseId===id:fit&&c.defenseId===id)
            .map(c=>({at:attack?motion.defense[c.defenseId]:positions[c.offenseId],weight:c.weight,
              facing:attack?motion.facingDefense[c.defenseId]:motion.facing[c.offenseId]}));
          const pose=solveBody({at,facing,attack,role,time:t,feet,contacts,fit,ball:motion.football});
          const last=previous.get(id);
          for(const side of ['L','R'] as const){
            const arm=pose[`Forearm${side}`], wrist=pose[`Wrist${side}`];
            const goal=new Vector3(0,-.36,0).applyQuaternion(arm.q).add(arm.at);
            const center=new Vector3(0,-.07,0).applyQuaternion(wrist.q).add(wrist.at);
            error=Math.max(error,center.distanceTo(goal),Math.abs(1-wrist.q.length()));
            const pitch=new Vector3(0,-1,0).applyQuaternion(wrist.q).angleTo(new Vector3(0,-1,0).applyQuaternion(arm.q));
            bend=Math.max(bend,pitch);
            if(last) for (const key of [`Wrist${side}`,`Fingers${side}`] as const){
              const angle=pose[key].q.angleTo(last[key].q);
              rotation=Math.max(rotation,angle);
              speed=Math.max(speed,pose[key].at.distanceTo(last[key].at));
            }
          }
          previous.set(id,pose);
        }
      }
      if (process.env.CC_CONTACT_REPORT) console.log('Wrist',dir,{fit,error,speed,rotation,bend});
      expect(error).toBeLessThan(1e-6);
      expect(rotation).toBeLessThan(.25);
      expect(speed).toBeLessThan(.077);
      expect(bend).toBeLessThan(1.25);
    });
  }
});
