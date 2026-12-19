// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { plays } from '../../../coachDemo/catalog';
import { practiceLooks } from '../../../coachDemo/rehearsal';
import { groundContact } from '../../../../football-core/groundContact';
import { resolveLivePlay } from '../../../../football-core/livePlay';
import { gap } from '../../../../football-core/throwFlight';
import { solveBody, type Pose } from './body';
import { finishCue } from './finishPose';
import { gaitPlan } from './gaitPlan';
import { pairedPads } from './pairedPads';

const up=new Vector3(0,1,0);
type Plan=ReturnType<typeof gaitPlan>;

// Measure the actual rig in world coordinates, after foot placement,
// shoulder correction and arm-length constraints.
function trio(plan:Plan,time:number){
  const {play}=plan;
  const {positions,motion}=plan.at(time);
  const f=motion.finish!,ball=motion.football!;
  const contacts=pairedPads(plan,time,motion,positions);
  function actor(id:string,attack:boolean){
    const at=(attack?positions:motion.defense)[id];
    const facing=(attack?motion.facing:motion.facingDefense)[id];
    const role=(attack?play.players:play.defense!.defenders).find(p=>p.id===id)!.role;
    const feet=(attack?plan.offense:plan.defense).get(id)!(time);
    const cue=finishCue(id,attack,time,positions,motion)!;
    const pose=solveBody({at,facing,role,feet,time,attack,ball,fit:true,cue,contacts:contacts(id,attack)});
    const project=(joint:keyof Pose,lift=0)=>{
      const {q,at:v}=pose[joint];
      return new Vector3(0,lift,0).applyQuaternion(q).add(v)
        .applyAxisAngle(up,-facing).add(new Vector3(at.x,0,-at.y));
    };
    return {head:project('Head'),pads:project('Torso',.25),help:cue.help,
      hands:[project('WristL',-.07),project('WristR',-.07)]};
  }
  const runner=actor(f.targetId,true),primary=actor(f.tacklerId!,false),helper=actor(f.assist!.defenderId,false);
  const leather=new Vector3(ball.x,ball.height,-ball.y);
  return {
    reach:Math.min(...helper.hands.map(h=>runner.pads.distanceTo(h))),
    ball:Math.min(...helper.hands.map(h=>leather.distanceTo(h))),
    helmet:Math.min(runner.head.distanceTo(helper.head),primary.head.distanceTo(helper.head)),
    help:helper.help,
  };
}

describe('assignment release and second defender',()=>{
  it('only reduces remaining travel after actual reach and preserves pair separation',()=>{
    const fall=groundContact({runner:{x:0,y:0},defender:{x:.25,y:-.9},
      beforeRunner:{x:0,y:-.6},beforeDefender:{x:.25,y:-1.54},
      dt:.1,time:2,side:1,runnerRole:'RB',defenderRole:'SAM'});
    const joined=8;
    for(let i=0;i<=fall.frames;i++){
      const solo=fall.at(i),help=fall.at(i,joined);
      if(i<=joined)expect(help).toEqual(solo);
      expect(gap(help.runner,help.defender)).toBeCloseTo(gap(solo.runner,solo.defender),8);
    }
    expect(fall.at(fall.frames,joined).runner.y).toBeLessThan(fall.at(fall.frames).runner.y-.1);
  });

  it('holds declared perimeter matches and releases blocks ahead of down',()=>{
    const zone=plays.find(c=>c.id==='inside-zone@1')!;
    for(const flip of [false,true])for(const {play} of practiceLooks(zone,flip)){
      const model=resolveLivePlay(play),f=model.finish!;
      expect(f.assist).toBeUndefined();
      const roles=play.defense!.defenders;
      const assignments=new Map([['X','CB-W'],['Z','CB-S'],['Y','SAM'],['H','FS']]);
      const seen=new Set<string>();
      for(let t=1.71;t<=f.whistle;t+=1/60){
        const at=model.sample(t).positions,motion=model.liveMotion!(t);
        if(t>=f.ground!.down)expect(motion.contacts).toEqual([]);
        for(const c of motion.contacts){
          const role=play.players.find(p=>p.id===c.offenseId)!.role;
          const defender=roles.find(p=>p.id===c.defenseId)!.role;
          const target=assignments.get(role)??model.jobs[c.offenseId].target;
          expect(defender).toBe(target);
          expect(gap(at[c.offenseId],motion.defense[c.defenseId])).toBeLessThan(1.34);
          seen.add(role);
        }
      }
      for(const role of ['LT','LG','C','RG','RT','X','Y','Z'])expect(seen.has(role)).toBe(true);
    }
  });

  it('shows no outcome-specific defensive reach or watch during flight',()=>{
    const call=plays.find(c=>c.id==='slant-flat')!;
    const {play}=practiceLooks(call,false).find(l=>l.id==='cover-3')!;
    const model=resolveLivePlay(play),f=model.finish!;
    const time=f.arrival-.03;
    const positions=model.sample(time).positions,motion=model.liveMotion!(time);
    // Give the same visible pass a different eventual tackler.
    const alternate={...motion,finish:{...f,tacklerId:f.assist!.defenderId,assist:undefined}};
    for(const id of [f.tacklerId!,f.assist!.defenderId]){
      const actual=finishCue(id,false,time,positions,motion)!;
      expect(actual).toEqual(finishCue(id,false,time,positions,alternate));
      expect(actual.spread+actual.help+actual.hit).toBe(0);
    }
  });

  it('keeps an upright helper clear of both helmets and the ball on either flank',()=>{
    const reps=new Set<string>();
    for(const call of plays)for(const flip of [false,true])for(const {play,id} of practiceLooks(call,flip)){
      const model=resolveLivePlay(play),f=model.finish!,a=f.assist;
      if(!a)continue;
      const key=[call.id,id,flip].join('/');
      reps.add(key);
      expect(f.result,key).toBe('tackle');
      expect(a.defenderId).not.toBe(f.tacklerId);
      expect(a.arrived).toBeGreaterThan(f.contact);
      expect(a.released).toBeLessThan(f.ground!.down);
      const at=model.sample(a.arrived).positions[f.targetId];
      const defense=model.liveMotion!(a.arrived).defense;
      expect(gap(at,defense[a.defenderId])).toBeLessThanOrEqual(1.081);
      expect(gap(defense[f.tacklerId!],defense[a.defenderId])).toBeGreaterThan(1.22);
      const plan=gaitPlan(play,true,model);
      let active=0;
      for(let i=0;i<=60;i++){
        const t=f.contact+(f.whistle-f.contact)*i/60;
        const sample=trio(plan,t);
        expect(sample.helmet,key).toBeGreaterThan(.4);
        expect(sample.ball,key).toBeGreaterThan(.2);
        if(sample.help>.95){
          active++;
          expect(sample.reach,key).toBeLessThan(.36);
        }
        if(t>=a.released||t===f.contact)expect(sample.help,key).toBe(0);
      }
      expect(active,key).toBeGreaterThan(6);
      const reverse=trio(plan,a.arrived);
      trio(plan,f.whistle);
      expect(trio(plan,a.arrived)).toEqual(reverse);
    }
    // Exercise both a flank fit and a helper arriving behind a forward lean.
    for(const flip of [false,true]){
      expect(reps.has('slant-flat/cover-3/'+flip)).toBe(true);
      expect(reps.has('double-post/cover-1/'+flip)).toBe(true);
    }
  });
});
