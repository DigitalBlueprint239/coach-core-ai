import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { Yards } from '../../../../football-core';
import { JOINTS, solveLimb, type Joint, type Pose } from './body';
import { gripPose } from './grip';
import { pairSignals } from './pairSignals';

// Two short contact studies. The measured displacement curves drive the hips,
// chest, recovery and reach. Depth, foot anchors, joint limits and the outcome
// are authored for the Blender bodies. There is no hidden playback state.
type Study = 'catch'|'tackle';
type Side = 'L'|'R';
type Player = { at:Yards; facing:number; pose:Pose };
type Ball = Yards & { height:number; pitch:number; yaw:number };
type Signal = ReturnType<typeof pairSignals>[number];
const up = new Vector3(0,1,0);
const V = (x:number,y:number,z:number) => new Vector3(x,y,z);
const rot = (pitch:number,yaw=0,roll=0) =>
  new Quaternion().setFromEuler(new Euler(pitch,yaw,roll,'YXZ'));
const sat = (x:number) => Math.max(0,Math.min(1,x));
const ease = (x:number) => { const p=sat(x); return p*p*(3-2*p); };
const mix = (a:number,b:number,w:number) => a+(b-a)*w;
const sweep = (t:number,a:number,b:number) => ease((t-a)/(b-a));
const wave = (t:number,a:number,b:number,c:number,d:number) => sweep(t,a,b)*(1-sweep(t,c,d));
const pulse = (t:number,center:number,width:number) => Math.exp(-(((t-center)/width)**2));
// Integral of a smooth speed change with exact speed on either side.
function ramp(t:number,a:number,b:number) {
  const k=sat((t-a)/(b-a));
  return (b-a)*k**3*(1-.5*k)+Math.max(t-b,0);
}

function path(catchRep:boolean, defense:boolean, t:number) {
  if (catchRep) {
    const pivot=wave(t,.31,1.02,1.06,1.68);
    const y=1.12*(t-1) - 2.6*ramp(.74-t,0,.36) + 2.36*ramp(t,1.3,1.73);
    const drift=.29*ramp(t,.33,.71) - .14 + .38*ramp(t,1.34,1.78);
    const gap=.92 + .89*ramp(1.04-t,0,.57) + .47*ramp(t,1.27,1.57);
    return defense
      ? {x:drift-.18-.19*sweep(t,1.19,1.62),y:y-gap,dir:.13+.18*pivot}
      : {x:drift,y,dir:.08+1.49*pivot};
  }
  const y=1.61*(t-1)-1.79*ramp(1.14-t,0,.28)-1.61*ramp(t,1.23,1.89)+.047;
  const x=.31*sweep(t,.94,1.82);
  return defense
    ? {x:x-.75-2.32*ramp(1.10-t,0,.29),y:y+.24+3.58*ramp(1.10-t,0,.29),
      dir:2.01-.44*sweep(t,.99,1.59)}
    : {x,y,dir:.19*sweep(t,.71,1.26)};
}

// Time of touchdown / lift, half-width, fore-aft offset, toe-down finish.
// The same field-space anchor is held until the next swing. A tucked toe
// rolls about the studs while the trailing knee folds under the body.
type Plant = [number,number,number?,number?,number?];
const route:Record<Side,Plant[]> = {
  L:[[-.36,-.22],[.12,.27],[.59,.79,.19,.03],[1.19,1.39,.22,.04],[1.65,1.8],[2.14,2.3]],
  R:[[-.12,.03],[.36,.52],[1.42,1.59,.22],[1.89,2.04],[2.36,2.5]],
};
const coverage:Record<Side,Plant[]> = {
  L:[[-.22,-.1],[.23,.36],[.65,.805,.20],[1.33,1.51,.205],[1.77,1.94],[2.25,2.41]],
  R:[[-.01,.11],[.44,.56],[1.15,1.37,.18,.04],[1.56,1.73],[2.01,2.18],[2.47,2.63]],
};
const carrier:Record<Side,Plant[]> = {
  L:[[-.27,-.12],[.19,.35],[.66,.82],[1.09,1.41,.17],[1.57,2,.18,-.487,1.14]],
  R:[[-.04,.11],[.43,.58],[.89,1.14,.16],[1.31,1.55,.19,.10],[1.73,2,.21,.42]],
};
const pursuit:Record<Side,Plant[]> = {
  L:[[-.13,.04],[.32,.5],[.78,1.08,.27,.03],[1.24,1.49,.28,.07],[1.66,2,.32,.18]],
  R:[[-.36,-.19],[.085,.26],[.56,.73],[.96,1.29,.22,-.08],[1.43,1.66,.20],[1.825,2,.17,-.465,1.01]],
};

