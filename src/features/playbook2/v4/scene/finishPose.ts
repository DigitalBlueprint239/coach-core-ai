import { scanYaw } from './fiveGaze';
import { Vector3 } from 'three';
import type { Yards } from '../../../../football-core';
import type { TeachingMotion } from '../../../../football-core/teachingMotion';
import { landingBody } from '../../../../football-core/groundPocket';
import { pairSignals } from './pairSignals';
import { throwingTask, receivingTask } from './taskCapture';

const V = (x:number,y:number,z:number) => new Vector3(x,y,z);
const ease = (n:number,l:number,r:number) => {
  const u = Math.min(1,Math.max(0,(n-l)/(r-l)));
  return u*u*(3-2*u);
};
const windowAt = (n:number,a:number,b:number,c:number,d:number) => ease(n,a,b)*(1-ease(n,c,d));
const angle = (x:number) => Math.atan2(Math.sin(x),Math.cos(x));

// One sample of intent for the Blender rig, its low-detail substitute and
// the reciprocal pad solver. Nothing is cached on a player or a prior frame.
export function finishCue(id:string,attack:boolean,time:number,positions:Record<string,Yards>,motion:TeachingMotion) {
  const finish=motion.finish, ball=motion.football;
  if(!finish || !ball) return;
  const {kind,primaryId,qbId,targetId,tacklerId,contact,release,arrival,whistle,result}=finish;
  const at=attack ? positions[id] : motion.defense[id];
  const facing=(attack ? motion.facing[id] : motion.facingDefense[id]) ?? 0;
  const target=positions[targetId];
  if(!at || !target)return;
  const t=Math.min(time,whistle);
  const pass=kind==='pass';
  const qb=attack && id===qbId && pass;
  const receiver=attack && id===targetId;
  const tackler=!attack && result==='tackle' && id===tacklerId && time>=arrival;
  const caught=result!=='incomplete';
  const fromRelease=t-release, fromArrival=t-arrival;
  const start=pass ? release : 1.7;
  const finalStep=ease(t,whistle-.18,whistle);
  const pursuit=ease(t,start+.01,start+.34);
  const gap=Math.hypot(at.x-target.x,at.y-target.y);
  // The ball is the only cue for a defender tracking a pass. Wait for
  // possession before shaping an approach to the carrier.
  const possession=pass?ease(fromArrival,0,.155):pursuit;
  const aimAt=(point:Yards) => {
    const yaw=angle(Math.atan2(point.x-at.x,point.y-at.y)-facing);
    // A ball crossing directly behind the helmet must not snap the head
    // from one shoulder to the other as the angular bearing wraps at pi.
    const visible=1-ease(Math.abs(yaw),1.44,Math.PI);
    const near=ease(Math.hypot(point.x-at.x,point.y-at.y),.08,.55);
    return -Math.tanh(yaw)*1.1*visible*near;
  };
  let eyes=0, pitch=0, watch=0;
  if(qb){
    if(finish.readSteps?.length){
      const gaze=scanYaw(finish.readSteps,t,at,facing,positions,motion.defense);
      const commit=ease(t,finish.readAt,release-.04);
      eyes=(facing-gaze)*(1-commit)+aimAt(target)*commit;
      watch=ease(t,.27,.52);
    }else{
      const key=motion.defense[finish.keyId ?? ''] ?? positions[primaryId] ?? target;
      const scan=ease(t,finish.readAt-.14,release-.07);
      eyes=aimAt(key)*(1-scan)+aimAt(target)*scan;
      watch=ease(t,.27,.52);
    }
  } else if(receiver&&pass){
    // Track up through the catch. Bring the eyes back down to the ball as
    // the hands close, then look upfield while the feet run through it.
    const distance=Math.hypot(ball.x-at.x,ball.y-at.y);
    watch=windowAt(t,release-.05,Math.min(arrival-.08,release+.32),arrival+.06,arrival+.32);
    eyes=aimAt(ball);
    pitch=.67*Math.atan2(ball.height-1.54,distance+.22);
  } else if(!attack) {
    const rotate=pass?ease(fromArrival,0,.16):1;
    watch=(.73+(tackler ? .27*ease(t,contact,contact+.15) : 0))*pursuit;
    eyes=aimAt(ball)*(1-rotate)+aimAt(target)*rotate;
    pitch=(1-rotate)*.5*Math.atan2(ball.height-1.54,Math.max(1,Math.hypot(ball.x-at.x,ball.y-at.y)));
  }
  // Players arriving in support lower their sight line as possession
  // drops. Feet and chest are still governed by the pursuit or block.
  if(finish.ground && !receiver && !tackler && t>contact){
    const track=ease(t,contact,finish.ground.down)*(1-ease(gap,4,11));
    const sight=Math.atan2(ball.height-1.56,Math.max(1.45,gap));
    eyes+=track*(aimAt(ball)-eyes);
    pitch+=track*(Math.max(-.5,sight)-pitch);
    watch+=track*(.89-watch);
  }
  const throwPose=qb?throwingTask(fromRelease,arrival-release):undefined;
  const w=throwPose?.weight??0;
  const cock=qb ? (1-.72*w)*windowAt(fromRelease,-.36,-.15,-.14,-.01)+.72*w*(throwPose?.load??0) : 0;
  const follow=qb ? (1-.54*w)*windowAt(fromRelease,-.105,.095,.18,.62)+.54*w*(throwPose?.follow??0) : 0;
  const draw=qb ? ease(fromRelease,-.405,-.275) : 0;
  const gather=receiver&&pass&&fromArrival>-.35&&fromArrival<.305?receivingTask(fromArrival):undefined;
  const present=receiver&&pass ? ease(fromArrival,-.35,-.065) : 0;
  const lift=gather?present*(1-ease(fromArrival,-.11,0)):0;
  const reach=receiver&&pass ? present*(1-ease(fromArrival,.012,.26)) : 0;
  const grip=ease(fromArrival,.005,.305);
  const secure=receiver&&caught ? pass ? grip+.65*grip*(1-grip)*(1-(gather?.height??1)) : pursuit : 0;
  const hit=(tackler||receiver)&&result==='tackle'
    ? (pass?ease(fromArrival,.015,.21):pursuit)*ease(t,contact-.22,contact+.115) : 0;
  const wrap=tackler ? hit*(1-ease(gap,.96,2.04)) : 0;
  // Use the existing paired traces around contact. The rehearsal clocks
  // determine impact and the forward-progress stop, including on seeks.
  const signal=hit?pairSignals('tackle',1+(t-contact))[tackler?1:0]:undefined;
  const assist=!attack&&id===finish.assist?.defenderId?finish.assist:undefined;
  const help=assist?windowAt(t,Math.max(contact,assist.arrived-.135),assist.arrived+.015,
    assist.released-.12,assist.released)*(1-ease(gap,1.08,1.34)):0;
  const beltHeight=help?landingBody(finish,t).hip+.26:0;
  // The runner's pads tip forward of the belt during the fall. A helper
  // coming from behind follows that lean. A flank fit stays on the near hip.
  const trail=help&&motion.facing[targetId]!=null?Math.cos(motion.facing[targetId]-facing):0;
  const beltDepth=.226-.046*Math.max(0,trail);
  const compress=hit*(.075+.068*finalStep-.032*Math.tanh(6*(signal?.lift??0)))+.115*help;
  // An upright flank fit keeps the support player's helmet out of the pile.
  // The rig converts each brace unit to .48 radians of forward lean.
  const upright=assist?.upright ? ease(t,contact-.28,contact-.03):0;
  const brace=-.30/.48*upright+hit*(.26+.09*Math.tanh(6*(signal?.lean??0)))+.24*help;
  const landing=(receiver||tackler) && finish.ground && t>contact
    ? landingBody(finish,t) : undefined;
  const opponent=receiver&&tacklerId?motion.defense[tacklerId]:tackler?target:undefined;
  const entry=opponent && finish.ground && possession ? {
    opponent, side:finish.ground.side,
    amount:possession*ease(t,contact-.23,contact-.026)*(1-ease(landing?.phase??0,.31,.66)),
  } : undefined;
  return {throwPose,gather,lift,present,entry,landing,qb, receiver, tackler, pass, secure, reach, caught, fromRelease, fromArrival, draw, cock, follow,
    watch, eyes, pitch, hit, wrap, help, upright, beltHeight, beltDepth, compress, brace, pursuit, finalStep, target,
    side:ball.exchangeSide<0?-1:1, spread:tackler?ease(t,contact-.37,contact-.015)*possession:0};
}
export type FinishCue=NonNullable<ReturnType<typeof finishCue>>;

