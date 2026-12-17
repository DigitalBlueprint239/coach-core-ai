import { Vector3 } from 'three';
import type { BodyFrame } from './body';
import { ZONE_CLOCK } from '../../../../football-core/runGame';

type Reach = Pick<BodyFrame,'ball' | 'at' | 'time' | 'facing' | 'role'> & {
  aim: Vector3; shoulder: Vector3; football?: Vector3;
  side: 'L' | 'R'; sign: number; qb: boolean; rb: boolean;
  hike: number; turn: number; tuck: number; catchBall: number; drop?: boolean;
};

const { handoff, mesh, receive } = ZONE_CLOCK;
const up = new Vector3(0,1,0);
const right = new Vector3(1,0,0);
// From either side of the snap gradually roll to the rear quarters. Use
// this same offset for aim and palm orientation to anticipate the catch
// and let the QB release without tracking a departing ball.
export function snapGrip(sign:number, axis:Vector3) {
  const across = Math.abs(axis.x);
  return new Vector3(sign*(.137+.007*across),-.032,.017+.064*across);
}
const ease = (t:number, a:number, b:number) => {
  const f = Math.max(0,Math.min(1,(t-a)/(b-a)));
  return f*f*(3-2*f);
};

// The inverse kinematics target is the center of the glove, not its fingertips.
// Transfer the grip on the surface of the ball. All points are in the player's
// local frame (+X to the right, -Z forward). No previous pose is retained.
export function exchangeHands({
  aim, shoulder, football, qb, rb, hike, ball, side, sign, time, turn, facing, catchBall, at, drop,
}: Reach): number {
  if (!football || !ball) return 0;
  if (hike && side === 'R') {
    // The center follows the laces until release and then completes the
    // downswing between the legs without following the ball downfield.
    const release = ease(time,.013,.028);
    const grip = football.clone().add(new Vector3(.06,.125,-.014));
    const reach = ease(time,0,.07);
    const drift = football.x*.72*(1-ease(time,.042,.08));
    const through = new Vector3(.06+drift+.104*reach,.285+.316*reach,at.y-.014+.537*reach);
    aim.lerp(grip.lerp(through,release),hike);
    return 0;
  }
  if (qb ? !catchBall : !rb || time <= receive) return 0;
  const angle = ball.yaw-facing;
  const axis = new Vector3(Math.sin(angle)*Math.cos(ball.pitch),Math.sin(ball.pitch),-Math.cos(angle)*Math.cos(ball.pitch));
  // Inset the skinning target just behind the palm. Account for both
  // the glove thickness and the tilted long axis of the ball.
  const shell = (d:Vector3) => {
    const along = d.dot(axis);
    const radius = Math.sqrt(Math.max(0,d.lengthSq()-along*along));
    return d.multiplyScalar(1 / Math.hypot(along/.194,radius/.143));
  };
  if (qb) {
    // Receive the snap along its long axis with the hands cupping either
    // side. Roll to the rear quarters as it turns across the pocket.
    const target = time < receive ? drop ? new Vector3(.07,1.25,-.40) : new Vector3(0,1.17,-.46) : football.clone();
    const clear = drop ? 0 : ease(time,handoff,handoff+.079);
    target.x = Math.max(-.172,Math.min(.172,target.x));
    target.z = Math.max(-.616,target.z);
    const grip = shell(snapGrip(sign,axis));
    // Part the hands around the leather before drawing them back. A
    // straight withdrawal drags the near ring finger through the nose.
    const part = sign === ball.exchangeSide ? .30*Math.sin(Math.PI*clear) : 0;
    target.addScaledVector(grip,1+part);
    target.lerp(new Vector3(sign*.246,1.126,-.426),clear);
    aim.lerp(target,catchBall);
    return 0;
  }

  // Open a slot above and below the ball before converging on it. Use the
  // outside arm underneath, keeping that elbow in front of the pads.
  const giveSide = ball.exchangeSide;
  const near = giveSide === sign;
  const open = ease(time,receive,mesh+.055);
  const meet = ease(time,mesh-.028,mesh+.19);
  const secure = ease(time,handoff+.024,handoff+.31);
  const free = near ? 0 : ease(time,handoff+.15,handoff+.42);
  const pocket = new Vector3(giveSide*(near ? .238 : .072),near ? 1.257 : .882,-.397)
    .applyAxisAngle(up,turn);
  const hold = new Vector3(-giveSide*.026,-.135,-.033);
  if (near) {
    // The top glove slides toward the forward point. Stay on the shell
    // during the transition so the palm never passes through the leather.
    const tilt = ball.pitch;
    const arc = secure * 1.48;
    hold.set(sign*.089*secure, .14*Math.cos(arc), -.15*Math.sin(arc)-.026*(1-secure))
      .applyAxisAngle(right,tilt*secure)
      .applyAxisAngle(up,-angle);
  } else {
    const scoop = new Vector3(-giveSide*.106,-.094,-.023).applyAxisAngle(up,turn);
    hold.lerp(scoop,ease(time,mesh+.225,handoff));
  }
  const fit = pocket.lerp(football.clone().add(shell(hold)),meet);
  const wrap = near ? 0 : open*(1-free);
  // Bring the free hand out past the pads before it rejoins the arm pump.
  if (free) {
    fit.lerp(shoulder.clone().add(new Vector3(-sign*.095,-.32,-.39)),free);
    // Clear the bottom point and release along a low arc, allowing
    // the back's normal arm swing to take over past the sternum.
    const arc = Math.sin(Math.PI*free);
    fit.z -= .064*arc;
    fit.y -= .054*arc;
  }
  aim.lerp(fit,open*(1-free));
  return wrap;
}

// Roll the runner's top elbow around the pocket before the mesh.
export function exchangeElbow(
  pole:Vector3, shoulder:Vector3, aim:Vector3, ball:Vector3|undefined,
  runner:boolean, sign:number, giveSide:number|undefined, time:number,
) {
  if (!runner || !ball || sign !== giveSide || time <= receive) return;
  const spread = ease(time, receive, mesh+.06);
  const turn = ease(time,handoff+.075,handoff+.32);
  const axis = aim.clone().sub(shoulder).normalize();
  // Build the elbow arc around the shoulder-hand line, traveling out
  // first. A direct blend between down and up risks flipping at mid-lift.
  const lateral = new Vector3(sign,0,0).addScaledVector(axis,-sign*axis.x);
  if (lateral.lengthSq()<1e-6) return;
  lateral.normalize();
  const lift = new Vector3().crossVectors(lateral,axis).multiplyScalar(sign);
  // Keep the elbow just outside the ball as the shoulder sinks on a cut.
  const arc = -.94 + 1.35*spread - .45*turn;
  const upper = lateral.multiplyScalar(Math.cos(arc)).addScaledVector(lift,Math.sin(arc));
  pole.lerp(upper,ease(time,receive,mesh-.058));
}
