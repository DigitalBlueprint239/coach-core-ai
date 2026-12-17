import { describe, expect, it } from 'vitest';
import { newZoneRehearsal } from '../../../../football-core/zoneRehearsal';
import { buildFootwork, type Foot, type FootPose } from './footwork';
import { gaitPlan } from './gaitPlan';
import { plantTimes } from './plants';

const hz = 240;
const sprint = buildFootwork(t => ({at:{x:0,y:6*t},heading:0}),2,'X');
const feet = ['left','right'] as const;

// Adjacent finite-difference velocities, measured at four times the
// planner frequency. Compare in physical units, independent of frame rate.
function motion(sample:(t:number)=>FootPose, duration:number) {
  let ankle = 0, pitch = 0, hip = 0;
  let a = sample(0), b = a;
  const delta = (first:number,second:number,third:number) => hz*(first-2*second+third);
  for (let i=1;i<=Math.round(duration*hz);i++) {
    const c=sample(i/hz);
    for (const side of feet) {
      const p=a[side], q=b[side], r=c[side];
      ankle=Math.max(ankle,Math.hypot(delta(p.at.x,q.at.x,r.at.x),
        delta(p.at.y,q.at.y,r.at.y),delta(p.height,q.height,r.height)));
      pitch=Math.max(pitch,Math.abs(delta(p.pitch,q.pitch,r.pitch)));
    }
    hip=Math.max(hip,Math.abs(delta(a.hip,b.hip,c.hip)));
    a=b;
    b=c;
  }
  return {ankle,pitch,hip};
}

function frontStud(foot:Foot) {
  const d = .194*Math.cos(foot.pitch)+.094*Math.sin(foot.pitch);
  return { x:foot.at.x + d*Math.sin(foot.heading), y:foot.at.y + d*Math.cos(foot.heading) };
}

describe('moving weight through the base', () => {
  it.each([-1,1])('compresses over the outside leg and releases on a quarter turn (%i)', sign => {
    const cut = buildFootwork(t => ({
      at:{x:sign*6*Math.max(0,t-1),y:6*Math.min(1,t)},
      heading:sign*Math.PI/2*Math.max(0,Math.min(1,(t-.9)*5)),
    }),2,'X');
    const pose = cut(1);
    expect(pose[sign>0?'left':'right'].planted).toBe(true);
    expect(sign*pose.transfer!).toBeLessThan(-.45);
    expect(pose.compression!).toBeGreaterThan(.03);
    expect(pose.hip).toBeLessThan(sprint(1).hip-.05);
    expect(cut(1.3).compression!).toBeLessThan(.02);
    const measured = motion(cut,2);
    expect(measured.ankle).toBeLessThan(3.2);
    expect(measured.pitch).toBeLessThan(12);
    expect(cut(1)).toEqual(pose);
  });

  it('pivots around the forefoot as the heel lifts during a full running stride', () => {
    let checks=0;
    for (let i=.45*hz;i<=1.55*hz;i++) {
      const old=sprint((i-1)/hz), next=sprint(i/hz);
      for (const side of feet) {
        if (!old[side].planted || next[side].planted) continue;
        const boot=sprint((i+5)/hz)[side];
        const heel=boot.height-.094*Math.cos(boot.pitch)-.063*Math.sin(boot.pitch);
        const toe=boot.height-.094*Math.cos(boot.pitch)+.194*Math.sin(boot.pitch);
        const from=frontStud(old[side]), to=frontStud(boot);
        expect(heel).toBeGreaterThan(toe+.009);
        expect(toe).toBeGreaterThanOrEqual(0);
        expect(Math.hypot(from.x-to.x,from.y-to.y)).toBeLessThan(.005);
        checks++;
      }
    }
    expect(checks).toBeGreaterThan(3);
  });

  it.each(['strong','weak'] as const)('loads the supporting foot through a %s give and the line resets', direction => {
    const plan=gaitPlan(newZoneRehearsal('demo',direction),true);
    const role=(name:string)=>plan.offense.get(plan.play.players.find(p=>p.role===name)!.id)!;
    const runner=role('RB'), qb=role('QB');
    const sign=direction==='strong'?1:-1;
    expect(sign*runner(.045).transfer!).toBeLessThan(-.25);
    expect(sign*runner(.8).transfer!).toBeGreaterThan(.45);
    expect(runner(.8).compression!).toBeGreaterThan(.01);
    expect(motion(qb,1.7).hip).toBeLessThan(.4);
    expect(motion(runner,1.7).ankle).toBeLessThan(3);
    for (const read of [role('RG'),role('C')]) {
      let shifts=0;
      for(let i=160;i<408;i++) {
        const p=read(i/hz);
        if (Math.abs(p.transfer!)<.15) continue;
        expect(p[p.transfer!>0?'right':'left'].planted).toBe(true);
        shifts++;
      }
      expect(shifts).toBeGreaterThan(20);
      expect(read(1.7)).toMatchObject({transfer:0,compression:0});
    }
  });

  it('locates a touchdown inside a sampling tick and still lands on the supported side', () => {
    const stops=plantTimes(sprint,2);
    expect(stops.length).toBeGreaterThan(6);
    for (const t of stops) {
      const before=sprint(t-.00004), after=sprint(t);
      expect(feet.some(s=>!before[s].planted && after[s].planted)).toBe(true);
    }
  });
});
