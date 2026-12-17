import { motionCurve } from '../../../../football-core/motionCurve';
import { pairData, type PairTrack } from './pairData';

export type Rep = 'catch'|'tackle'|'block'|'handoff';
export type Source = keyof typeof pairData;
// Rep seconds at first key, shared event and last key. The edited West Point
// replay has its own time scale. Both actors always use the same mapping.
export const timing:Record<Source,readonly [number,number,number]> = {
  catch:[.776,1,1.41], tackle:[.68,1,1.66], handoff:[.404,.65,.93],
  block:[.068,.30,.86], drive:[.305,.5,1.45], wrap:[.81,1,1.285],
};
const saturate = (v:number)=>Math.max(0,Math.min(v,1));
const ease = (n:number)=>{ const u=saturate(n); return u*u*(3-2*u); };
export function sampleIndex(key:Source, time:number) {
  const [lo,t,hi]=timing[key];
  const track=pairData[key], index=track.event-track.start;
  return time<=t ? index*saturate((time-lo)/(t-lo))
    : index+(track.rows.length-1-index)*saturate((time-t)/(hi-t));
}

function curves(track:PairTrack, athlete:number) {
  const n=athlete*24, pivot=track.event-track.start;
  const measure=(indices:number[], read:(p:readonly number[])=>number)=>{
    const raw=track.rows.map(row=>read(row)/1000);
    const quality=track.rows.map(row=>indices.reduce((sum,j)=>sum+((row[48+athlete]>>j)&1),0)/indices.length);
    // Downweight estimated samples, smooth symmetrically before resampling.
    // Centering at the shared event removes absolute image positions.
    const trace=raw.map((_,i)=>{
      let v=0,w=0;
      for(let k=-3;k<=3;k++) {
        const j=Math.max(0,Math.min(i+k,raw.length-1));
        const weight=(4-Math.abs(k))*(.24+.76*quality[j]);
        v+=weight*raw[j]; w+=weight;
      }
      return v/w;
    });
    return trace.map((v,i)=>(v-trace[pivot])*(.52+.48*(quality[i]+quality[pivot])/2));
  };
  return {
    lift:measure([0,1,2],p=>-(p[n+1]+p[n+3]+2*p[n+5])/4),
    lean:measure([0,1,2],p=>(.2*p[n]+.8*p[n+2])-p[n+4]),
    reach:measure([1,3,4,5,6],p=>p[n+3]-.35*(p[n+9]+p[n+13])-.15*(p[n+7]+p[n+11])),
    stride:measure([7,8,9,10,11],p=>.6*Math.abs(p[n+16]-p[n+20])+
      .3*Math.abs(p[n+14]-p[n+18])+.1*Math.abs(p[n+22]-p[n+20])),
  };
}
const prepare=(k:Source)=>[curves(pairData[k],0),curves(pairData[k],1)];
const traces={block:prepare('block'),catch:prepare('catch'),handoff:prepare('handoff'),
  tackle:prepare('tackle'),drive:prepare('drive'),wrap:prepare('wrap')};

function sampled(key:Source,t:number,i:number) {
  const [lo,,hi]=timing[key];
  const phase=sampleIndex(key,t)/(pairData[key].rows.length-1);
  const weight=ease((t-lo+.115)/.14)*ease((hi+.12-t)/.15);
  const c=traces[key][i];
  return {lift:weight*motionCurve(c.lift,phase),lean:weight*motionCurve(c.lean,phase),
    stride:weight*motionCurve(c.stride,phase),reach:weight*motionCurve(c.reach,phase)};
}
export function pairSignals(kind:Rep,time:number) {
  const sample=(i:number)=>{
    const s=sampled(kind,time,i);
    // Kansas City supplies the later, alternating support steps. Atlanta's
    // trailing reach only affects the wrap, never the timing of the collision.
    if(kind==='block') {
      const d=sampled('drive',time,i);
      s.stride+=d.stride*.85;
      s.lift+=d.lift*.55;
      s.reach+=d.reach*.68;
    } else if(kind==='tackle') {
      const w=sampled('wrap',time,i);
      s.reach=s.reach*.69+w.reach*.51;
      s.stride+=w.stride*.31;
    }
    return s;
  };
  return [sample(0),sample(1)] as const;
}
