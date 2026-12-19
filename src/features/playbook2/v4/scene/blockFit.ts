import type { Vector3 } from 'three';
import type { BodyFrame, Pose } from './body';
import { padCompression } from './filmMotion';

// Local +X right, -Z forward, +Y height. All offsets are in field yards.
// The contact envelope comes from the shirt and sleeve sections in the Blender
// source, including the extra width in the line build. The defense may hold
// its alignment. An attacking glove still needs the orientation of that chest.
type Partner = {
  aim: Vector3; weight: number; relativeFacing?: number; role?: string;
  chest?: Pose['Torso'];
};
type Hand = {
  aim: Vector3; shoulder: Vector3; sign: number; partner: Partner[];
  attack: boolean; role: string; time: number; fit?: boolean;
  close?: number; brace?: number; push?: number; moving?: boolean;
};
const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const smooth = (v: number) => { const u = clamp(v); return u*u*(3-2*u); };
const rest = { hip: 0, lean: 0, twist: 0, roll: 0, shiftX: 0, shiftZ: 0 };

// The brace depends on separation. A late arriving partner adds a second,
// smaller compression. Two recovery steps damp away on the same play clock
// for either playback direction. Never alter the underlying assignment.
const linebacker = (role?: string) => /^(WILL|MIKE|SAM|JACK)$/.test(role ?? '');
export function blockLoad({at, facing, role, attack, time, contacts, fit, feet}: BodyFrame) {
  const backer = !attack && linebacker(role);
  if (!contacts.length || !(backer || /^(LT|LG|C|RG|RT|DE-S|DE-W|DT-S|DT-W|NG-S|NG-W|NT)$/.test(role))) return rest;
  let weight = 0, pressure = 0, lateral = 0, total = 0, tight = 0;
  for (const contact of contacts) {
    const dx = contact.at.x-at.x, dy = contact.at.y-at.y;
    const gap = Math.hypot(dx,dy);
    const w = contact.weight;
    const side = dx*Math.cos(facing) - dy*Math.sin(facing);
    weight = Math.max(weight,w);
    pressure += w * (1-smooth((1.18-gap)/.19));
    tight = Math.max(tight,w*smooth((1.02-gap)/.18));
    lateral += w*side;
    total += w;
  }
  const support = clamp(total-weight);
  const impact = Math.min(1,pressure);
  const split = clamp(lateral/.5,-1,1);
  const lift = feet.transfer ?? clamp((feet.left.height-feet.right.height)/.06,-1,1);
  if (backer) {
    // Receive a declared second-level block with flexion over the planted
    // foot. Open the upper body as the forearms absorb the last half-step.
    return {
      hip: -.045*impact - .021*weight,
      lean: -.181*weight - .042*tight,
      twist: -.089*split,
      roll: .047*split + .034*lift*weight,
      shiftX: .023*lift*weight,
      shiftZ: .031*impact + .015*weight,
    };
  }
  const lead = role === 'C' || role.endsWith('G') ? 1 : -1;
  const phase = (time-.55)*Math.PI*4.7 + (attack ? 0 : .76);
  const active = smooth((time-.53)/.18) * (1-smooth((time-1.14)/.48));
  const drive = Math.sin(phase) * weight * active;
  const step = Math.sin(phase*2) * weight * active;
  const dip = padCompression(time,attack) * weight;
  return {
    hip: -.041*impact - .019*support + .007*step - .009*Math.abs(lift)*weight - .048*dip,
    // At short range the two helmets need clearance above the fitted arms.
    lean: -(attack && fit === false ? .149 : .111)*tight + .024*drive - .035*impact + .063*dip,
    twist: lead*(.071*impact + .054*drive) - .117*split,
    roll: .062*split + .019*drive*lead + .028*lift*weight,
    shiftX: .022*drive*lead + .018*split + .016*lift*weight,
    shiftZ: .031*impact - .016*step + (attack ? -.014 : .016)*weight,
  };
}

