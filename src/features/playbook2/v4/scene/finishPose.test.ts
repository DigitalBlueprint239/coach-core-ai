// @vitest-environment node
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Finish } from '../../../../football-core/finishTypes';
import type { TeachingMotion } from '../../../../football-core/teachingMotion';
import { makeThrow } from '../../../../football-core/throwFlight';
import { resolveLivePlay } from '../../../../football-core/livePlay';
import { plays } from '../../../coachDemo/catalog';
import { practiceLooks, practicePlay } from '../../../coachDemo/rehearsal';
import { gaitPlan } from './gaitPlan';
import { pairedPads } from './pairedPads';
import { solveBody, type Pose } from './body';
import { buildFootwork } from './footwork';
import { finishCue } from './finishPose';

const release=1.34, arrival=2.09, contact=2.97, whistle=3.43;
const up=new Vector3(0,1,0);
const finish:Finish={kind:'pass',qbId:'q',primaryId:'x',targetId:'w',keyId:'k',readAt:1.06,release,arrival,contact,whistle,
  tacklerId:'d',result:'tackle',spot:{x:8,y:3},side:1,reason:'Synthetic joint check'};
const poses={
  q:{at:{x:0,y:-5},facing:0,role:'QB',attack:true},
  w:{at:{x:8,y:3},facing:0,role:'Z',attack:true},
  d:{at:{x:8,y:3.89},facing:Math.PI,role:'CB-S',attack:false},
};
const positions={q:poses.q.at,w:poses.w.at,x:{x:-8,y:1}};
const motion={enabled:false,available:false,defense:{k:{x:-4,y:3},d:poses.d.at},facingDefense:{d:Math.PI},
  contacts:[],facing:{q:0,w:0},pass:true,finish};
const feet=Object.fromEntries(Object.entries(poses).map(([k,{at,facing,role}])=>
  [k,buildFootwork(()=>({at,heading:facing}),whistle,role,false,undefined,k==='q'?'drop':undefined)]));
function pose(id:keyof typeof poses,time:number,ball:NonNullable<TeachingMotion['football']>,result:Finish['result']='tackle') {
  const cue=finishCue(id,poses[id].attack,time,positions,{...motion,finish:{...finish,result},football:ball});
  return solveBody({...poses[id],time,ball,feet:feet[id](time),cue,contacts:[]});
}
const palm=(j:Pose,side:'L'|'R') => {
  const w=j['Wrist'+side as 'WristL'|'WristR'];
  return new Vector3(0,-.07,0).applyQuaternion(w.q).add(w.at);
};
const downfield={x:0,y:10};
const throwBall=makeThrow(finish,positions.q,0,downfield,Math.PI);
function passer(t:number) {
  const ball=throwBall(release+t,positions.q,0,downfield,Math.PI,
    {x:.07,height:1.25,y:-4.6,yaw:0,pitch:.09,phase:'catch',exchangeSide:1});
  const axis=new Vector3(0,Math.sin(ball.pitch),-Math.cos(ball.pitch)).applyAxisAngle(up,-ball.yaw);
  return {j:pose('q',release+t,ball),ball:new Vector3(ball.x,ball.height,-ball.y-5),axis};
}

