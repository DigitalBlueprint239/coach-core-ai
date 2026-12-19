import { Euler, Quaternion, Vector3 } from 'three';
import type { Yards } from '../../../../football-core';
import type { TeachingMotion } from '../../../../football-core/teachingMotion';
import type { FootPose } from './footwork';
import { clamp } from './space';
import { pairSignals } from './pairSignals';
import { gripPose } from './grip';
import { runningPose, receivingPose, resistancePose, transitionPose } from './capture';
import { blockLoad, fitHands } from './blockFit';
import { exchangeHands, exchangeElbow } from './exchangeHands';
import { armRoll, groundLeg, groundSpine, groundTrunk, slotShoulders, wrapOnGround } from './groundPose';
import { finishHands, type FinishCue } from './finishPose';

// An instantaneous pose in the player's local axes. +X right, +Y up, -Z forward.
// The animation uses no history. A paused frame and a reversed seek must agree.
export const JOINTS = ['Pelvis','Torso','Head','ArmL','ForearmL','WristL','FingersL','ArmR','ForearmR','WristR','FingersR','ThighL','ShinL','BootL','ThighR','ShinR','BootR'] as const;
export type Joint = typeof JOINTS[number];
export type Pose = Record<Joint, { at: Vector3; q: Quaternion }>;
export type BodyFrame = {
  at: Yards; facing: number; role: string; attack: boolean; feet: FootPose;
  time: number; ball?: TeachingMotion['football'];
  fit?: boolean;
  cue?: FinishCue;
  contacts: { at: Yards; weight: number; facing?: number; role?: string; chest?: Pose['Torso'] }[];
};

const down = new Vector3(0, -1, 0);
const xAxis = new Vector3(1, 0, 0);
const yAxis = new Vector3(0, 1, 0);
const V = (x: number, y: number, z: number) => new Vector3(x,y,z);
const rotation = (pitch: number, yaw = 0, roll = 0) => new Quaternion().setFromEuler(new Euler(pitch,yaw,roll,'YXZ'));
const smooth = (t: number, start: number, end: number) => {
  const a = clamp((t - start) / (end - start), 0, 1);
  return a * a * (3 - 2 * a);
};
const towards = (target: Vector3, from: Vector3) => new Quaternion().setFromUnitVectors(down, target.clone().sub(from).normalize());

/** Two-link inverse kinematics. A pole chooses the flexion plane. Clamp reach instead of stretching the rig. */
export function solveLimb(root: Vector3, aim: Vector3, pole: Vector3, upper: number, lower: number) {
  const axis = aim.clone().sub(root);
  const length = clamp(axis.length(), Math.abs(upper - lower) + 1e-5, upper + lower - 1e-6);
  if (axis.lengthSq() < 1e-12) axis.copy(down);
  axis.normalize();
  const bend = pole.clone().addScaledVector(axis, -pole.dot(axis));
  if (bend.lengthSq() < 1e-9) bend.crossVectors(axis, Math.abs(axis.x) < .9 ? xAxis : down);
  const along = (upper * upper + length * length - lower * lower) / (2 * length);
  const radius = Math.sqrt(Math.max(0, upper * upper - along * along));
  const mid = root.clone().addScaledVector(axis, along).addScaledVector(bend.normalize(), radius);
  const end = root.clone().addScaledVector(axis, length);
  return { mid, end, a: towards(mid, root), b: towards(end, mid) };
}

// The hips stay closer to square on a mesh. On a pass the right foot
// drops behind the lead foot and the hips open underneath the read.
// Use the same angle when planting and when solving the thigh sockets.
export const hipsFacing = (role: string, facing: number, exchange: boolean, dropTime?: number) =>
  role !== 'QB' ? facing : dropTime !== undefined ? .55*facing+.39*smooth(dropTime,.095,.46)
    : exchange ? .3*facing : facing;

