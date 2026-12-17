import { Euler, Quaternion, Vector3 } from 'three';
import type { BodyFrame, Pose } from './body';
import type { FinishCue } from './finishPose';
import { ease, mix } from '../../../../football-core/throwFlight';

const v=(x:number,y:number,z:number)=>new Vector3(x,y,z);
const down=v(0,-1,0);
const up=v(0,1,0);
const rotate=(pitch:number,yaw=0,roll=0)=>new Quaternion().setFromEuler(new Euler(pitch,yaw,roll,'YXZ'));
type Landing=NonNullable<FinishCue['landing']>;

// All targets are in the player's own moving frame. During the entry the
// camera, aiming point and defender can turn independently of the runner.
// Keep helmets out of the same lane as the shoulders meet. The closing
// defender gathers to the near hip while the runner's chest stays behind
// the inside pad. Correct the long axis without spinning a shoulder socket.
export function slotShoulders(frame:BodyFrame,chest:Quaternion){
  const {at,facing,attack,cue}=frame;
  const entry=cue?.entry;
  if(!entry?.amount)return;
  const {opponent,amount,side}=entry;
  const n=v(opponent.x-at.x,0,at.y-opponent.y).applyAxisAngle(up,facing).normalize();
  const tangent=v(-n.z,0,n.x);
  const axis=up.clone().applyQuaternion(chest);
  const phase=cue?.landing?.phase ?? 0;
  const drive=attack?Math.min(.17,axis.dot(n)):.18+.194*ease(phase,.22,.49);
  const pass=attack?axis.dot(tangent):-.43*side;
  const slot=n.multiplyScalar(drive).addScaledVector(tangent,pass);
  slot.y=Math.sqrt(Math.max(.001,1-slot.lengthSq()));
  const tilt=new Quaternion().setFromUnitVectors(axis,slot.normalize());
  chest.premultiply(new Quaternion().slerp(tilt,amount));
}

export function groundTrunk(frame:BodyFrame,g:Landing,hip:Vector3,chest:Quaternion){
  const {phase,drop,blend,side,load,settle,lean,bend,twist}=g;
  const defend=!frame.attack;
  const loadHeight=defend?.683-.212*drop-.092*load-.196*settle:g.hip;
  const aim=defend
    ? rotate(-(.54+.57*lean+.137*settle),side*(.17+1.22*ease(phase,.18,.89)))
      .multiply(rotate(0,.25*side*lean))
    : rotate(-bend).multiply(rotate(0,twist));
  hip.lerp(v(0,loadHeight,0),blend);
  chest.slerp(aim,blend);
}

export function groundSpine(pose:Pose,g:Landing,defend:boolean){
  const {blend,side,drop,settle,roll,lean}=g;
  const {Torso,Head,Pelvis}=pose;
  const pelvis=defend
    ? rotate(-.08-.99*drop,side*.52*lean)
    : rotate(-.11-.81*drop-.13*settle).multiply(rotate(0,side*(1.58*roll+.922*settle)));
  Pelvis.q.slerp(pelvis,blend);
  // The neck follows the shoulders with the chin drawing in on the fall.
  const neck=v(0,.807,-.018).applyQuaternion(Torso.q).add(Torso.at);
  neck.y+=defend?.058*lean:.016*lean;
  Head.at.lerp(neck,blend);
  const gaze=Torso.q.clone().multiply(rotate(.25-.32*lean,side*(defend?-.26:.13)));
  Head.q.slerp(gaze,blend);
}

const axis=(d:Vector3)=>new Quaternion().setFromUnitVectors(down,d.clone().normalize());

// The gait solver owns every plant on approach. As support transfers to the
// knee it yields to two articulated segments, each retaining its bind length.
// Vary the vertical component first and solve the horizontal reach from it.
function endpoint(start:Vector3,direction:Vector3,length:number,height:number) {
  const h=Math.min(length,Math.max(-length,height-start.y));
  const span=Math.sqrt(Math.max(0,length*length-h*h));
  return start.clone().add(v(direction.x,0,direction.z).normalize().multiplyScalar(span)).addScaledVector(up,h);
}

