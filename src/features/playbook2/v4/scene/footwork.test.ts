import { describe, expect, it } from 'vitest';
import { newZoneRehearsal, resolveRehearsal } from '../../../../football-core/zoneRehearsal';
import { teachingMotion } from '../../../../football-core/teachingMotion';
import { buildFootwork, type FootPose } from './footwork';

type Track = Parameters<typeof buildFootwork>[0];
const straight = (x: number, y: number): Track => t => ({ at: { x: t * x, y: t * y }, heading: 0 });

// Evaluate at a finer interval than the planner. Distances in yards.
function measure(track: Track, duration: number, role: string) {
  const pose = buildFootwork(track, duration, role);
  const result = { drift: 0, reach: 0, minClearance: 1, lift: 0, ankleStep: 0, minHip: 1, stanceFrames: 0, steps: 0 };
  let prev: FootPose | undefined;
  for (let i = 0; i <= duration * 240; i++) {
    const t = i / 240;
    const p = pose(t);
    const { at, heading } = track(t);
    result.minHip = Math.min(result.minHip, p.hip);
    for (const [side, sign] of [['left', -1], ['right', 1]] as const) {
      const foot = p[side];
      const dx = at.x + .145 * sign * Math.cos(heading) - foot.at.x;
      const dy = at.y - .145 * sign * Math.sin(heading) - foot.at.y;
      result.reach = Math.max(result.reach, Math.hypot(dx, dy, p.hip - foot.height));
      result.lift = Math.max(result.lift, foot.height - .094);
      const toe = foot.height - .094 + Math.sin(foot.pitch) * .24;
      const heel = foot.height - .094 - Math.sin(foot.pitch) * .10;
      result.minClearance = Math.min(result.minClearance, toe, heel);
      if (!prev) continue;
      const old = prev[side];
      const step = Math.hypot(foot.at.x - old.at.x, foot.at.y - old.at.y, foot.height - old.height);
      result.ankleStep = Math.max(result.ankleStep, step);
      if (foot.planted && old.planted) {
        result.stanceFrames++;
        result.drift = Math.max(result.drift, step, Math.abs(foot.heading - old.heading), Math.abs(foot.height - .094));
      }
      if (!foot.planted && old.planted) result.steps++;
    }
    prev = p;
  }
  expect(result.stanceFrames).toBeGreaterThan(0);
  expect(result.drift).toBeLessThan(1e-8);
  expect(result.reach).toBeLessThanOrEqual(.84);
  expect(result.minHip).toBeGreaterThan(.54);
  expect(result.minClearance).toBeGreaterThanOrEqual(-1e-8);
  expect(result.ankleStep).toBeLessThan(.11);
  return result;
}

describe('absolute ankle targets for the teaching rig', () => {
  it('holds both boots through static plays and clamps seeks at the two ends', () => {
    const pose = buildFootwork(straight(0, 0), 2, 'C');
    expect(pose(-1)).toEqual(pose(1.5));
    expect(pose(2)).toEqual(pose(0));
    expect(pose(0)).toMatchObject({ hip: .63, left: { planted: true }, right: { planted: true }, effort: 0 });
    expect(buildFootwork(straight(0, 6), 0, 'X')(6).swing).toBe(0);
  });

  it('uses the lead-side boot for a lateral drop and a wider, shorter shuffle stride', () => {
    for (const sign of [-1, 1]) {
      const step = buildFootwork(straight(sign * 2.4, 1.2), .6, 'LT')(.035);
      expect(step.right.planted).toBe(sign < 0);
      expect(step.left.planted).toBe(sign > 0);
    }
    const run = measure(straight(0, 6), 2, 'X');
    const shuffle = measure(straight(3, 0), 2, 'MIKE');
    const retreat = measure(straight(0, -4), 2, 'CB-S');
    expect(run.lift).toBeGreaterThan(.20);
    expect(shuffle.lift).toBeLessThan(retreat.lift);
    expect(retreat.lift).toBeLessThan(run.lift);
    expect(shuffle.steps).toBeGreaterThan(run.steps);
  });

  it.each([1, -1])('loads the outside foot at a sharp route break, direction %i', sign => {
    const path: Track = t => ({
      at: { x: sign * 6 * Math.max(0, t - 1), y: 6 * Math.min(t, 1) },
      heading: sign * Math.PI / 2 * Math.max(0, Math.min(1, (t - .9) * 5)),
    });
    const cut = buildFootwork(path, 2, 'Z')(1);
    expect((sign > 0 ? cut.left : cut.right).planted).toBe(true);
    measure(path, 2, 'Z');
  });

  it('can retrace the same yards without jumping back to an earlier stride', () => {
    const route: Track = t => ({
      at: { x: 0, y: 6 * (1 - Math.abs(t - 1)) },
      heading: Math.PI * Math.max(0, Math.min(1, (t - .9) * 5)),
    });
    measure(route, 2, 'X');
    const pose = buildFootwork(route, 2, 'X');
    const back = pose(1.3);
    expect(pose(.7)).not.toEqual(back);
    expect(pose(5)).toEqual(pose(2));
    expect(pose(-.5)).toEqual(pose(0));
    expect(pose(1.3)).toEqual(back);
  });

  it.each(['strong', 'weak'] as const)('keeps planted feet fixed through the %s exchange, defensive fit and line contact', side => {
    const draft = newZoneRehearsal('sample', side);
    const model = resolveRehearsal(draft);
    const cache = new Map<number, ReturnType<typeof teachingMotion>>();
    const motion = (t: number) => {
      if (!cache.has(t)) cache.set(t, teachingMotion(draft, model, t, true));
      return cache.get(t)!;
    };
    for (const p of draft.players) {
      const track: Track = t => ({ at: model.sample(t).positions[p.id], heading: motion(t).facing[p.id] });
      const result = measure(track, model.duration, p.role);
      if (p.role === 'QB') expect(result.steps).toBe(2);
      if (p.role === 'RB') expect(result.lift).toBeGreaterThan(.15);
    }
    for (const d of draft.defense!.defenders) {
      const result = measure(t => ({ at: motion(t).defense[d.id], heading: motion(t).facingDefense[d.id] }), model.duration, d.role);
      if (d.role === 'MIKE') expect(result.steps).toBeGreaterThan(0);
      if (d.role === 'FS') expect(result.steps).toBe(0);
    }
  });

  it('bounds the sampling cost for a long edited play and holds the feet on a pause', () => {
    let calls = 0;
    const pose = buildFootwork(t => {
      calls++;
      return { at: { x: 0, y: 4 * (Math.min(1, t) + Math.max(0, t - 599)) }, heading: 0 };
    }, 600, 'H');
    expect(calls).toBeLessThanOrEqual(12001);
    expect(pose(20)).toEqual(pose(598));
    expect(pose(600)).toMatchObject({ left: { planted: true }, right: { planted: true } });
  });
});
