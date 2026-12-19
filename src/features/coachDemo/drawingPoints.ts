import { FIELD_PROFILES, LIMITS, type PlayDocV4 } from '../../football-core/playDocumentV4';
import type { Yards } from '../../football-core/types';

export const origin = {x:0,y:0};
export const samePoint = (a:Yards, b:Yards) => a.x === b.x && a.y === b.y;

// Keep the coach's deliberate taps. Reduce only the samples within one stroke,
// preserving its endpoints and the largest changes in direction on the half-yard grid.
export function strokePoints(start:Yards, input:Yards[]):Yards[] {
  const path = [start,...input.filter((p,i)=>!samePoint(p,i ? input[i-1] : start))];
  if (path.length < 2) return [];
  const keep = new Set([path.length-1]);
  const ranges = [[0,path.length-1]];
  while (ranges.length && keep.size <= LIMITS.routePoints) {
    const [a,b] = ranges.pop()!;
    const from=path[a], to=path[b];
    const dx=to.x-from.x, dy=to.y-from.y;
    let bend=-1, distance=.75;
    for (let i=a+1;i<b;i++) {
      const x=path[i].x-from.x, y=path[i].y-from.y;
      const part=Math.max(0,Math.min(1,(x*dx+y*dy)/(dx*dx+dy*dy||1)));
      const error=Math.hypot(x-part*dx,y-part*dy);
      if (error > distance) { distance=error; bend=i; }
    }
    if (bend>=0) { keep.add(bend); ranges.push([a,bend],[bend,b]); }
  }
  const points = [...keep].sort((a,b)=>a-b).map(i=>path[i]);
  return points.filter((p,i)=>!samePoint(p,i ? points[i-1] : start));
}

export function drawingBounds(play:PlayDocV4, start:Yards) {
  const field=FIELD_PROFILES[play.fieldProfileId];
  const x=start.x + (play.ball.hash==='middle'?0:play.ball.hash==='left'?-1:1)*field.hashFromCenterYd;
  const left=Math.ceil((-field.widthYd/2-x)*2)/2;
  const right=Math.floor((field.widthYd/2-x)*2)/2;
  return {left,right};
}
