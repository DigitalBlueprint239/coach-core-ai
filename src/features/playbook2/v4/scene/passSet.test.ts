// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { SPREAD_FORMATIONS } from '../../../../football-core/content/formations.spread';
import { createPlayDocV4 } from '../../../../football-core/playDocumentV4';
import { flipPlay, setDefense } from '../../../../football-core/playEditsV4';
import { installPass } from '../../../../football-core/passInstall';
import { applyProtection } from '../../../../football-core/protection';
import { gaitPlan } from './gaitPlan';
import { pairedPads } from './pairedPads';
import { hipsFacing, solveBody, type BodyFrame } from './body';
import { buildFootwork } from './footwork';
import { plantTimes } from './plants';

const sides = ['left','right'] as const;
const up = new Vector3(0,1,0);
const stride = (t:number) => {
  const k = Math.max(0, Math.min(1,t));
  return k*k*(3-2*k);
};

describe('contact timing in the pocket', () => {
  it.each([1,-1])('keeps the same throwing side for a mirrored read %i', sign => {
    for (const [depth,duration,steps] of [[.7,.57,2],[1.78,.91,4]]) {
      const root = (t:number) => ({
        at:{x:0,y:-5-depth*stride((t-.10)/(duration-.10))},
        heading: hipsFacing('QB',sign*.37*stride((t-.25)/.31),false,t),
      });
      const gait = buildFootwork(root,2,'QB',false,undefined,'drop');
      const start = gait(.135);
      const plants = plantTimes(gait,2);
      expect(plants).toHaveLength(steps);
      expect(gait(.135).right.planted).toBe(false);
      expect(gait(.135).left.planted).toBe(true);
      expect(gait(2).right.at.y).toBeLessThan(gait(2).left.at.y-.16);
      expect(gait(2)).toEqual(gait(3));
      expect(gait(.135)).toEqual(start);
      let ankle = 0, hip = 1, drift = 0, support = true, separation = Infinity;
      let previous = gait(0);
      for(let i=1;i<=240;i++) {
        const t=i/240;
        const feet = gait(t);
        const at = root(t).at;
        const facing = sign*.37*stride((t-.25)/.31);
        const pose = solveBody({ role:'QB',at,facing,time:t,attack:true,contacts:[],feet });
        support &&= feet.left.planted || feet.right.planted;
        hip = Math.min(hip,pose.Pelvis.at.y);
        separation = Math.min(separation,pose.BootL.at.distanceTo(pose.BootR.at));
        for (const key of sides) {
          const old = previous[key], foot = feet[key];
          ankle = Math.max(ankle,Math.hypot(old.at.x-foot.at.x,old.at.y-foot.at.y,old.height-foot.height));
          if (foot.planted) {
            const boot = pose[key==='left'?'BootL':'BootR'].at.clone().applyAxisAngle(up,-facing);
            drift = Math.max(drift, Math.hypot(boot.x+at.x-foot.at.x,at.y-boot.z-foot.at.y,boot.y-.094));
          }
        }
        previous=feet;
      }
      expect(support).toBe(true);
      expect(ankle).toBeLessThan(.071);
      expect(hip).toBeGreaterThan(.57);
      expect(drift).toBeLessThan(1e-5);
      expect(separation).toBeGreaterThan(.22);
    }
  });
  it.each([-1,1])('leads the tackle kick with the outside foot on side %i', side => {
    const root = (t:number) => ({
      at:{x:side*(4.6+.59*stride(t/.69)), y:-.5-1.14*stride(t/.69)},
      heading:side*.18*stride(t/.69),
    });
    const role = side > 0 ? 'RT' : 'LT';
    const gait = buildFootwork(root,1.45,role,true,undefined,'set');
    const outside=side>0?'right':'left', inside=side>0?'left':'right';
    expect(gait(.082)[outside].planted).toBe(false);
    expect(gait(.082)[inside].planted).toBe(true);
    expect(plantTimes(gait,1.45)).toHaveLength(4);
    let lane=Infinity,concurrent=0,move=0;
    for (let i=1;i<=240;i++) {
      const feet=gait(i/240), prev=gait((i-1)/240);
      lane=Math.min(lane,feet.right.at.x-feet.left.at.x);
      if(!feet.left.planted&&!feet.right.planted) concurrent++;
      for(const f of sides) {
        if(feet[f].planted&&prev[f].planted) move=Math.max(move,Math.hypot(
          feet[f].at.x-prev[f].at.x,feet[f].at.y-prev[f].at.y));
      }
    }
    expect(lane).toBeGreaterThan(.26);
    expect(concurrent).toEqual(0);
    expect(move).toBeLessThan(1e-8);
  });
  it('holds the snap at the chest on both gloves until the coach pauses for the read', () => {
    const gait = buildFootwork(t=>({at:{x:0,y:-5-.67*stride(t/.62)},heading:hipsFacing('QB',0,false,t)}),
      2.4,'QB',false,undefined,'drop');
    for(const time of [.25,.39,.62,.82,1.13,1.7,2.4]) {
      const at={x:0,y:-5-.67*stride(time/.62)};
      const ball:BodyFrame['ball']={x:.07,y:at.y+.40,exchangeSide:1,height:1.25,phase:'catch',pitch:.11,yaw:0};
      const pose = solveBody({role:'QB',at,time,facing:0,attack:true,ball,contacts:[],feet:gait(time)});
      for(const wrist of [pose.WristL,pose.WristR]) {
        const center = new Vector3(0,-.07,0).applyQuaternion(wrist.q).add(wrist.at);
        expect(center.distanceTo(new Vector3(.07,1.25,-.40))).toBeCloseTo(.143,2);
      }
    }
  });
});