function boot(catchRep:boolean, defense:boolean, side:Side, t:number, stride:number) {
  const s=side==='L'?-1:1;
  const list=(catchRep ? defense ? coverage : route : defense ? pursuit : carrier)[side];
  function anchor([enter,leave,width=.143,ahead=0,toe=0]:Plant) {
    const {x,y,dir}=path(catchRep,defense,(enter+leave)/2);
    const at=V(s*width,.094,-ahead).applyAxisAngle(up,-dir).add(V(x,0,-y));
    const angle=dir+s*.10;
    const roll=toe*sweep(t,enter-.065,enter+.16);
    // Keep the final stud at the same horizontal position.
    at.add(V(0,.094*(Math.cos(roll)-1)+.194*Math.sin(roll),
      -.094*Math.sin(roll)+.194*(Math.cos(roll)-1)).applyAxisAngle(up,-angle));
    return {at,angle,pitch:-roll};
  }
  const i=list.findIndex(step=>step[1]>=t);
  const next=list[i], right=anchor(next);
  if (i===0 || t>=next[0]) return right;
  const last=list[i-1], left=anchor(last);
  const k=(t-last[1])/(next[0]-last[1]), u=ease(k);
  const at=left.at.lerp(right.at,u);
  const span=Math.sin(Math.PI*k)**2;
  const flight=catchRep && last[1]<.9 && next[0]>1;
  const h=flight ? .44 : !catchRep && last[1]>1.08 ? .12 : .267;
  at.y+=span*(h*(1+.38*Math.cos(Math.PI*k))+.08*Math.tanh(6*stride));
  const angle=mix(left.angle,right.angle,u);
  const pitch=mix(left.pitch,right.pitch,u)-span*(.48+.66*Math.cos(Math.PI*k));
  at.y=Math.max(at.y,.094*Math.cos(pitch)+(pitch<0 ? -.194 : .088)*Math.sin(pitch));
  return {at,angle,pitch};
}

type Body = Player & { sideToSide:number; toLocal:(p:Vector3)=>Vector3; toWorld:(p:Vector3)=>Vector3 };
function body(catchRep:boolean, defense:boolean, t:number, cue:Signal):Body {
  const {x,y,dir:facing}=path(catchRep,defense,t);
  const origin=V(x,0,-y);
  const toLocal=(p:Vector3)=>p.clone().sub(origin).applyAxisAngle(up,facing);
  const toWorld=(p:Vector3)=>p.clone().applyAxisAngle(up,-facing).add(origin);
  const left=boot(catchRep,defense,'L',t,cue.stride);
  const right=boot(catchRep,defense,'R',t,cue.stride);
  const l=toLocal(left.at), r=toLocal(right.at);
  const sideToSide=Math.tanh((l.z-r.z)*1.5);
  const rise=wave(t,.48,.87,1.11,1.57);
  const brace=sweep(t,.57,.99);
  const knee=sweep(t,1.36,1.91);
  const load=defense?.687:.673, land=defense?1.21:1.27;
  const hang=defense?.986:1.006;
  const lift=catchRep
    ? .31*pulse(t,hang,.171)-.131*pulse(t,load,.079)-.141*pulse(t,land,.083)
    : -(defense?.149:.093)*brace-(defense?.16:.286)*knee-.043*pulse(t,1.12,.082);
  const motion=.105*Math.tanh(6*cue.lift);
  const base=.81+.026*Math.tanh((l.y+r.y-.31)*10);
  // Both legs constrain the pelvis. Hold the shorter reach, even when
  // the projected hip displacement would pull one boot off the turf.
  const limit=(p:Vector3,s:number)=>p.y+.005+Math.sqrt(Math.max(0,.838**2-(p.x-.145*s)**2-p.z**2));
  const hip=Math.min(base+lift+motion,limit(l,-1),limit(r,1));
  const lean=.262+.131*Math.tanh(7*cue.lean)
    + (catchRep ? -.31*rise+.201*pulse(t,land,.135)
      : defense ? .558*brace+.14*knee : .164*brace+.277*knee);
  const turn=catchRep ? defense ? .024*rise : -1.09*wave(t,.08,.72,1.17,1.62)
    : defense ? -.246*brace-.19*knee : -.082*brace;
  const roll=catchRep ? .063*rise : (defense?-.155:-.18)*brace;
  const gaze=catchRep ? wave(t,.04,.56,1.0,1.38) : 0;
  const torso=rot(-lean,turn+.078*sideToSide*(1-brace),roll);
  const pelvis=V(0,hip,0);
  const pose={} as Pose;
  pose.Pelvis={at:pelvis,q:rot(-.12*lean,-sideToSide*.085)};
  pose.Torso={at:pelvis,q:torso};
  pose.Head={
    at:V(0,.66,0).applyQuaternion(torso).add(pelvis).add(V(0,.149,-.02)),
    q:rot(-.34*lean+(defense?.54:.61)*gaze,turn-(defense?-.12:.36)*gaze,roll*.39),
  };
  for (const side of ['L','R'] as const) {
    const s=side==='L'?-1:1;
    const foot=side==='L'?left:right;
    const socket=V(.145*s,hip-.005,0);
    // Keep the stepping knee inside the defender’s pursuit lane.
    const lane=!catchRep && !defense && s<0 ? .28*wave(t,.8,1.06,1.17,1.38) : 0;
    const pole=V(.21*s+lane,0,-1).applyAxisAngle(up,.52*(facing-foot.angle));
    const leg=solveLimb(socket,side==='L'?l:r,pole,.42,.421);
    pose[`Thigh${side}`]={at:socket,q:leg.a};
    pose[`Shin${side}`]={at:leg.mid,q:leg.b};
    pose[`Boot${side}`]={at:leg.end,q:rot(foot.pitch,facing-foot.angle)};
  }
  return {pose,at:{x,y},facing,toWorld,toLocal,sideToSide};
}