export function groundLeg(pose:Pose,letter:'L'|'R',g:Landing,defend:boolean){
  const {phase,side,blend,load,settle,impact,coast}=g;
  const sign=letter==='L'?-1:1;
  const thigh=pose['Thigh'+letter as 'ThighL'|'ThighR'];
  const shin=pose['Shin'+letter as 'ShinL'|'ShinR'];
  const boot=pose['Boot'+letter as 'BootL'|'BootR'];
  // Opposite legs carry the two bodies. The far leg takes one last short
  // step while the near shin folds, with the toe turning under the instep.
  const trailing=sign===(defend?-side:side);
  const fold=ease(phase,trailing?.11:.24,.74);
  const pivot=ease(phase,.36,.92);
  const socket=v(.145*sign,-.005,0).applyQuaternion(pose.Pelvis.q).add(pose.Pelvis.at);
  const hip=thigh.at.lerp(socket,blend);
  const targetKnee=defend
    ? v(sign*(trailing?.44:.23+.42*impact*pivot),0,mix(-.78,trailing?.67:.94,pivot))
    : v(-side*mix(trailing?.24:.61,trailing?.82:1,pivot),0,mix(-1,trailing?.9:.29,pivot))
        .lerp(v(-side*(trailing?-.08:.96+.24*impact),0,trailing?.90:.49),settle);
  // A square collision folds the free leg higher. On a trailing wrap
  // the remaining speed carries both shins farther along the grass.
  const free=defend?.139+.069*impact:.396+.113*impact-.04*coast;
  const bend=trailing?mix(.33,.124,ease(phase,.27,.74)):mix(.455,free,settle);
  const low=endpoint(hip,targetKnee,.42,bend);
  const toward=shin.at.clone().lerp(low,fold).sub(hip).normalize();
  const floor=mix(trailing?.222:.17,trailing?.124:.13,ease(phase,.49,.74));
  const y=Math.max(floor,hip.y+toward.y*.42);
  const knee=endpoint(hip,toward,.42,y);
  const lift=trailing?.094+.11*load-.041*settle:.094+.09*settle;
  const heel=trailing ? v(sign*.12,0,1) : v(sign*.22,0,1);
  if(!defend)heel.x+=settle*side*(trailing?.27:-.119+.08*impact);
  const goal=endpoint(knee,heel,.421,lift);
  const delta=boot.at.clone().lerp(goal,fold).sub(knee).normalize();
  const turn=defend?sign*.26:side*mix(.34,1.35,pivot);
  const shoe=rotate(trailing?-1.21+.84*settle:-.59*settle,turn,
    (defend?sign*.22:-side*1.15)*settle);
  boot.q.slerp(shoe,fold);
  const normal=v(0,1,0).applyQuaternion(boot.q.clone().invert());
  const studs=.094*normal.y+Math.abs(normal.x)*.078+Math.max(.194*normal.z,-.088*normal.z)
    +(trailing?.027:0)*fold*(1-settle);
  const ankle=endpoint(knee,delta,.421,Math.max(studs,knee.y+delta.y*.421));
  thigh.q.copy(axis(knee.clone().sub(hip)));
  shin.at.copy(knee);
  shin.q.copy(axis(ankle.clone().sub(knee)));
  boot.at.copy(ankle);
}

// The normal downward bind axis becomes singular as a supine carrier
// raises a forearm vertically. Solve the roll in the shoulder frame instead.
export function armRoll(chest:Quaternion,toward:Vector3,base:Quaternion,g:Landing){
  const local=toward.applyQuaternion(chest.clone().invert());
  const target=axis(local).premultiply(chest);
  base.slerp(target,ease(g.phase,.16,.52));
}

// The inside arm holds the trailing hip. The high arm reaches across the
// back. The belt moves with the carrier rather than staying at standing height.
export function wrapOnGround(g:Landing,target:Vector3,sign:number,aim:Vector3,elbow:Vector3) {
  const {side,phase,blend,settle,impact}=g;
  const high=sign===side;
  const belt=target.clone().add(v((high?.11:.042)*side,high?.067-.107*settle:.04+.034*impact,high?-.21:.191));
  const old=target.clone().add(v(.225*sign,.057,.013));
  const gather=old.lerp(belt,ease(phase,.05,.5));
  aim.lerp(gather,blend);
  elbow.lerp(v(sign*.44,high?-.48:-.286,high?-1.15:.85),blend);
}