function trunk(frame: BodyFrame) {
  const { at, facing, role, attack, feet, time, ball, contacts, fit, cue }=frame;
  const local = (p: Yards, h: number) => V(p.x - at.x,h,at.y - p.y).applyAxisAngle(yAxis, facing);
  const line = /^(LT|LG|C|RG|RT|DE-S|DE-W|DT-S|DT-W|NG-S|NG-W|NT)$/.test(role);
  const { swing, effort, bank, outside, moving } = feet;
  const drop = feet.pass === 'drop';
  const scan = feet.pass === 'scan';
  const set = feet.pass === 'set';
  const qb = !!ball && attack && role === 'QB';
  const rb = !!ball && attack && role === 'RB' && !feet.pass && !cue?.pass;
  const center = !!ball && attack && role === 'C';
  const backer = !attack && /^(MIKE|WILL|SAM|JACK)$/.test(role);
  const edge = /^(LT|RT|DE-S|DE-W)$/.test(role);
  const hike = center ? 1 - smooth(time, .015, .15) : 0;
  const catchBall = qb ? smooth(time, .025, .21) * (drop ? 1 : 1 - smooth(time, .80, .995)) : 0;
  const tuck = rb ? smooth(time, .34, .715) : 0;
  const close = contacts.reduce((weight, c) => Math.max(weight,c.weight), 0);
  // Only assigned, moving linemen fire from a three-point stance. Held
  // defenders keep a braced two-point base and won't guess at a reaction.
  const loaded = line && moving && (!set || center) ? 1 - smooth(time, attack ? 0 : .031, edge ? .158 : .19) : 0;
  const downHand = role === 'C' ? 1 : edge ? -outside : outside;
  const ready = qb ? drop ? 1 : 1 - smooth(time, .775, 1.03) : 0;
  // A receiver already in stride needs free arms, not a frozen split stance.
  const stanceWeight = feet.approach ? 1 - effort : 1;
  const launch = !line && role !== 'QB' && attack && !scan ? moving ? stanceWeight * (1 - smooth(time, 0, .32)) : 1 : 0;
  // Absorb pressure at first contact, then extend through the hips. A
  // small counter-rotation keeps both shoulders engaged over a fixed base.
  const brace = close * (1 - smooth(time, .55, .835));
  const push = close * smooth(time, .51, .825) * (1 - smooth(time, .89, 1.38));
  const load = blockLoad({at, facing, role, attack, feet, time, contacts, fit});
  // Phase-lock recorded upper-body and arm motion to actual ground contacts.
  // The shared pocket and loaded turns take priority over a generic stride.
  const weight = attack && !line && !qb && feet.runWeight > 0
    ? feet.runWeight * (rb ? 1 - smooth(time,.17,.34) + smooth(time,1.06,1.3) : 1) : 0;
  const run = weight ? runningPose(feet.cycle) : undefined;
  // Use the recorded acceleration, braking and banking response on a route.
  // The short zone approach retains the separate, ball-relative pocket pose.
  const transition = attack && !line && role !== 'QB' && !rb && !scan && feet.travel
    ? transitionPose(feet.travel.into,feet.travel.remaining,bank) : undefined;
  const support = feet.transfer ?? 0;
  const pressureShift = support*(1-close);
  const catchPose = qb ? receivingPose((time+.22)/.57) : undefined;
  const receiving = qb ? smooth(time,-.35,-.12)*(1-smooth(time,.25,.45)) : 0;
  const bracing = close * smooth(time,.28,.48)*(1-smooth(time,1.22,1.6));
  const pressure = bracing ? resistancePose((time-.28)/1.28) : undefined;
  // Keep the two traces on one play clock. A held defense, an empty
  // assignment or an out-of-reach blocker must not trigger paired motion.
  const trace = (qb && !drop) || rb ? pairSignals('handoff',time)[qb ? 0 : 1]
    : line && fit && close ? pairSignals('block',time)[attack ? 0 : 1] : undefined;
  // On a shared interior block leave space for the other guard and the
  // crossing forearm during release. The edge pair has a full strike lane.
  const gain = line ? close * (edge ? 1 : .32) : 1;
  const rise = trace ? gain*(line ? .042 : .026)*Math.tanh(8*trace.lift) : 0;
  const hinge = trace ? gain*(line ? .099 : .077)*Math.tanh(7*trace.lean) : 0;
  const separation = trace ? gain*.14*Math.tanh(5*trace.stride) : 0;
  const armLift = trace ? gain*.19*Math.tanh(6*trace.reach) : 0;
  const heave = rise + (run?.heave ?? 0)*weight*.3 + ((pressure?.height ?? .5)-.5)*bracing*.042 + (transition?.hip ?? 0)*.53;
  let hip = heave + load.hip + feet.hip - loaded * (center ? .023 : .072) - close * .039 - brace * .028 + push * .033 -
    Math.abs(bank) * .052 - launch * .042;
  if (cue) hip -= cue.compress + .036*cue.cock + .018*cue.follow;
  const posture = (run?.lean ?? 0)*weight*.8 + ((pressure?.lean ?? .5)-.5)*bracing*.054
    + ((catchPose?.lean ?? .5)-.5)*receiving*.112;
  // Pass protectors sink behind the line and sit over a wide base. Only
  // the center starts with a hand down. The back checks the rush from
  // a balanced stance, with no carry or arm-pump clip on a scan.
  const protect = set || scan;
  const sit = smooth(time,.015,.265);
  const lean = (cue ? -.084*cue.cock + .183*cue.follow - .13*cue.reach + cue.brace*(cue.tackler?1.07:.48) : 0)
    + hinge + posture + (transition?.lean ?? 0)*.76 +
    (drop ? .218 - .12*smooth(time,.13,.43) - .034*effort :
      protect ? load.lean + (center ? .26 + .875*loaded : .41-.169*sit) + .048*close :
      line ? load.lean + (moving ? .585 - close * .343 + push * .016 + loaded * (center ? .55 : .698) : attack ? .68 : .31) :
    (role === 'QB' ? .116 + .104 * ready : backer ? .427 + load.lean : !attack ? .295 : .24 + .14 * effort - .022 * tuck + .254 * launch));
  const football = ball && local(ball, ball.height);
  const receive = rb ? smooth(time, .34, .63) * (1 - smooth(time, .88, 1.08)) : 0;
  const reachAcross = football ? clamp(Math.atan2(football.x, -football.z) * .58, -.88, .88) : 0;
  // Keep the ball pocket and shoulder contact independent of receiver cuts.
  const counter = transition ? feet.counter ?? 0 : 0;
  const turn = (cue ? -.41*cue.cock + .54*cue.follow + (cue.receiver ? .31*cue.eyes*cue.watch-.064*cue.side*cue.secure : 0) : 0)
    + load.twist + (run?.yaw ?? 0)*weight + ((pressure?.yaw ?? .5)-.5)*bracing*.062
    + (drop ? -.125*sit + .04*support : protect ? .054*support : 0)
    + swing * .137 * (1-weight) * (1 - close) * (1 - catchBall) * (1 - .76 * tuck)
    - receive * reachAcross + loaded * downHand * .057 + outside * (brace * .051 - push * .079) - counter*.114;
  const roll = (cue ? .068*cue.cock + .119*cue.follow - .086*cue.side*cue.hit : 0)
    + load.roll + (run?.roll ?? 0)*weight + ((pressure?.roll ?? .5)-.5)*bracing*.047
    + (transition?.roll ?? -bank*.203) - loaded * downHand * .075 - swing * .036 * (1-weight) * (1 - close) + outside * .045 * push
    - pressureShift*(line || qb || rb ? .009 : .023) - counter*.132;
  const chest = rotation(-lean + receive * .207, turn, roll);
  const stance = facing - hipsFacing(role, facing, !!ball && attack, drop ? time : undefined);
  // Transfer mass toward the load-bearing leg in pelvis space, including
  // when the QB has turned his shoulders further than his base.
  const shift = pressureShift*(line || qb ? .012 : rb ? .018 : .032);
  const origin = V(shift,0,0).applyAxisAngle(yAxis,stance).add(V(load.shiftX,hip,load.shiftZ));
  if (cue?.qb) {
    // Load the rear leg, then transfer forward over the planted left foot.
    origin.x+=.069*cue.cock-.062*cue.follow;
    origin.z+=.052*cue.cock-.076*cue.follow;
  }
  // A small loaded shoulder shift must never pull a planted cleat off the turf.
  if (rise > 0 || heave > 0 || shift || load.shiftX || load.shiftZ || load.hip > 0 || cue?.qb) {
    for (const side of [-1,1]) {
      const foot = side===-1 ? feet.left : feet.right;
      const socket = V(.145 * side,0,0).applyAxisAngle(yAxis,stance).add(origin);
      const aim = local(foot.at,foot.height);
      const horizontal = Math.hypot(aim.x-socket.x,aim.z-socket.z);
      hip = Math.min(hip,.005 + aim.y + Math.sqrt(Math.max(0,.839**2 - horizontal**2)));
    }
    origin.y=hip;
  }
  if(cue?.landing)groundTrunk(frame,cue.landing,origin,chest);
  if(cue?.entry)slotShoulders(frame,chest);
  return {origin, chest, local, line, qb, rb, backer, edge, hike, catchBall, tuck, close, loaded,
    downHand, ready, launch, brace, push, weight, run, catchPose, receiving, lean, football,
    receive, turn, roll, stance, support, transition, separation, armLift};
}