// Offset from ball center to mid-palm, accounting for glove thickness
// and for the direction of the long axis in this player's local frame.
function leather(offset:Vector3,axis:Vector3) {
  const along=offset.dot(axis);
  const across=Math.sqrt(Math.max(0,offset.lengthSq()-along*along));
  return offset.multiplyScalar(1/Math.hypot(along/.194,across/.143));
}
export type Palm={normal:Vector3; weight:number; curl:number; receiving?:boolean};
function palm(offset:Vector3,axis:Vector3,weight:number,curl:number):Palm {
  const normal=offset.clone().addScaledVector(axis,offset.dot(axis)*((.099/.161)**2-1)).negate();
  return {normal,weight,curl};
}

type Reach={
  chest:import('three').Quaternion; cue:FinishCue; aim:Vector3; elbow:Vector3; sign:number;
  shoulder:Vector3; football:Vector3; axis:Vector3; toLocal:(p:Yards,h:number)=>Vector3;
};

// Keep control targets in the player's local axes. After release the arm
// follows its own arc instead of chasing the ball across the field.
export function finishHands(args:Reach):Palm | undefined {
  const initial=approachHands(args);
  const {chest,cue:c,sign,aim,elbow,football,axis}=args;
  if(!c.receiver||!c.landing)return initial;
  const near=sign===c.side;
  const hold=near ? V(.08*sign,-.051,-.145) : V(.105*sign,.088,.014);
  const weight=c.landing.blend;
  hold.lerp(V(.123*sign,near?-.061:.047,-.051).applyQuaternion(chest),weight);
  const offset=leather(hold,axis);
  aim.lerp(football.clone().add(offset),weight);
  elbow.lerp(V(.91*sign,-.49,-.27).applyQuaternion(chest),weight);
  // Landing starts before its correction has any influence. Fade in the
  // palm normal on the same clock as the position to avoid an instant roll.
  const landed=palm(offset,axis,weight,.38);
  if(initial){
    landed.normal.lerp(initial.normal,1-weight);
    landed.curl+=(initial.curl-.38)*(1-weight);
    landed.weight=Math.max(weight,initial.weight);
  }
  landed.receiving=c.pass;
  return landed;
}

