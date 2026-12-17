// Field-plane offsets and height in yards. A pass has no owner between
// release and control. Right-handed mechanics stay right-handed on a flip.
import type {Yards} from './types';
import type {TeachingMotion} from './teachingMotion';
import type {Finish} from './finishTypes';

type Ball = NonNullable<TeachingMotion['football']>;
export const mix = (a:number,b:number,k:number) => a+(b-a)*k;
export const between = (a:Yards,b:Yards,k:number) => ({x:mix(a.x,b.x,k),y:mix(a.y,b.y,k)});
export const gap = (a:Yards,b:Yards) => Math.hypot(a.x-b.x,a.y-b.y);
export const bearing = (a:Yards,b:Yards) => Math.atan2(b.x-a.x,b.y-a.y);
export const turn = (a:number,b:number,k:number) => a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*k;
export function ease(t:number,a:number,b:number) {
  if(b<=a)return 0;
  const k=Math.min(1,Math.max(0,(t-a)/(b-a)));
  return k*k*(3-2*k);
}
export function local(p:Yards,yaw:number,right:number,front:number) {
  return {x:p.x+front*Math.sin(yaw)+right*Math.cos(yaw),y:p.y+front*Math.cos(yaw)-right*Math.sin(yaw)};
}

const gravity=9.80665/.9144;
// Time before release, lateral offset, height, depth relative to the passer.
// The off hand peels off as the elbow loads. Finish above the front foot.
const arm=[
  [-.38,.07,1.25,.40],[-.23,.35,1.56,.14],[-.14,.43,1.75,-.13],
  [-.055,.41,1.90,.08],[0,.29,1.82,.59],
];

export function makeThrow(plan:Finish,passer:Yards,heading:number,receiver:Yards,face:number) {
  const start=local(passer,heading,.29,.59);
  const end=local(receiver,face,0,.56);
  const length=gap(start,end);
  const seconds=plan.arrival-plan.release;
  const yaw=bearing(start,end);
  // Choose how the ball will turn into the ribs once, in the catch frame.
  // A receiver pivoting through the opposite heading during the tuck must
  // not reverse that choice mid-turn and snap the ball across both hands.
  const incoming=turn(face,yaw,1)-face;
  const h0=1.82,h1=1.36;
  const vertical=(h1-h0)/seconds+gravity*seconds/2;
  const pitch=(age:number)=>Math.atan2(vertical-gravity*age,length/seconds);
  return function football(t:number,qb:Yards,qbFacing:number,at:Yards,facing:number,base:Ball):Ball {
    const age=t-plan.release;
    if(age<-.38)return t>=.25?{...base,...local(qb,qbFacing,.07,.40),yaw:qbFacing}:base;
    if(age<0){
      const i=arm.findIndex(k=>k[0]>age);
      const a=arm[i-1],b=arm[i];
      const blend=(age-a[0])/(b[0]-a[0]);
      const hand=local(qb,qbFacing,mix(a[1],b[1],blend),mix(a[3],b[3],blend));
      const k=ease(age,-.21,0);
      return {...hand,height:mix(a[2],b[2],blend),exchangeSide:1,phase:'catch',
        yaw:turn(qbFacing,yaw,k),pitch:mix(.09,pitch(0),k)};
    }
    if(t<plan.arrival){
      return {...between(start,end,age/seconds),height:h0+vertical*age-gravity*age*age/2,
        exchangeSide:1,phase:'flight',yaw,pitch:pitch(age)};
    }
    const hold=t-plan.arrival;
    if(plan.result==='incomplete'){
      // Deflection. Continue the loose ball downward to turf, without
      // ever attaching it to the receiver or reassigning it to the QB.
      const k=Math.min(.54,hold);
      return {...local(end,yaw,plan.side*1.7*k,2.4*k),height:Math.max(.13,h1+.58*k-gravity*k*k/2),
        exchangeSide:1,phase:'flight',yaw:yaw+4*k,pitch:pitch(seconds)-3.6*k};
    }
    const k=ease(hold,.025,.33);
    const hand=local(at,facing,plan.side*.25*k,mix(.56,.375,k));
    const settle=ease(t,plan.contact,plan.whistle);
    return {...hand,height:mix(h1,1.13,k)-.12*settle,yaw:facing+turn(incoming,-plan.side*.25,k),
      pitch:mix(pitch(seconds),.43,k),phase:'carry',exchangeSide:plan.side};
  };
}