// The receiver brings the catch down the sternum, then shields it toward
// the outside shoulder. The carrier enters the rep already secured.
function pocket(a:Body,catchRep:boolean,t:number) {
  const high=catchRep ? 1-sweep(t,1.01,1.235) : 0;
  const protect=catchRep ? sweep(t,1.08,1.43) : 1;
  const {at,q}=a.pose.Torso;
  const p=V(.136*protect,.441+.493*high,-.312-.163*high-.105*pulse(t,1.137,.085)*(catchRep?1:0))
    .applyQuaternion(q).add(at);
  const orientation=q.clone().multiply(rot(.32+.17*high,.066*protect));
  return {p,orientation};
}

function ballAt(a:Body,catchRep:boolean,t:number,cue:Signal):Ball {
  // Compute the endpoint on the actual rig at the same instant as both
  // hands close. During flight the receiver cannot drag the ball with him.
  const player=catchRep && t<1 ? body(true,false,1,cue) : a;
  const pocketAt=pocket(player,catchRep,Math.max(1,t));
  const p=player.toWorld(pocketAt.p);
  const axis=V(0,0,-1).applyQuaternion(pocketAt.orientation).applyAxisAngle(up,-player.facing);
  const before=catchRep?Math.max(1-t,0):0;
  // Incoming spiral points back toward the passer. The arrival tangent
  // is matched to the long axis through the palms.
  p.addScaledVector(axis,before*14.6);
  p.y-=5.36*before**2;
  return {x:p.x,y:-p.z,height:p.y,pitch:Math.asin(axis.y)-before*.73,yaw:Math.atan2(axis.x,-axis.z)};
}

function catchGrip(pose:Pose,side:Side,center:Vector3,forearm:Quaternion,
  sign:number,normal:Vector3,amount:number,closed:number) {
  // A changing grip is derived from the local gradient of a prolate shell.
  // Project the fingers along the forearm tangent, then curl the knuckles.
  const x=normal.multiplyScalar(sign).normalize();
  const tangent=V(0,-1,0).applyQuaternion(forearm);
  const z=tangent.clone().cross(x).normalize();
  const y=new Vector3().crossVectors(z,x);
  const q=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,y,z));
  q.slerp(forearm,1-amount);
  pose[`Wrist${side}`]={at:V(0,.070,0).applyQuaternion(q).add(center),q};
  pose[`Fingers${side}`]={at:V(0,-.030,0).applyQuaternion(q).add(center),
    q:q.clone().multiply(rot(0,0,-sign*mix(.42,.095+.265*closed,amount)))};
}