describe('throw, catch and stop',()=>{
  it.each([false,true])('meets the live Slant Flat throw and keeps the ball through the whistle (mirrored %s)',mirror=>{
    const play=practicePlay(plays.find(c=>c.id==='slant-flat')!,mirror)!;
    const live=resolveLivePlay(play);
    const f=live.finish!;
    const plan=gaitPlan(play,true,live);
    function sample(id:string,time:number){
      const {positions,motion}=plan.at(time);
      const player=play.players.find(p=>p.id===id)!;
      const at=positions[id], facing=motion.facing[id];
      const ball=motion.football!;
      const center=new Vector3(ball.x-at.x,ball.height,at.y-ball.y).applyAxisAngle(up,facing);
      const cue=finishCue(id,true,time,positions,motion);
      const contacts=pairedPads(plan,time,motion,positions)(id,true);
      const j=solveBody({at,facing,attack:true,role:player.role,time,ball,feet:plan.offense.get(id)!(time),cue,contacts,fit:true});
      return {left:palm(j,'L').distanceTo(center),right:palm(j,'R').distanceTo(center),j,cue};
    }
    expect(f.result).not.toBe('incomplete');
    const read=sample(f.qbId,f.release-.21);
    const release=sample(f.qbId,f.release);
    const catchAt=sample(f.targetId,f.arrival);
    const stopped=sample(f.targetId,f.whistle);
    expect(read.cue!.eyes).not.toBeCloseTo(release.cue!.eyes,3);
    expect(release.right).toBeLessThan(.21);
    expect(sample(f.qbId,f.release+.135).right).toBeGreaterThan(1);
    expect(catchAt.left).toBeCloseTo(.143,2);
    expect(catchAt.right).toBeCloseTo(.143,2);
    for(let t=f.arrival;t<f.whistle;t+=1/60){
      const {left,right}=sample(f.targetId,t);
      expect(f.side<0?left:right).toBeLessThan(.21);
    }
    expect(f.side<0?stopped.left:stopped.right).toBeLessThan(.21);
    expect(sample(f.targetId,f.arrival).j).toEqual(catchAt.j);
  });
  it('loads the throwing shoulder, releases the ball and follows through across the body',()=>{
    let error=0,jump=0,previous=passer(-.38).j;
    for(let i=-91;i<=134;i++){
      const {j,ball,axis}=passer(i/240);
      const hand=palm(j,'R');
      jump=Math.max(jump,hand.distanceTo(palm(previous,'R')),j.ForearmR.at.distanceTo(previous.ForearmR.at));
      if(i<=0){
        const delta=hand.clone().sub(ball);
        const along=delta.dot(axis);
        const across=Math.sqrt(Math.max(0,delta.lengthSq()-along*along));
        error=Math.max(error,Math.abs(Math.hypot(along/.194,across/.143)-1));
      }
      previous=j;
    }
    if(process.env.CC_CONTACT_REPORT)console.log({jump,error});
    expect(error).toBeLessThan(.1);
    expect(jump).toBeLessThan(.08);
    expect(palm(passer(-.06).j,'R').y).toBeGreaterThan(1.72);
    expect(palm(passer(.24).j,'R').x).toBeLessThan(-.03);
    expect(palm(passer(.12).j,'R').distanceTo(passer(.12).ball)).toBeGreaterThan(1.7);
  });
  it.each([1,-1])('closes two hands on the reception and tucks toward side %i',side=>{
    const ball={x:8,height:1.36,y:3.56,yaw:Math.PI,pitch:-.2,phase:'carry' as const,exchangeSide:side};
    const receive=pose('w',arrival,ball);
    for(const hand of ['L','R'] as const){
      const center=palm(receive,hand);
      expect(center.distanceTo(new Vector3(0,1.36,-.56))).toBeCloseTo(.143,2);
    }
    const tucked={...ball,x:8+.25*side,height:1.13,y:3.375,yaw:0,pitch:.24};
    const finish=pose('w',whistle,tucked);
    const near=palm(finish,side===1?'R':'L');
    const far=palm(finish,side===1?'L':'R');
    const point=new Vector3(.25*side,1.13,-.375);
    expect(near.distanceTo(point)).toBeLessThan(.20);
    expect(far.distanceTo(point)).toBeLessThan(.21);
    expect(palm(pose('w',whistle,tucked,'incomplete'),side===1?'R':'L').distanceTo(point)).toBeGreaterThan(.27);
    expect(finish).toEqual(pose('w',whistle,tucked));
  });
  it('lowers the closing defender and gathers on either side of the runner',()=>{
    const ball={x:8.25,height:1.13,y:3.375,yaw:0,pitch:.24,phase:'carry' as const,exchangeSide:1};
    const closing=pose('d',contact-.42,ball),held=pose('d',whistle,ball);
    expect(held.Pelvis.at.y).toBeLessThan(closing.Pelvis.at.y-.1);
    expect(held.Head.at.y).toBeLessThan(closing.Head.at.y);
    for(const side of ['L','R'] as const){
      const hand=palm(held,side).applyAxisAngle(up,-Math.PI);
      expect(Math.abs(hand.z-.89)).toBeLessThan(.08);
      expect(Math.abs(hand.x)).toBeCloseTo(.262,1);
    }
    expect(held).not.toEqual(pose('d',whistle,ball,'out'));
  });
  it('avoids whipping the head around when a pass crosses behind a defender',()=>{
    const crossing=(x:number)=>pose('d',release+.4,{
      x,height:2.08,y:5,yaw:Math.PI/2,pitch:0,phase:'flight',exchangeSide:1,
    }).Head.q;
    expect(crossing(7.99).angleTo(crossing(8.01))).toBeLessThan(.05);
  });
  it.each([['four-verticals','cover-3'],['slant-flat','cover-2']])(
    'keeps all 22 bases supported through a long pursuit or a pivot in %s vs %s',(concept,look)=>{
      const call=plays.find(c=>c.id===concept)!;
      const {play}=practiceLooks(call,true).find(p=>p.id===look)!;
      const model=resolveLivePlay(play);
      const plan=gaitPlan(play,true,model);
      const all=[...plan.offense.values(),...plan.defense.values()];
      expect(all).toHaveLength(22);
      const last=all.map(fn=>fn(0));
      let minHip=1, bankJump=0;
      for(let t=0;t<model.finish!.whistle;t+=1/60){
        all.forEach((fn,i)=>{
          const pose=fn(t);
          minHip=Math.min(minHip,pose.hip);
          bankJump=Math.max(bankJump,Math.abs(pose.bank-last[i].bank));
          last[i]=pose;
        });
      }
      expect(minHip).toBeGreaterThan(.52);
      expect(bankJump).toBeLessThan(.65);
    });
});