function approachHands({cue:c,aim,elbow,sign,shoulder,football,axis,toLocal}:Reach):Palm | undefined {
  if(c.qb&&c.draw){
    const t=c.fromRelease;
    if(sign<0){
      const gather=V(-.27,1.32,-.45).lerp(V(-.28,1.06,-.24),ease(t,-.16,.025));
      gather.lerp(V(-.31,.93,-.11),ease(t,.17,.67));
      if(c.throwPose)gather.lerp(c.throwPose.guide,c.throwPose.weight*.83);
      aim.lerp(gather,c.draw);
      elbow.lerp(V(-.92,-.86,.3),c.draw);
      return;
    }
    // Right hand on the rear quarter during acceleration. At release the
    // elbow leads across the chest and the wrist finishes past the left hip.
    const rotate=ease(t,-.33,-.095);
    const offset=leather(V(.137-.074*rotate,-.032+.033*rotate,.018+.127*rotate),axis);
    if(t<=0)aim.lerp(football.clone().add(offset),c.draw);
    else {
      const extended=V(.35,1.82,-.42).lerp(V(.18,1.66,-.665),ease(t,0,.067));
      extended.lerp(V(-.181,1.04,-.463),ease(t,.048,.24));
      extended.lerp(V(.264,.91,-.166),ease(t,.24,.68));
      if(c.throwPose)extended.lerp(c.throwPose.sweep,.63*c.throwPose.weight*ease(t,.060,.144));
      aim.copy(extended);
    }
    const pole=V(.9,-.73,.27).lerp(V(1,.08,.87),ease(t,-.295,-.137));
    pole.lerp(V(.94,-.42,-.27),ease(t,-.105,.022));
    pole.lerp(V(.29,-.75,.88),ease(t,.08,.41));
    // The retargeted humerus approaches the wrist axis at full extension.
    // Favor the stable outward IK pole there to avoid a forearm roll flip.
    if(c.throwPose)pole.lerp(c.throwPose.pole,.45*c.throwPose.weight*(1-ease(t,-.08,-.012)));
    elbow.lerp(pole,c.draw);
    return palm(offset,axis,c.draw*(1-ease(t,0,.083)),.41-.28*ease(t,-.028,.052));
  }
  if(c.help){
    // The upright defender follows the descending hip with two bent
    // arms. Stay on the near surface, then yield to the primary pair.
    const belt=toLocal(c.target,c.beltHeight);
    belt.x+=sign*.185;
    belt.z+=c.beltDepth;
    aim.lerp(belt,c.help);
    // On the carrying side, let the glove travel around the leather as
    // the forearm extends. This is a support fit, never a strip attempt.
    const clearance=aim.clone().sub(football);
    const margin=.235+.045*c.upright;
    if(clearance.lengthSq()<margin**2)aim.copy(football).add(clearance.setLength(margin));
    elbow.lerp(V(sign*.92,-.56,.14),c.help);
    return;
  }
  if(c.tackler&&c.spread){
    // Outside the hips on approach, gather toward the runner's belt only
    // once in reach. The IK solver limits extension if the runner cuts.
    const prepare=shoulder.clone().add(V(.155*sign,-.25,-.35));
    const belt=toLocal(c.target,.78-.76*c.compress);
    belt.x+=.262*sign;
    belt.z+=.02;
    // On a closing angle the distance can shrink by a yard in a tenth
    // of a second. Limit the initial reach, then draw both hands inward.
    const reach=belt.sub(prepare).clampLength(0,.41+.29*c.wrap);
    aim.lerp(prepare,c.spread).addScaledVector(reach,c.wrap);
    elbow.lerp(V(1.07*sign,-.36,.075),c.spread);
    return;
  }
  if(c.receiver&&!c.pass&&sign!==c.side&&c.hit){
    // The exchange solver owns the carrying arm. Cover the tip with the
    // free glove as the defender closes, leaving the handoff untouched.
    const offset=leather(V(.101*sign,.088,-.017),axis);
    aim.lerp(football.clone().add(offset),c.hit);
    elbow.lerp(V(.79*sign,.02,-.43),c.hit);
    return palm(offset,axis,c.hit,.32);
  }
  if(!c.receiver||!c.pass||(!c.reach&&!c.secure))return;
  const t=c.fromArrival;
  const near=sign===c.side;
  const cover=near?1:1-.95*ease(t,.285,.535)*(1-c.hit);
  const amount=(c.caught ? c.present : c.reach)*cover;
  const open=1-ease(t,-.12,.007);
  const hold=V(.143*sign,-.018,.018)
    .lerp(near?V(.08*sign,-.051,-.145):V(.105*sign,.088,.014),c.secure);
  // Until the catch point is reached the receiver presents to the window.
  // An incomplete ball never attaches to the wrists.
  const contact=t>=0&&c.caught;
  const pocket=contact?football.clone():V(0,1.36,-.56);
  const offset=leather(hold,axis);
  if(c.gather&&c.lift){
    pocket.y-=.29*(1-c.gather.height)*c.lift;
    pocket.z+=.23*(1-c.gather.depth)*c.lift;
    pocket.x+=.086*sign*c.gather.opening*c.lift;
  }
  pocket.add(offset);
  pocket.x+=sign*(.089*open+.07*Math.sin(Math.PI*cover));
  pocket.z+=.071*open;
  aim.lerp(pocket,amount);
  elbow.lerp(V(sign*(.87-.23*c.secure),-.59,.31)
    .lerp(V(.78*sign,near?-.45:.03,near?.03:-.55),c.secure),amount);
  return {...palm(offset,axis,amount,.087+(c.caught?.30:0)*ease(t,-.015,.097)),receiving:true};
}