function hands(a:Body,b:Body,catchRep:boolean,t:number,lead:Signal,partner:Signal) {
  const receiver=pocket(a,catchRep,t);
  const reach=catchRep?sweep(t,.57,.951):1;
  const protect=catchRep?sweep(t,1.08,1.39):1;
  const wrap=sweep(t,.785,1.165);
  const extend=wave(t,.64,.97,1.012,1.307);
  for (const side of ['L','R'] as const) {
    const s=side==='L'?-1:1;
    for (const player of [a,b]) {
      const defending=player===b;
      const {pose,sideToSide}=player;
      const {q,at}=pose.Torso;
      const shoulder=V(s*.305,.488,0).applyQuaternion(q).add(at);
      const drive=s*sideToSide;
      const aim=V(s*-.051,-.27-.193*drive,-.17+.335*drive).applyQuaternion(q).add(shoulder);
      const pole=V(.44*s,-.79,.81).applyQuaternion(q);
      const motion=.126*Math.tanh(6*(defending?partner:lead).reach);
      let open=0, cup=0;
      const normal=V(s,0,0);
      if (!defending) {
        const cover=catchRep?1:sweep(t,.43,.816);
        cup=s===1?reach:reach*cover;
        // Present the thumbs above the eyes. Curve both palms around the
        // leather as the off hand crosses over the runner's forearm.
        const hold=V(.143*s,-.018,.017)
          .lerp(s>0?V(.079,-.065,-.13):V(-.096,.088,-.018),protect);
        hold.multiplyScalar(1/Math.hypot(hold.x/.143,hold.y/.143,hold.z/.194));
        normal.set(hold.x,hold.y,hold.z*(.099/.161)**2).applyQuaternion(receiver.orientation);
        // Account for palm thickness and the thumb as the ball turns into the tuck.
        hold.multiplyScalar(1.021+(s<0?.057:.014)*protect);
        const spread=catchRep?1-sweep(t,.913,1.01):0;
        hold.x+=s*.075*spread;
        hold.applyQuaternion(receiver.orientation).add(receiver.p);
        hold.y+=motion*spread;
        if (!catchRep && s<0) hold.y+=.126*wave(t,.644,.72,.746,.816);
        aim.lerp(hold,cup);
        const carry=V(s*.87,-.46,.38).lerp(s===1 ? V(.85,-.46,.07) : V(-.81,.113,-.44),protect);
        // With the palms locked, the tracked arm rise drives the elbows.
        carry.y+=2.05*motion*protect;
        pole.lerp(carry.applyQuaternion(q),cup);
      } else if (catchRep) {
        // The trail corner plays through the near side of the catch point.
        // The opposite arm balances the leap and comes back on landing.
        const high=a.toWorld(receiver.p);
        high.add(V(-.023,-.026+motion,.263));
        const swat=sweep(t,1.003,1.238);
        high.x-=swat*.046;
        high.y-=swat*.25;
        const contest=side==='R'?extend:wave(t,.55,.88,1.14,1.49);
        const target=side==='R'?b.toLocal(high):V(-.44,-.187+motion,-.367).add(shoulder);
        aim.lerp(target,contest);
        pole.lerp(V(.9*s,-.21,.43),contest);
        open=side==='R'?contest:0;
      } else {
        // Pair targets are defined on the runner. The near arm comes
        // across the belt while the other gathers behind the far hip.
        const belt=a.pose.Pelvis.at;
        const front=s<0;
        const branch=sweep(t,.51,.897);
        const gather=front ? V(.168,.022,-.227) : V(-.011,.068,.224);
        gather.add(belt);
        const entry=V(s*.236,-.228+motion,-.408).add(shoulder);
        aim.lerp(entry,branch);
        const target=b.toLocal(a.toWorld(gather));
        target.x+=s*.094*Math.sin(Math.PI*wrap);
        target.y+=motion*.32;
        aim.lerp(target,wrap);
        pole.lerp(V(s*1.12,-.39,.048),branch);
        open=branch*(1-.81*wrap);
      }
      const arm=solveLimb(shoulder,aim,pole,.342,.36);
      pose[`Arm${side}`]={at:shoulder,q:arm.a};
      pose[`Forearm${side}`]={at:arm.mid,q:arm.b};
      if (cup) catchGrip(pose,side,arm.end,arm.b,s,normal,sweep(cup,.757,.998),catchRep?sweep(t,.974,1.097):1);
      else gripPose(pose,{side,center:arm.end,forearm:arm.b,time:t,near:false,qb:false,rb:false,
        strike:open,ground:0,hike:0,opening:0});
    }
  }
}

function athlete({at,facing,pose}:Body,flip:boolean):Player {
  if (!flip) return {at,facing,pose};
  // Reflect complete local transforms and exchange limbs. Negating the
  // base yaw alone leaves the glove and stance on the original side.
  const reversed={} as Pose;
  for (const key of JOINTS) {
    const {q,at:p}=pose[key];
    const opposite=key.replace(/[LR]$/,s=>s==='L'?'R':'L') as Joint;
    reversed[opposite]={at:V(-p.x,p.y,p.z),q:new Quaternion(q.x,-q.y,-q.z,q.w)};
  }
  return {at:{x:-at.x,y:at.y},facing:-facing,pose:reversed};
}

export function duel(kind:Study,time:number,flip:boolean) {
  const t=Number.isFinite(time)?sat(time/2)*2:0;
  const catchRep=kind==='catch';
  const [lead,partner]=pairSignals(kind,t);
  const a=body(catchRep,false,t,lead), b=body(catchRep,true,t,partner);
  hands(a,b,catchRep,t,lead,partner);
  const ball=ballAt(a,catchRep,t,catchRep&&t<1?pairSignals(kind,1)[0]:lead);
  if (flip) {
    ball.x*=-1;
    ball.yaw*=-1;
  }
  return {a:athlete(a,flip),b:athlete(b,flip),ball};
}