// The other player's chest does not depend on either player's arm targets.
// Sample it once per pair without solving an extra set of limbs and grips.
export function solveChest(frame: BodyFrame) {
  const {origin,chest} = trunk(frame);
  return {at:origin,q:chest};
}

export function solveBody(frame: BodyFrame): Pose {
  const { at, facing, role, attack, feet, time, ball, contacts, fit, cue } = frame;
  const { swing, bank, outside, moving } = feet;
  const protect = feet.pass === 'set' || feet.pass === 'scan';
  const present = protect ? smooth(time,.025,.245) : 0;
  const drop = feet.pass === 'drop';
  const { origin, chest, local, line, qb, rb, backer, edge, hike, catchBall, tuck, close, loaded,
    downHand, ready, launch, brace, push, weight, run, catchPose, receiving, lean, football,
    receive, turn, roll, stance, support, transition, separation, armLift } = trunk(frame);
  const pose = {} as Pose;
  pose.Pelvis = { at: origin, q: rotation(-.058 - loaded * .214, stance + (run?.hips ?? 0)*weight - swing * .084 * (1 - close)*(1-weight), bank * .052 + support*.032) };
  pose.Torso = { at: origin, q: chest };
  pose.Head = { at: V(0,.66,0).applyQuaternion(chest).add(origin).add(V(0,.149,-.022)),
    q: rotation(-lean * .19 - catchBall * .14 - receive * .089 - (transition?.head ?? 0)*.45,turn * .21 - bank * .24,roll * .36) };
  if (cue?.watch) pose.Head.q.slerp(rotation(cue.pitch,cue.eyes,roll*.25),cue.watch);
  if(cue?.landing)groundSpine(pose,cue.landing,!attack);
  const axis = ball && V(Math.sin(ball.yaw-facing)*Math.cos(ball.pitch),Math.sin(ball.pitch),-Math.cos(ball.yaw-facing)*Math.cos(ball.pitch));
  const partner = contacts.map(c => ({
    aim:local(c.at,1.19), weight:c.weight, role:c.role, chest:c.chest,
    relativeFacing:c.facing === undefined ? undefined : c.facing-facing,
  })).sort((a,b) => a.aim.x - b.aim.x);
  for (const side of ['L','R'] as const) {
    const sign = side === 'L' ? -1 : 1;
    const foot = side === 'L' ? feet.left : feet.right;
    const hipJoint = V(.145 * sign, -.005, 0).applyAxisAngle(yAxis, stance).add(origin);
    const ankle = local(foot.at, foot.height);
    const knee = V((.13 + separation) * sign,0,-1).applyAxisAngle(yAxis, stance);
    const leg = solveLimb(hipJoint, ankle, knee, .42,.421);
    pose[`Thigh${side}`] = { at: hipJoint, q: leg.a };
    pose[`Shin${side}`] = { at: leg.mid, q: leg.b };
    pose[`Boot${side}`] = { at: leg.end, q: rotation(foot.pitch, facing - foot.heading) };

    if(cue?.landing)groundLeg(pose,side,cue.landing,!attack);
    const shoulder = V(.305 * sign,.488,0).applyQuaternion(chest).add(origin);
    const drive = sign * swing;
    // Opposite arm and knee drive together. Bring the forward glove close
    // to the chest while the trailing elbow opens naturally behind the hip.
    const pump = line ? .24 : 1;
    const aim = shoulder.clone().add(V(
      sign * (-.048 + drive * .077 * pump), -.31 - drive * (drive < 0 ? .343 : .205) * pump,
      -.171 + drive * .327 * pump,
    ));
    const captured = side==='L' ? run?.left : run?.right;
    if (captured) aim.lerp(captured.palm.clone().add(shoulder),weight);
    if (captured && transition) {
      // Opposite hand drives forward as the knee comes high. Preserve the
      // captured elbow arc, with more front-to-back reach on an open stem.
      const pumpPhase = -sign * Math.cos((feet.cycle+.045)*Math.PI*2);
      const target = V(-sign*.045,-.286-.195*pumpPhase,-.131+.345*pumpPhase);
      aim.lerp(target.add(shoulder),weight*.76);
    }
    if (line || feet.pass === 'scan') {
      aim.lerp(shoulder.clone().add(V(-sign * .069, -.215 - drive * .076 - (!attack && !moving ? .085 : 0), -.29 + drive * .091)), .86);
      if (protect) {
        // Elbows in and thumbs up. Keep the free hand inside during the
        // set and let a real near-pad contact drive the separate strike.
        aim.copy(shoulder).add(V(-sign*(.063+.077*present),-.293+.217*present,
          -.146-.166*present-.036*sign*support));
      }
      if (loaded) {
        const ground = V(sign * (edge ? .343 : .306), .112, -.57);
        const flex = shoulder.clone().add(V(-sign * .075, -.326, -.065));
        aim.lerp(sign === downHand ? ground : flex, loaded);
      }
      fitHands({aim,shoulder,sign,partner,attack,role,time,fit,close,brace,push,moving:moving && !feet.pass});
      if(cue?.pursuit){
        const swing=shoulder.clone().add(V(-.04*sign,-.32-.22*drive,-.17+.31*drive));
        aim.lerp(swing,cue.pursuit*(1-close)*(1-cue.finalStep));
      }
    } else if (qb) {
      const receiveAim = V(sign * .157,1.18,-.377);
      if (catchPose) {
        receiveAim.x += sign * .078*catchPose.opening*receiving;
        receiveAim.y += (catchPose.lift - .77)*.28*receiving;
        receiveAim.z -= (catchPose.extension-.48)*.133*receiving;
      }
      aim.lerp(receiveAim,ready);
    } else if (role === 'QB') {
      aim.lerp(V(sign * .157,1.18,-.377),.8);
    } else if (attack) {
      const leading = sign === outside ? 1 : -1;
      aim.lerp(shoulder.clone().add(V(sign * .01,-.46 + leading * .106,-.1 - leading * .265)),launch);
      if (transition) {
        // Open the outside elbow to balance the loaded plant, then recover.
        const counter = feet.counter ?? 0;
        aim.x += sign * .156 * Math.abs(counter);
        aim.y += .087 * Math.abs(counter);
        aim.z += sign * .125 * counter;
      }
      if (partner.length && cue?.pursuit && !cue.receiver) fitHands({aim,shoulder,sign,partner,attack,role,time,fit,close,brace,push,moving});
    } else {
      const pursuit=cue ? cue.pursuit*(1-close)*(1-cue.finalStep) : 0;
      aim.lerp(shoulder.clone().add(V(.008 * sign,-.482,-.143 - sign * outside * .091)),(backer ? .91 : .74)*(1-.91*pursuit));
      if ((backer || cue?.pursuit) && partner.length) fitHands({aim,shoulder,sign,partner,attack,role,time,fit,close,brace,push,moving});
    }
    const wrap = cue?.draw===1 ? 0 : exchangeHands({aim, shoulder, football, qb, rb, hike, ball, side, sign, time, turn, at, tuck, catchBall, facing, role, drop});
    // When reaching across the body, guide the elbow outside and in front
    // of the chest so the far forearm wraps around, not through, the pads.
    const elbow = V(sign * (line ? .583 : .267 + wrap * .88),-.86 + armLift - receive * .75,.928 - wrap * 2.62)
      .applyAxisAngle(yAxis,turn);
    if(captured) elbow.lerp(captured.upper.clone().normalize(),weight);
    exchangeElbow(elbow, shoulder, aim, football, rb, sign, ball?.exchangeSide, time);
    const palm=cue && football && axis ? finishHands({chest,cue,aim,elbow,sign,shoulder,football,axis,toLocal:local}) : undefined;
    if(cue?.landing && cue.tackler)wrapOnGround(cue.landing,local(cue.target,cue.landing.hip),sign,aim,elbow);
    const hand = solveLimb(shoulder, aim, elbow, .342, .36);
    if(cue?.landing && cue.receiver){
      armRoll(chest,hand.mid.clone().sub(shoulder),hand.a,cue.landing);
      armRoll(chest,hand.end.clone().sub(hand.mid),hand.b,cue.landing);
    }
    pose[`Arm${side}`] = { at: shoulder, q: hand.a };
    pose[`Forearm${side}`] = { at: hand.mid, q: hand.b };
    gripPose(pose,{ side, center:hand.end,forearm:hand.b,time,qb,rb,drop,present,
      ballAxis:axis, palm, released:cue?.draw, wrap:cue?.help||cue?.wrap,
      ball:football, near:ball?.exchangeSide===sign, opening:catchPose?.opening ?? 0,
      strike:close, ground:sign===downHand ? loaded : 0, hike });
  }
  return pose;
}
