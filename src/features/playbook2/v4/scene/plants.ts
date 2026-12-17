import type { FootPose } from './footwork';

// Build this index only when a coach selects the footwork camera. Use the
// rendered gait, including line resets, pivots and the last gathered step.
export function plantTimes(sample:(t:number)=>FootPose, end:number) {
  const times:number[]=[];
  let before=sample(0);
  if(!before.moving || !Number.isFinite(end) || end<=0) return times;
  const ticks=Math.min(12000, Math.ceil(end*120));
  for(let i=1;i<=ticks;i++) {
    const time=i===ticks ? end : end*i/ticks;
    const next=sample(time);
    if ((!before.left.planted && next.left.planted) || (!before.right.planted && next.right.planted)) {
      // Stop on the first supported instant rather than up to one
      // sampling tick later. A high-speed receiver can advance several
      // centimetres during that interval. Keep the upper (grounded)
      // bracket so a keyboard seek always lands on a planted pose.
      let low=end*(i-1)/ticks, high=time;
      const side = !before.left.planted && next.left.planted ? 'left' : 'right';
      for(let j=0;j<8;j++) {
        const mid=(low+high)*.5;
        if(sample(mid)[side].planted) high=mid; else low=mid;
      }
      times.push(high);
    }
    before=next;
  }
  return times;
}

export type SwingWindow = { start:number; span:number };

// Use a complete, straight recovery between the first release and the
// gather. Reuse the existing plant index, searching only on camera changes.
export function strideWindow(sample:(time:number)=>FootPose, plants:number[]): SwingWindow|undefined {
  for (const end of plants) {
    if (end < .55 || sample(end).runWeight < .86) continue;
    const before=sample(end-.001), contact=sample(end);
    const side=before.left.planted || !contact.left.planted ? 'right' : 'left';
    if (before[side].planted || !contact[side].planted) continue;
    let moving=end-.001;
    while (moving>.01 && end-moving<.6 && !sample(moving-.01)[side].planted) moving-=.01;
    if (end-moving<.23 || end-moving>=.6 || moving<.01) continue;
    let down=moving-.01;
    for(let i=0;i<10;i++) {
      const mid=(down+moving)/2;
      if(sample(mid)[side].planted) down=mid; else moving=mid;
    }
    if (sample(moving).runWeight>.86 && sample((moving+end)/2).runWeight>.9)
      return {start:moving,span:end-moving};
  }
}
