import { Vector3 } from 'three';
import { compactThrow, fullThrow, gatherHands } from './taskCaptureData';

const ease=(v:number,start:number,end:number)=>{
  const u=Math.min(1,Math.max(0,(v-start)/(end-start)));
  return u*u*(3-2*u);
};
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;

// Keep slopes continuous and zero at each peak. Neither glove should move
// past a measured extremum simply because the renderer sampled between keys.
function read(rows:number[][],clock:number) {
  const end=rows.length-1,x=Math.min(end,Math.max(0,clock));
  const i=Math.min(Math.floor(x),end-1),u=x-i;
  const a=rows[i],b=rows[i+1],prev=rows[Math.max(0,i-1)],next=rows[Math.min(i+2,end)];
  const slope=(l:number,r:number)=>l*r>0?2*l*r/(l+r):0;
  return a.map((v,j)=>{
    const d=b[j]-v;
    const m=(1-u)*slope(v-prev[j],d)-u*slope(d,next[j]-b[j]);
    return v+d*u*u*(3-2*u)+u*(1-u)*m;
  });
}

// Two actual left-handed deliveries reflected for a right-handed passer.
// Peak throwing-hand speed anchors the animation to the play's release.
// Flight duration only selects the size of the gesture. Neither the chosen
// throw nor the flight or spine root is reconstructed from the recording.
export function throwingTask(t:number,flight:number) {
  if(t<=-.405||t>=.62)return;
  const full=ease(flight,.55,1.17);
  const index=(k:number)=>t<0?k*(1+t/.38):k+t*40;
  const a=read(compactThrow,index(14)), b=read(fullThrow,index(18));
  const [load,follow,x,y,z,gx,gy,gz,cross,fall,reach]=a.map((v,i)=>mix(v,b[i],full));
  const recover=1-ease(t,.21,.5);
  const weight=ease(t,-.405,-.29)*recover;
  // Project the captured guide hand and elbow onto the padded rig. The
  // throwing glove stays on the ball until release. Only then can it follow
  // the observed sweep across the chest and drop toward the opposite hip.
  return {
    weight,load,follow,
    pole:new Vector3(x,y,z),
    guide:new Vector3(-.26+.48*gx,1.045+gy,-.045+.84*gz),
    sweep:new Vector3(.35-.52*cross,1.82-.91*fall,-.42-.253*reach),
  };
}

// The capture's hand-height crest meets the game's catch instant, then the
// hands fold back. Offset only while preparing. At arrival V4 owns the grip.
export function receivingTask(t:number) {
  const [height,depth,opening]=read(gatherHands,t<0?21*(1+t/.35):21+t*9/.305);
  return {height,depth,opening};
}
