import { motionCurve } from '../../../../football-core/motionCurve';
import type { Yards } from '../../../../football-core/types';
import { BLOCK_FILM, BLOCK_CONTACT_PHASE } from './filmBlockData';
import { FILM_CUT } from './filmCutData';
import { FILM_STRIDE } from './filmStrideData';
import { FILM_BRAKE, BRAKE_PEAK_PHASE } from './filmBrakeData';

const blocker = BLOCK_FILM.map(row=>row.blocker);
const opponent = BLOCK_FILM.map(row=>row.defender);
const turn = FILM_CUT.map(row=>row[0]);
const bend = FILM_CUT.map(row=>row[1]);

// A break between two 60 Hz ticks can split a 45° change into two
// smaller angles. Use the authored polyline for both the cue and the rig.
export function routeBreaks(path:readonly Yards[]) {
  const result:number[]=[];
  let distance=0;
  for(let i=1;i<path.length-1;i++) {
    const a=path[i-1], b=path[i], c=path[i+1];
    const x=b.x-a.x, y=b.y-a.y, u=c.x-b.x, v=c.y-b.y;
    distance+=Math.hypot(x,y);
    if(Math.abs(Math.atan2(x*v-y*u,x*u+y*v))>=.48) result.push(distance);
  }
  return result;
}
const smooth = (x:number) => {
  const u = Math.max(0, Math.min(x,1));
  return u*u*(3-2*u);
};

// The green player drops before engagement. The opponent is already low.
// Retain only the phase difference. Pad reach and the stance set distances.
export function padCompression(time:number, attack:boolean) {
  const u = BLOCK_CONTACT_PHASE + (time-.30)*1.45;
  const gain = smooth((time-.04)/.10) * smooth((.66-time)/.18);
  return gain * motionCurve(attack ? blocker : opponent,u);
}

// Align a two-step cut to the authored vertex by arc length. Fade the
// extra load and shoulder lead on both sides of this short window.
export function cutResponse(offset:number, bank:number) {
  const phase = .5 + offset/2.40;
  const strength = smooth(phase/.21)*smooth((1-phase)/.21)*Math.abs(bank);
  const progress = motionCurve(turn,phase);
  return {
    drop: strength * motionCurve(bend,phase),
    turn: strength * Math.sign(bank) * (2*progress-1),
  };
}

export function recoveryHeight(phase:number) {
  return motionCurve(FILM_STRIDE,phase);
}

// The flag rep ends mid-recovery. Align the lowest point with the final
// gather and ease back to the play's normal stance as the feet settle.
export function brakingLoad(remaining:number) {
  const phase = BRAKE_PEAK_PHASE + (.62-remaining)/2.75;
  return motionCurve(FILM_BRAKE,phase)*smooth(remaining/.61);
}