// The side of the opponent that faces this player is measured on the pad's
// lateral axis. A combo therefore gets four distinct contact points instead
// of both blockers aiming their inside hand through the same sternum.
function strike(p: Partner, hand: Hand, shared: number) {
  const {attack,sign,time,fit} = hand;
  const {x,z} = p.aim;
  // Callers without a heading still know that an assigned blocker squares
  // to this defender. The opponent's local forward vector is (-x,-z).
  const angle = p.relativeFacing ?? (attack ? Math.PI : Math.atan2(-x,z));
  const c = Math.cos(angle), s = Math.sin(angle);
  const gap = Math.hypot(x,z);
  const side = clamp(-(x*c+z*s)/.46,-1,1);
  const offset = attack ? .214*side - sign*(.125-.023*Math.abs(side))
    : .08*side - sign*(.252-.035*shared);
  const rim = smooth((Math.abs(offset)-.13)/.18);
  const tight = smooth((1.02-gap)/.18);
  const held = attack && fit === false;
  // Front surface plus palm thickness. A held defender remains in his
  // original two-point stance even when the block reaches its final mark.
  const backer = attack && linebacker(p.role);
  const depth = (backer ? held ? .413 : .338 : held ? .374 : attack ? .332-.051*tight : .387-.046*tight) - .042*rim;
  const rise = smooth((time-.52)/.32) * (1-smooth((time-.9)/.46));
  const height = attack ? (backer ? 1.017 : held ? 1.024+.066*tight : .951+.054*rise) + .021*rim : 1.095+.051*rise;
  const goal = p.aim.clone().set(x+c*offset+s*depth,height,z+s*offset-c*depth);
  if (p.chest && !held) {
    // Once the hands are set, follow the fabric as the other player's
    // shoulders load and rotate. Their torso is expressed in their own
    // frame. Rotate that point into this frame before adding the root.
    const y = attack ? .395+.018*rim : .508+.015*rim;
    const point = p.aim.clone().set(offset,y,-.254+.042*rim)
      .applyQuaternion(p.chest.q).add(p.chest.at);
    point.set(x+c*point.x-s*point.z,point.y,z+s*point.x+c*point.z);
    goal.lerp(point,.93*smooth((p.weight-.24)/.76));
  }
  return goal;
}

export function fitHands(hand: Hand) {
  const { aim, shoulder, sign, partner, role } = hand;
  if (hand.attack && hand.moving) {
    // Draw the hands from the turf into the strike lane while the legs
    // close the last step. Do not wait for a positive contact weight.
    const ready = smooth((hand.time-.19)/.165)*(1-smooth((hand.time-.55)/.05));
    aim.lerp(shoulder.clone().set(shoulder.x-sign*.099,shoulder.y-.118,shoulder.z-.285),.69*ready);
    // A releasing blocker brings both hands back inside the pads before
    // rounding the down defender. At full extension the active strike below
    // replaces this guard, and a stationary unassigned player never moves.
    const tuck = smooth((hand.time-.6)/.125) * (1-smooth((hand.time-1.02)/.24));
    // Clear the high counter underneath on a moving front. On the saved
    // front the defender is holding his hands low, so recover above them.
    const held = hand.fit === false;
    aim.lerp(shoulder.clone().set(shoulder.x-sign*(held ? .19 : .13),
      shoulder.y-(held ? .13 : .33),shoulder.z-.075),tuck);
  }
  if (!partner.length) return;
  const first = partner[sign < 0 ? 0 : partner.length - 1];
  const second = partner.length > 1 ? partner[sign < 0 ? partner.length - 1 : 0] : undefined;
  // Lead hand clears the near shoulder before the second hand settles.
  const lead = sign === (role === 'C' || role.startsWith('L') ? -1 : 1);
  const extend = (w: number) => w + (lead ? .37 : -.37)*w*(1-w);
  const primary = extend(first.weight);
  const other = second ? extend(second.weight) : 0;
  const load = Math.max(primary,other);
  // A short gather brings the elbows in before the strike.
  aim.lerp(shoulder.clone().set(shoulder.x-sign*.086,shoulder.y-.121,shoulder.z-.242),
    .34*4*load*(1-load));
  if (second && other) aim.lerp(strike(second,hand,0),other);
  aim.lerp(strike(first,hand,other),primary);
  // A held front parks the gloves at waist level. Clear those hands from
  // above. A live front counters wider and higher than the blocker's hands.
  const gather = 4*load*(1-load);
  const clear = hand.attack ? (hand.fit === false ? .11 : -.224) : linebacker(role) ? .025 : .108;
  // Work inside the defender's elbows on the way up, then spread the
  // hands onto the pads. The finished contact points remain unchanged.
  if (hand.attack && hand.fit !== false) aim.x -= sign*.077*gather;
  aim.y += clear*gather;
}
