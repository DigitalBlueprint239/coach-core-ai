import { Vector3 } from 'three';
import { swing, running, hands, drive } from './captureData';
import { start, brake, bankGain } from './transitionData';
import { brakingLoad } from './filmMotion';

function sample(table:number[][], u:number, loop=false) {
  const count=table.length;
  const v=loop ? ((u%1)+1)%1 : Math.max(0,Math.min(u,1));
  const t=v*(loop ? count : count-1);
  const i=Math.floor(t), a=table[i], b=table[loop ? (i+1)%count : Math.min(i+1,count-1)];
  // Shape-preserving Hermite interpolation keeps velocity continuous through
  // sparse capture keys without overshooting a plant or an extension peak.
  const before=table[loop?(i+count-1)%count:Math.max(0,i-1)];
  const after=table[loop?(i+2)%count:Math.min(i+2,count-1)];
  const f=t-i, k=f*f*(3-2*f);
  const slope=(l:number,r:number)=>l*r>0?2*l*r/(l+r):0;
  return a.map((x,j)=>{
    const delta=b[j]-x;
    return x+delta*k+f*(1-f)*((1-f)*slope(x-before[j],delta)-f*slope(delta,after[j]-b[j]));
  });
}

// Phase is distance along the current uninterrupted part of the route.
// Keep the plant clock authoritative even if the coach shortens a route.
export function transitionPose(into:number, remaining:number, bank:number) {
  const fade=(v:number)=>{ const u=Math.max(0,Math.min(1,v)); return u*u*(3-2*u); };
  const entry=1-fade((into-.65)/2.15);
  const exit=1-fade((remaining-.55)/2.45);
  const gain=1/Math.max(1,entry+exit);
  const a=sample(start,Math.sqrt(Math.max(0,into)/2.8));
  const b=sample(brake,1-Math.sqrt(Math.max(0,remaining)/3));
  const mix=(j:number,ref:number)=>((a[j]-ref)*entry+(b[j]-ref)*exit)*gain;
  // Active lean is measured along velocity. Retain the padded ready stance
  // and ease off before the root reaches either stationary endpoint.
  const motion=fade(into/.18)*fade(remaining/.18);
  return {
    lean:mix(1,.248)*motion,
    head:mix(2,.245)*motion,
    hip:mix(0,.836)*motion/.9144 - .094*brakingLoad(remaining)*motion,
    roll:-bank*bankGain/.65,
  };
}

export function runningSwing(u:number) {
  const [progress,height,pitch]=sample(swing,u);
  return {progress,height,pitch};
}

export function runningPose(cycle:number) {
  const row=sample(running,cycle,true);
  const [lean,yaw,roll,hips,heave]=row;
  const arm=(i:number)=>({palm:new Vector3().fromArray(row,i), upper:new Vector3().fromArray(row,i+3)});
  return {lean,yaw,roll,hips,heave,left:arm(5),right:arm(11)};
}

export function receivingPose(fraction:number) {
  const [lift,extension,lean,opening]=sample(hands,fraction);
  return {lift,extension,lean,opening};
}

export function resistancePose(fraction:number) {
  const [height,lean,yaw,roll]=sample(drive,fraction);
  return {height,lean,yaw,roll};
}
