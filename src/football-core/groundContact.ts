// Field-space tackle solver. Each sample derives from the two incoming
// paths, so camera changes, frame rate and rewind cannot change the fall.
import type {Finish,Ground} from './finishTypes';
import type {Yards} from './types';
import {landingCapture} from './landingCapture';
import {bearing,between,ease,gap,local,mix,turn} from './throwFlight';

const zero={x:0,y:0};
const bound=(n:number)=>Math.max(0,Math.min(1,n));
const difference=(a:Yards,b:Yards)=>({x:a.x-b.x,y:a.y-b.y});
const dot=(a:Yards,b:Yards)=>a.x*b.x+a.y*b.y;
const velocity=(a:Yards,b:Yards,dt:number)=>({x:(a.x-b.x)/dt,y:(a.y-b.y)/dt});

export function groundPhase(f:Finish,time:number) {
  const phase=f.ground?bound((time-f.contact)/(f.whistle-f.contact)):0;
  if(phase===0)return {phase,drop:0,lean:0,support:1,settle:0};
  const sample=landingCapture(phase);
  const settle=ease(phase,.74,1);
  return {phase,drop:mix(ease(phase,.08,.92),sample.drop,.7),
    lean:mix(ease(phase,.04,.85),sample.lean,.68),
    support:mix(1-ease(phase,.06,.74),sample.support,.72),settle};
}

type Impact={
  runner:Yards; defender:Yards; beforeRunner:Yards; beforeDefender:Yards;
  dt:number; time:number; side:number;
  runnerRole:string; defenderRole:string;
};
function mass(role:string) {
  // Relative inertia only. No roster measurements or inferred injury forces.
  return /^(DT-S|DT-W|NG-S|NG-W|DE-S|DE-W|NT)$/.test(role)?1.27:/^(SAM|MIKE|WILL|JACK|TE)$/.test(role)?1.11:
    /^(CB-S|CB-W|FS|SS|NICKEL)$/.test(role)?.96:1;
}

export function groundContact(input:Impact){
  const {runner,defender,beforeRunner,beforeDefender,dt,time}=input;
  const offset=difference(defender,runner);
  const radius=gap(defender,runner);
  const normal={x:offset.x/radius,y:offset.y/radius};
  const rv=velocity(runner,beforeRunner,dt),dv=velocity(defender,beforeDefender,dt);
  const closingSpeed=Math.max(0,dot(difference(rv,dv),normal));
  const a=mass(input.runnerRole),b=mass(input.defenderRole);
  const share=b/(a+b);
  // The wrap absorbs relative velocity. A glancing or trailing fit carries
  // momentum further than an opposing fit. Keep a stable pivot at low speed.
  const sharedVelocity=between(rv,dv,share);
  const speed=gap(sharedVelocity,zero);
  const forward=gap(zero,rv)>.55?bearing(zero,rv):0;
  const direction=turn(forward,bearing(zero,sharedVelocity),.76*ease(speed,.4,3.5));
  const relative=turn(direction,bearing(zero,offset),1)-direction;
  const side=Math.abs(Math.sin(relative))<1e-6?input.side:Math.sign(Math.sin(relative));
  const lateral=Math.atan2(.89,-.22)*side;
  const redirect=relative-lateral;
  const heading=direction+redirect*(.47-.25*ease(speed,0,6));
  const momentum=ease(speed,0,6.8);
  const impact=ease(closingSpeed,0,10);
  // The reference is edited slow motion. Use only its normalized timing.
  const duration=.86+.14*momentum-.08*impact;
  const frames=Math.round(duration*60);
  const seconds=frames/60;
  const ground:Ground={heading,side,down:time+.74*seconds,closingSpeed,sharedVelocity};
  const initialCenter=between(runner,defender,share);
  const targetRadius=Math.hypot(.89,.22);
  const braking=.59+.15*momentum;
  // Analytic integral of a decaying translational speed. A second short
  // shift accounts for the pair rolling onto their sides after knee contact.
  function travel(u:number){
    const stride=Math.min(1,u/braking);
    return seconds*braking*(1-(1-stride)**2.65)/2.65;
  }
  const roll=(u:number)=>(.38+.22*momentum)*ease(u,.08,.75)+(.05+.14*momentum)*ease(u,.65,.98);
  function at(index:number,assistIndex?:number){
    const u=bound(index/frames);
    let coast=travel(u),slide=roll(u);
    // A second defender on the free flank shares a portion of the
    // remaining translation. Ramp in after reach, preserving velocity at
    // arrival and leaving the original pair's pivot and separation intact.
    if(assistIndex!==undefined&&index>assistIndex){
      const joined=assistIndex/frames;
      // Remove a growing share of *distance*, not elapsed time. The
      // derivative stays positive even when the pair is almost at rest.
      const absorb=(d:number)=>.24*d*d/(.095+d);
      if(speed>.001)coast-=absorb(speed*(coast-travel(joined)))/speed;
      slide-=absorb(slide-roll(joined));
    }
    const shift={x:initialCenter.x+coast*sharedVelocity.x,y:initialCenter.y+coast*sharedVelocity.y};
    const center=local(shift,heading,0,slide);
    const sweep=ease(u,0,.71);
    const angle=turn(bearing(zero,offset),heading+lateral,sweep);
    const reach=mix(radius,targetRadius,ease(u,0,.56))-.029*ease(u,0,.09)*(1-ease(u,.09,.32));
    return {runner:local(center,angle,0,-share*reach),defender:local(center,angle,0,(1-share)*reach)};
  }
  return {ground,frames,at};
}
