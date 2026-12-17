import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Pose } from './body';
import { ZONE_CLOCK } from '../../../../football-core/runGame';
import { snapGrip } from './exchangeHands';
import type { Palm } from './finishPose';

type Grip = {
  side: 'L'|'R'; center: Vector3; forearm: Quaternion;
  ballAxis?: Vector3;
  ball?: Vector3; near: boolean; qb: boolean; rb: boolean; time: number; drop?:boolean;
  strike: number; ground: number; hike: number; opening: number; present?:number;
  palm?: Palm; released?: number; wrap?: number;
};
const smooth = (value:number, from:number, to:number) => {
  const u = Math.min(1,Math.max(0,(value-from)/(to-from)));
  return u*u*(3-2*u);
};
const zAxis = new Vector3(0,0,1);
// Fingers pointing upfield between the loaded stance and pad strike.
const present = new Quaternion(Math.SQRT1_2,0,0,Math.SQRT1_2);
const { receive, mesh, handoff } = ZONE_CLOCK;

// The contact solver positions the middle of the glove. Orient the palm
// against the leather or the opposing pad, keeping that same point pinned.
// The wrist and knuckles have separate pivots in the Blender bind pose.
export function gripPose(pose:Pose,g:Grip) {
  const { side, center, forearm, time, ball, near, qb, rb }=g;
  const sign=side==='R'?1:-1;
  const q=forearm.clone();
  const frame=(normal:Vector3, fingers:Vector3, strength:number, gather=false)=>{
    if (strength<=0) return;
    const x=normal.normalize().multiplyScalar(-sign);
    const z=new Vector3().crossVectors(fingers,x);
    if (z.lengthSq()<1e-5) return;
    z.normalize();
    const y=new Vector3().crossVectors(z,x);
    const target=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,y,z));
    if (gather) {
      // On release the forearm can cross 180 degrees from the pad frame.
      // Pass through the same neutral roll in both directions, so the
      // shortest quaternion arc cannot switch sides on a mirrored climb.
      q.slerp(present,strength).slerp(present.clone().slerp(target,strength),strength);
    } else q.slerp(target,strength);
  };
  // Roll the glove a few degrees toward the little finger around its
  // long axis. The raised root of the thumb needs more room than the
  // flat ulnar edge, even with the digit controls fully open.
  const cup=(normal:Vector3,fingers:Vector3,strength:number,roll:number)=>{
    const across = new Vector3().crossVectors(normal,fingers).normalize();
    frame(normal.addScaledVector(across,-sign*roll),fingers,strength);
  };
  let curl=.46;
  if(g.present) {
    // Present the heels of the hands to the rusher before pad contact.
    const ready = g.present*(1-g.strike)*(1-g.hike);
    frame(new Vector3(-sign*.51,0,-1),new Vector3(0,.72,-.68),ready*.82,true);
    curl-=.18*ready;
  }
  if(g.ground>0) {
    frame(new Vector3(-sign*.65,-.55,-.07),new Vector3(0,-1,-.39),g.ground);
    curl*=1-.68*g.ground;
  }
  if(g.strike>0) {
    // Heels of the hands present first. Fingers uncurl against the pads.
    frame(new Vector3(-sign*.23,.07,-1),new Vector3(-sign*.08,1,-.25),g.strike*.9,true);
    curl*=1-.82*g.strike;
  }
  if (ball && (qb || rb || g.hike>0)) {
    // Use the gradient of the tilted, prolate shell. A radial normal would
    // push the fingertips through the leather as the nose turns broadside.
    const toBall=qb && g.ballAxis ? snapGrip(sign,g.ballAxis).negate() : ball.clone().sub(center);
    const radial=toBall.clone().normalize();
    if (g.ballAxis) toBall.addScaledVector(g.ballAxis,toBall.dot(g.ballAxis)*((.099/.161)**2-1));
    toBall.normalize();
    if(g.hike>0 && sign===1) {
      frame(new Vector3(-.5,-1,.13),new Vector3(-.33,0,-1),g.hike);
      curl=.335;
    }
    if(qb && g.released!==1) {
      const capture=smooth(time,receive-.047,receive)*(g.drop ? 1 : 1-smooth(time,handoff,handoff+.12));
      const ready=g.drop ? 1-(g.released??0) : 1-smooth(time,handoff,handoff+.2);
      const target=new Vector3(-sign,.15,-.24).lerp(toBall.lerp(radial,.45),capture);
      const turn = smooth(time,receive+.065,mesh);
      // The trailing thumb rolls back as the nose passes across the palm.
      const trail = near ? 0 : smooth(time,receive,receive+.055)*(1-turn);
      cup(target,new Vector3(0,.22,-1),ready,.066+.024*turn+.084*trail);
      curl=.10+(.24+.095*turn)*capture-.08*g.opening*ready;
    }
    if(rb) {
      const open=smooth(time,receive,mesh+.095);
      const close=smooth(time,mesh+.035,mesh+.19);
      const free = near ? 0 : smooth(time,handoff+.15,handoff+.38);
      const pocket = new Vector3(-sign*.16,near ? -1 : 1,0).lerp(toBall,close);
      // Cup the nose as the runner rolls the ball into the forearm.
      const run = near ? smooth(time,handoff+.024,handoff+.31) : 0;
      const fingers = new Vector3(-sign*(near ? .65 : .8),-.6*run,-1+run*.94);
      // Let the thumb clear the widest part of the ball mid-transfer.
      cup(pocket,fingers,open*(1-free),near ? .1+.064*Math.sin(Math.PI*run) : .065);
      const squeeze = near ? .266+.115*run : .184;
      curl=.39-.24*open+squeeze*close+.06*free;
    }
  }
  if(g.palm?.weight) {
    // Cup the actual panel where the palm meets the shell. Keep the
    // fingers as close as possible to the elbow-to-wrist tangent.
    const {normal,weight,curl:target}=g.palm;
    // A receiving wrist can cross the same half-turn as a pad strike.
    frame(normal,new Vector3(0,-1,0).applyQuaternion(forearm),weight,g.palm.receiving);
    curl+=(target-curl)*weight;
  }
  if(g.wrap) {
    frame(new Vector3(-sign,0,0),new Vector3(-sign*.21,.04,-1),g.wrap);
    curl+=.12*g.wrap;
  }
  // Preserve forearm roll, but taper the wrist hinge near the end of its
  // travel. A glove aimed straight up can otherwise fold back into the cuff.
  const distal=new Vector3(0,-1,0).applyQuaternion(q);
  const proximal=new Vector3(0,-1,0).applyQuaternion(forearm);
  const bend=distal.angleTo(proximal);
  if (bend>1) {
    const limit=1+.24*Math.tanh((bend-1)/.24);
    const axis=distal.cross(proximal).normalize();
    if (axis.lengthSq()>.5) q.premultiply(new Quaternion().setFromAxisAngle(axis,bend-limit));
  }
  const wrist=center.clone().add(new Vector3(0,.070,0).applyQuaternion(q));
  const knuckles=center.clone().add(new Vector3(0,-.030,0).applyQuaternion(q));
  pose[`Wrist${side}`]={at:wrist,q};
  pose[`Fingers${side}`]={at:knuckles,
    q:q.clone().multiply(new Quaternion().setFromAxisAngle(zAxis,-sign*curl))};
}