function pocket(id:string, mirror:boolean) {
  const draft = createPlayDocV4('demo', SPREAD_FORMATIONS[0], id);
  const play = applyProtection(installPass(setDefense(draft,'cover-3'),id),{kind:'half-slide',side:'right'});
  return gaitPlan(mirror ? flipPlay(play) : play,false);
}

describe('live pass rehearsal', () => {
  it.each([false,true])('plays every Slant Flat job and keeps planted ankles fixed, mirror %s', mirror => {
    const plan = pocket('slant-flat',mirror);
    expect(plan.at(.3).motion.pass).toBe(true);
    const players = plan.play.players;
    expect(players).toHaveLength(11);
    let drift = 0, jump = 0, swing = 0, separation = 1;
    for(const player of players) {
      const {id,role} = player;
      const gait = plan.offense.get(id)!;
      const first = gait(0);
      expect(first.moving,role).toBe(true);
      expect(plantTimes(gait,plan.model.duration).length,role).toBeGreaterThanOrEqual(2);
      if (plan.model.routes.some(r=>r.playerId===id)) continue;
      expect(first.pass).toBe(role==='QB' ? 'drop' : role==='RB' ? 'scan' : 'set');
      let prev = first;
      const air = {left:0,right:0};
      let trunk = 0;
      for(let i=0;i<=Math.floor(plan.model.duration*120);i++) {
        const time = i/120;
        const feet = gait(time);
        const {motion,positions} = plan.at(time);
        const at = positions[id], facing = motion.facing[id];
        const contacts = pairedPads(plan,time,motion,positions)(id,true);
        const pose = solveBody({role,at,time,facing,feet,attack:true,contacts,fit:true,ball:motion.football});
        trunk = Math.max(trunk,Math.abs(pose.Torso.at.y-first.hip));
        separation = Math.min(separation,pose.BootL.at.distanceTo(pose.BootR.at));
        if (!feet.left.planted && !feet.right.planted) throw new Error(role+' lost both supports at '+time);
        for (const key of sides) {
          const old = prev[key], foot = feet[key];
          const delta = Math.hypot(old.at.x-foot.at.x,old.at.y-foot.at.y,old.height-foot.height);
          jump = Math.max(jump,delta);
          air[key] = foot.planted ? 0 : air[key]+1/120;
          swing = Math.max(swing,air[key]);
          if(foot.planted) {
            const boot = pose[key==='left'?'BootL':'BootR'].at.clone().applyAxisAngle(up,-facing);
            drift = Math.max(drift,old.planted ? delta : 0,
              Math.hypot(boot.x+at.x-foot.at.x,at.y-boot.z-foot.at.y,boot.y-.094));
          }
        }
        prev = feet;
      }
      expect(trunk,role).toBeGreaterThan(.005);
      expect(gait(0)).toEqual(first);
    }
    expect(separation).toBeGreaterThan(.25);
    expect(jump).toBeLessThan(.105);
    expect(drift).toBeLessThan(1e-5);
    expect(swing).toBeLessThan(.30);
  });

  it.each(['slant-flat','four-verticals'])('sets before the hitch and fits both sets of pads on %s', id => {
    const plan = pocket(id,false);
    const qb = plan.play.players.find(p=>p.role==='QB')!;
    const marks = plantTimes(plan.offense.get(qb.id)!,plan.model.duration);
    const stop = plan.model.pass!.plant;
    expect(marks.filter(t=>t<stop+.035)).toHaveLength(id==='slant-flat'?2:4);
    expect(marks.at(-1)!).toBeGreaterThan(stop);
    let gap = 0;
    for(const time of [.72,1.04,plan.model.duration]) {
      const {motion,positions} = plan.at(time);
      const pads = pairedPads(plan,time,motion,positions);
      expect(motion.contacts).toHaveLength(4);
      for(const pair of motion.contacts) for(const attack of [true,false]) {
        const playerId = attack ? pair.offenseId : pair.defenseId;
        const role = (attack ? plan.play.players : plan.play.defense!.defenders).find(p=>p.id===playerId)!.role;
        const at = (attack ? positions : motion.defense)[playerId];
        const facing = (attack ? motion.facing : motion.facingDefense)[playerId];
        const feet = (attack ? plan.offense : plan.defense).get(playerId)!(time);
        const contacts = pads(playerId,attack);
        const other = contacts[0];
        expect(other.chest).toBeDefined();
        const pose = solveBody({role,at,time,facing,feet,attack,contacts,fit:true,ball:motion.football});
        for(const wrist of [pose.WristL,pose.WristR]) {
          const palm = new Vector3(0,-.07,0).applyQuaternion(wrist.q).add(wrist.at)
            .applyAxisAngle(up,-facing).add(new Vector3(at.x-other.at.x,0,other.at.y-at.y))
            .applyAxisAngle(up,other.facing!).sub(other.chest!.at).applyQuaternion(other.chest!.q.clone().invert());
          const surface = .254-.042*Math.min(1,Math.max(0,(Math.abs(palm.x)-.13)/.18));
          gap = Math.max(gap,Math.abs(palm.z+surface));
        }
      }
    }
    expect(gap).toBeLessThan(.02);
  });
});
