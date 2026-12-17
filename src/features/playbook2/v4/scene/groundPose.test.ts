// @vitest-environment node
import { describe,expect,it } from 'vitest';
import { Vector3 } from 'three';
import { resolveLivePlay } from '../../../../football-core/livePlay';
import { plays } from '../../../coachDemo/catalog';
import { practicePlay } from '../../../coachDemo/rehearsal';
import { solveBody, type Pose } from './body';
import { finishCue } from './finishPose';
import { gaitPlan } from './gaitPlan';
import { pairedPads } from './pairedPads';

const up=new Vector3(0,1,0);
const palms=(pose:Pose)=>[pose.WristL,pose.WristR].map(w=>new Vector3(0,-.07,0).applyQuaternion(w.q).add(w.at));
const lowKnee=(pose:Pose)=>Math.min(pose.ShinL.at.y,pose.ShinR.at.y);
const highKnee=(pose:Pose)=>Math.max(pose.ShinL.at.y,pose.ShinR.at.y);

function rep(concept:string,mirror:boolean) {
  const play=practicePlay(plays.find(c=>c.id===concept)!,mirror)!;
  const live=resolveLivePlay(play),f=live.finish!;
  const plan=gaitPlan(play,true,live);
  const atTime=(time:number)=>{
    const {positions,motion}=plan.at(time);
    const contacts=pairedPads(plan,time,motion,positions);
    const ball=motion.football!;
    const actor=(attack:boolean)=>{
      const id=attack?f.targetId:f.tacklerId!;
      const at=(attack?positions:motion.defense)[id];
      const role=(attack?play.players:play.defense!.defenders).find(p=>p.id===id)!.role;
      const facing=(attack?motion.facing:motion.facingDefense)[id];
      const feet=(attack?plan.offense:plan.defense).get(id)!(time);
      const pose=solveBody({at,facing,role,feet,time,attack,ball,fit:true,
        cue:finishCue(id,attack,time,positions,motion),contacts:contacts(id,attack)});
      const world=(point:Vector3)=>point.clone().applyAxisAngle(up,-facing).add(new Vector3(at.x,0,-at.y));
      return {pose,world,head:world(pose.Head.at),hands:palms(pose).map(world)};
    };
    return {runner:actor(true),defender:actor(false),center:new Vector3(ball.x,ball.height,-ball.y)};
  };
  return {f,atTime};
}

describe.each(['slant-flat','inside-zone@1'])('%s landing',concept=>{
  it.each([false,true])('loads a knee, rolls and keeps the ball through the fall (mirrored %s)',mirror=>{
    const {f,atTime}=rep(concept,mirror);
    const down=f.ground!.down;
    const before=atTime(down-.085);
    const k=atTime(down),end=atTime(f.whistle);
    for(const actor of ['runner','defender'] as const){
      expect(lowKnee(before[actor].pose)).toBeGreaterThan(.135);
      expect(lowKnee(k[actor].pose)).toBeCloseTo(.124,4);
      const pose=end[actor].pose;
      expect(pose.Pelvis.at.y).toBeLessThan(.24);
      expect(pose.Head.at.y).toBeGreaterThan(.23);
      expect(pose.Head.at.y).toBeLessThan(.54);
      expect(pose.Head.at.y).toBeLessThan(k[actor].head.y-.25);
      expect(pose.BootL.at.distanceTo(pose.BootR.at)).toBeGreaterThan(.28);
      expect(up.clone().applyQuaternion(pose.Torso.q).y).toBeLessThan(.36);
    }
    expect(new Vector3(0,0,-1).applyQuaternion(end.runner.pose.Torso.q).y).toBeGreaterThan(.89);
    const belt=end.runner.world(end.runner.pose.Pelvis.at);
    for(const palm of end.defender.hands)expect(palm.distanceTo(belt)).toBeLessThan(.29);
    let shortest=Infinity,reach=0,error=0;
    for(let tick=0;tick<=100;tick++){
      const {runner,defender,center}=atTime(f.contact+(f.whistle-f.contact)*tick/100);
      shortest=Math.min(shortest,runner.head.distanceTo(defender.head));
      reach=Math.max(reach,runner.hands[f.side<0?0:1].distanceTo(center));
      for(const {pose:j} of [runner,defender])for(const side of ['L','R'] as const){
        const knee=j[`Shin${side}`].at;
        error=Math.max(error,Math.abs(knee.distanceTo(j[`Thigh${side}`].at)-.42),
          Math.abs(knee.distanceTo(j[`Boot${side}`].at)-.421));
      }
    }
    expect(shortest).toBeGreaterThan(.54);
    expect(reach).toBeLessThan(.20);
    expect(error).toBeLessThan(1e-7);
    expect(atTime(down).runner.pose).toEqual(k.runner.pose);
  });
});

it('folds the free knee differently in a square fit and a trailing wrap',()=>{
  const square=rep('inside-zone@1',false),trail=rep('slant-flat',false);
  expect(square.f.ground!.closingSpeed).toBeGreaterThan(trail.f.ground!.closingSpeed);
  const knee=(r:ReturnType<typeof rep>)=>highKnee(r.atTime(r.f.whistle).runner.pose);
  expect(knee(square)).toBeGreaterThan(knee(trail)+.06);
});
