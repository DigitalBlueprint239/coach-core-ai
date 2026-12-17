// @vitest-environment node
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { resolveLivePlay } from '../../../../football-core/livePlay';
import { plays } from '../../../coachDemo/catalog';
import { practiceLooks } from '../../../coachDemo/rehearsal';
import { gaitPlan } from './gaitPlan';
import { pairedPads } from './pairedPads';
import { solveBody, type Pose } from './body';
import { finishCue } from './finishPose';
import { receivingTask, throwingTask } from './taskCapture';
import { compactThrow, fullThrow, gatherHands } from './taskCaptureData';

const palm=(j:Pose,s:'R'|'L')=>{
  const w=j[`Wrist${s}`];
  return new Vector3(0,-.07,0).applyQuaternion(w.q).add(w.at);
};
const up=new Vector3(0,1,0);

describe('CMU football gestures',()=>{
  it('samples each recorded throw separately, smoothly mixes them and supports reverse seeks',()=>{
    expect([compactThrow.length,fullThrow.length,gatherHands.length]).toEqual([35,39,31]);
    const compact=throwingTask(-.17,.53)!;
    const full=throwingTask(-.17,1.2)!;
    const mid=throwingTask(-.17,.86)!;
    expect(full.pole.distanceTo(compact.pole)).toBeGreaterThan(.03);
    expect(full.guide.clone().lerp(compact.guide,.5).distanceTo(mid.guide)).toBeLessThan(1e-8);
    expect(throwingTask(.25,.55)!.sweep.y).toBeLessThan(throwingTask(0,.55)!.sweep.y);
    expect(throwingTask(-.17,.53)).toEqual(compact);
    expect(receivingTask(0).height).toBeGreaterThan(.985);
    expect(receivingTask(-.32).height).toBeLessThan(.1);
    expect(receivingTask(.305).height).toBeLessThan(.6);
  });

  it('keeps the throwing hand on the ball, follows through and meets a catch in either direction',()=>{
    let count=0, caught=0, step=0, elbow=0, roll=0, shellError=0, handGap=Infinity, catchGap=0;
    let receiverRoll=0, tuckTurn=0;
    for(const card of plays)for(const mirror of [false,true])for(const {play} of practiceLooks(card,mirror)){
      if(!play.install)continue;
      const live=resolveLivePlay(play), f=live.finish!, plan=gaitPlan(play,true,live);
      count++;
      function sample(id:string,time:number) {
        const {positions,motion}=plan.at(time);
        const at=positions[id],facing=motion.facing[id],ball=motion.football!;
        const center=new Vector3(ball.x-at.x,ball.height,at.y-ball.y).applyAxisAngle(up,facing);
        const axis=new Vector3(0,Math.sin(ball.pitch),-Math.cos(ball.pitch)).applyAxisAngle(up,facing-ball.yaw);
        const cue=finishCue(id,true,time,positions,motion);
        const contacts=pairedPads(plan,time,motion,positions)(id,true);
        const role=play.players.find(p=>p.id===id)!.role;
        const pose=solveBody({at,facing,attack:true,role,time,ball,feet:plan.offense.get(id)!(time),cue,contacts,fit:true});
        return {pose,axis,center,cue};
      }
      let prev=sample(f.qbId,f.release-.40).pose;
      for(let i=-95;i<=166;i++){
        const {pose,center,axis,cue}=sample(f.qbId,f.release+i/240);
        if(i===-40)expect(cue?.throwPose?.weight).toBe(1);
        const hand=palm(pose,'R');
        handGap=Math.min(handGap,hand.distanceTo(palm(pose,'L')));
        if(i<=0){
          const delta=hand.sub(center),along=delta.dot(axis);
          const across=Math.sqrt(Math.max(0,delta.lengthSq()-along*along));
          shellError=Math.max(shellError,Math.abs(Math.hypot(along/.194,across/.143)-1));
        }
        for(const side of ['L','R'] as const){
          step=Math.max(step,palm(pose,side).distanceTo(palm(prev,side)));
          elbow=Math.max(elbow,pose[`Forearm${side}`].at.distanceTo(prev[`Forearm${side}`].at));
          roll=Math.max(roll,pose[`Wrist${side}`].q.angleTo(prev[`Wrist${side}`].q));
        }
        prev=pose;
      }
      const {pose,center,cue}=sample(f.targetId,f.arrival);
      expect(cue?.gather?.height).toBeGreaterThan(.985);
      if(f.result==='incomplete')continue;
      caught++;
      let last=sample(f.targetId,f.arrival-.35);
      for(let i=-83;i<=132;i++){
        const now=sample(f.targetId,f.arrival+i/240);
        for(const side of ['L','R'] as const){
          const wrist=`Wrist${side}` as const;
          receiverRoll=Math.max(receiverRoll,now.pose[wrist].q.angleTo(last.pose[wrist].q));
        }
        if(i>0)tuckTurn=Math.max(tuckTurn,now.axis.angleTo(last.axis));
        last=now;
      }
      catchGap=Math.max(catchGap,...(['L','R'] as const).map(s=>palm(pose,s).distanceTo(center)));
    }
    expect(count).toBeGreaterThanOrEqual(70);
    expect(caught).toBeGreaterThan(0);
    expect(roll).toBeLessThan(.25);
    expect(elbow).toBeLessThan(.06);
    expect(step).toBeLessThan(.075);
    expect(shellError).toBeLessThan(.08);
    expect(handGap).toBeGreaterThan(.19);
    expect(catchGap).toBeLessThan(.195);
    expect(receiverRoll).toBeLessThan(.25);
    expect(tuckTurn).toBeLessThan(.1);
  },30000);
});
