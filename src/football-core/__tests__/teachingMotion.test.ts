import { clearPlayer, flipPlay, movePlayer, setBlock, setDefense, setLabel } from '../playEditsV4';
import type { PlayDocV4 } from '../playDocumentV4';
import { routeFacing, teachingMotion, type TeachingMotion } from '../teachingMotion';
import type { Yards } from '../types';
import { newZoneRehearsal, resolveRehearsal } from '../zoneRehearsal';

const study = (side: 'strong' | 'weak' = 'strong') => newZoneRehearsal('research', side);
const runner = (p: PlayDocV4, role: string) => p.players.find(x => x.role === role)!;
const defender = (p: PlayDocV4, role: string) => p.defense!.defenders.find(x => x.role === role)!;
const gap = (a: Yards, b: Yards) => Math.hypot(b.x - a.x, b.y - a.y);
const difference = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const setup = (play = study()) => {
  const model = resolveRehearsal(play);
  const draw = (t: number, fit = true) => teachingMotion(play, model, t, fit);
  return { model, draw, play };
};

// Conservative shoulder-to-ball-center check. The athlete kit has a .342 yd upper arm
// and approximately .36 yd to the palm from the elbow. Both arms need not reach a tuck.
function nearArm(at: Yards, yaw: number, ball: NonNullable<TeachingMotion['football']>) {
  return Math.min(...[-1, 1].map(s => Math.hypot(
    at.x + .1 * Math.sin(yaw) + s * .302 * Math.cos(yaw) - ball.x,
    at.y + .1 * Math.cos(yaw) - s * .302 * Math.sin(yaw) - ball.y,
    1.34 - ball.height,
  )));
}

describe('Inside Zone display motion', () => {
  it('keeps every defender at the saved coordinates until explicitly enabled, while the blocking hands can reach', () => {
    const { draw, play } = setup();
    const saved = Object.fromEntries(play.defense!.defenders.map(d => [d.id, d.at]));
    for (const t of [-1, -.001, 0]) {
      const f = draw(t);
      expect(f.defense).toEqual(saved);
      expect(Object.values(f.facing).every(a => a === 0)).toBe(true);
      expect(f.contacts).toEqual([]);
    }
    for (const t of [0, .33, .6, 1.7]) {
      const off = draw(t, false);
      expect(off).toMatchObject({ enabled: false, available: true });
      expect(off.defense).toEqual(saved);
      expect(Object.values(off.facingDefense).every(a => a === Math.PI)).toBe(true);
      expect(draw(t).football).toEqual(off.football);
    }
    expect(draw(.6, false).contacts).toHaveLength(5);
    expect(draw(.32)).toMatchObject({ enabled: true, available: true });
    expect(draw(.32).defense).not.toEqual(saved);
  });

  it('has one bounded read step and brace, and no perimeter movement, pursuit, or extra combo releases', () => {
    const { draw, play, model } = setup();
    const mid = draw(.3), hold = draw(.6), end = draw(1.7);
    for (const d of play.defense!.defenders) {
      if (['DE-S', 'DT-S', 'NT'].includes(d.role)) {
        expect(mid.defense[d.id].y).toBeLessThan(d.at.y - .1);
        expect(hold.defense[d.id].y).toBeGreaterThan(mid.defense[d.id].y);
        expect(end.defense[d.id]).toEqual(hold.defense[d.id]);
        expect(mid.facingDefense[d.id]).not.toBe(Math.PI);
      } else if (['WILL', 'MIKE'].includes(d.role)) {
        expect(Math.abs(end.defense[d.id].x)).toBeLessThan(Math.abs(d.at.x));
        expect(end.defense[d.id].y).toBeLessThan(d.at.y);
        expect(end.facingDefense[d.id]).not.toBe(Math.PI);
      } else {
        for (const f of [mid, hold, end]) {
          expect(f.defense[d.id]).toEqual(d.at);
          expect(f.facingDefense[d.id]).toBe(Math.PI);
        }
      }
    }
    expect(end.defense).toEqual(draw(1.1).defense);
    expect(end.contacts).toEqual(hold.contacts);
    expect(hold.contacts).toHaveLength(5);
    const at = model.sample(.6).positions;
    for (const { defenseId, offenseId, weight } of hold.contacts) {
      const to = hold.defense[defenseId], from = at[offenseId];
      const target = play.defense!.defenders.find(d => d.id === defenseId)!;
      expect(target.role).toEqual(model.jobs[offenseId].target);
      expect(['MIKE', 'WILL']).not.toContain(target.role);
      expect(weight).toEqual(1);
      expect(hold.facing[offenseId]).toBeCloseTo(Math.atan2(to.x - from.x, to.y - from.y), 8);
    }
  });

  it('does not resolve the missing tackle or assign a free defender on the weak side', () => {
    const { draw, play, model } = setup(study('weak'));
    const rt = runner(play, 'RT'), free = defender(play, 'DT-S');
    for (const t of [.2, .5, .8, 1.7]) {
      const frame = draw(t);
      expect(model.sample(t).positions[rt.id]).toEqual(rt.at);
      expect(frame.facing[rt.id]).toEqual(0);
      expect(frame.defense[free.id]).toEqual(free.at);
      expect(frame.contacts.some(c => c.offenseId === rt.id || c.defenseId === free.id)).toBe(false);
    }
  });

  it.each(['strong', 'weak'] as const)('limits separation and contact strength over the entire %s study', side => {
    const { draw, model, play } = setup(study(side));
    let closest = Infinity, farthest = 0, maxStep = 0, maxLB = 0;
    const weights = [];
    for (let i = 0; i <= 170; i++) {
      const frame = draw(i / 100);
      const offense = model.sample(i / 100).positions;
      for (const d of play.defense!.defenders) {
        const at = frame.defense[d.id];
        const shift = gap(d.at, at);
        if (d.at.y < 2) maxStep = Math.max(maxStep, shift);
        else maxLB = Math.max(maxLB, shift);
        for (const p of Object.values(offense)) closest = Math.min(closest, gap(at, p));
        for (const [id, p] of Object.entries(frame.defense)) if (id !== d.id) closest = Math.min(closest, gap(at, p));
      }
      for (const c of frame.contacts) {
        farthest = Math.max(farthest, gap(offense[c.offenseId], frame.defense[c.defenseId]));
        weights.push(c.weight);
      }
    }
    expect(closest).toBeGreaterThanOrEqual(.82 - 1e-8);
    expect(farthest).toBeLessThan(1.38);
    expect(maxStep).toBeLessThan(.24);
    expect(maxLB).toBeLessThan(.78);
    expect(weights.every(w => w > 0 && w <= 1)).toBe(true);
    expect(weights.some(w => w > .2 && w < .8)).toBe(true);
  });

  it('does not allow an illustrative step to reduce an existing close separation', () => {
    const play = study();
    const dt = defender(play, 'DT-S');
    const tight = movePlayer(play, runner(play, 'H').id, { x: dt.at.x + .25, y: dt.at.y - .6 });
    const { draw } = setup(tight);
    expect(draw(.3).available).toBe(true);
    expect(draw(.3).defense[dt.id]).toEqual(dt.at);
  });

  it.each(['strong', 'weak'] as const)('mirrors all visible geometry and contact pairs of the %s study', side => {
    const { draw, play } = setup(study(side));
    const mirror = setup(flipPlay(play)).draw;
    for (const t of [-.3, 0, .1, .25, .39, .44, .61, .79, .8, .84, .98, 1.15, 1.7]) {
      const a = draw(t), b = mirror(t);
      expect(b.contacts).toEqual(a.contacts);
      for (const [id, pos] of Object.entries(a.defense)) {
        expect(b.defense[id].x).toBeCloseTo(-pos.x, 8);
        expect(b.defense[id].y).toBeCloseTo(pos.y, 8);
        expect(difference(b.facingDefense[id], -a.facingDefense[id])).toBeLessThan(1e-8);
      }
      for (const [id, angle] of Object.entries(a.facing)) expect(difference(b.facing[id], -angle)).toBeLessThan(1e-8);
      const l = a.football!, r = b.football!;
      expect(r.x).toBeCloseTo(-l.x, 8);
      expect(r.y).toBeCloseTo(l.y, 8);
      expect(difference(r.yaw, -l.yaw)).toBeLessThan(1e-8);
      expect([r.pitch, r.height, r.phase]).toEqual([l.pitch, l.height, l.phase]);
    }
  });

  it('keeps possession and stored coordinates intact from the snap through the handoff', () => {
    const { draw, model, play } = setup();
    const qb = runner(play, 'QB').id, rb = runner(play, 'RB').id;
    const phases = [[-1, 'set'], [0, 'snap'], [.249, 'snap'], [.25, 'catch'], [.4, 'mesh'], [.79, 'mesh'], [.8, 'carry']] as const;
    for (const [t, phase] of phases) expect(draw(t).football?.phase).toBe(phase);
    expect(draw(-1).football).toMatchObject({ x: 0, y: 0, height: .16 });
    expect(draw(.05).football!.height).toBeGreaterThan(.48);
    expect(model.sample(.06).carrier).toBeUndefined();
    expect(model.sample(.25).carrier).toBe(qb);
    expect(model.sample(.799).carrier).toBe(qb);
    expect(model.sample(.8).carrier).toBe(rb);
    const run = model.sample(1.45);
    expect(run.ball).toEqual(run.positions[rb]);
    expect(gap(draw(1.45).football!, run.ball!)).toBeCloseTo(.39);
  });

  it.each([[0, -5, -2.6, -5], [.5, -6, -3, -5], [-.5, -4, -2, -5]])(
    'keeps the football within palm reach for the QB at (%s, %s) and RB at (%s, %s)', (qx, qy, rx, ry) => {
      let play = study();
      const qb = runner(play, 'QB').id, rb = runner(play, 'RB').id;
      play = movePlayer(movePlayer(play, qb, { x: qx, y: qy }), rb, { x: rx, y: ry });
      const { draw, model } = setup(play);
      let reach = 0;
      for (let i = 25; i <= 170; i++) {
        const t = i / 100, frame = draw(t);
        const p = model.sample(t).positions;
        if (t <= .8) reach = Math.max(reach, nearArm(p[qb], frame.facing[qb], frame.football!));
        if (t >= .4) reach = Math.max(reach, nearArm(p[rb], frame.facing[rb], frame.football!));
      }
      expect(reach).toBeLessThan(.70);
    },
  );

  it('has continuous ball, headings and facing at every nominal checkpoint, including the snap', () => {
    const { draw } = setup();
    for (const t of [0, .1, .25, .4, .6, .8, 1.03, 1.1, 1.7]) {
      const a = draw(t - 1e-6), b = draw(t + 1e-6);
      const l = a.football!, r = b.football!;
      expect(gap(l, r)).toBeLessThan(1e-4);
      expect(Math.abs(l.height - r.height)).toBeLessThan(1e-4);
      expect(difference(l.yaw, r.yaw)).toBeLessThan(1e-4);
      expect(difference(l.pitch, r.pitch)).toBeLessThan(1e-4);
      for (const id of Object.keys(a.facing)) expect(difference(a.facing[id], b.facing[id])).toBeLessThan(1e-4);
      for (const id of Object.keys(a.defense)) expect(difference(a.facingDefense[id], b.facingDefense[id])).toBeLessThan(1e-4);
    }
  });

  it('depends only on the cursor, keeps samples immutable and handles reverse scrubbing, repeats and nonfinite times', () => {
    const { draw, model, play } = setup();
    const preserved = JSON.stringify({ play, model });
    const times = [-.8, 0, .3, .45, .76, 1, 1.65];
    const samples = times.map(model.sample);
    const frames = times.map(t => draw(t));
    for (const [i, t] of [...times.entries()].reverse()) {
      expect(draw(t)).toEqual(frames[i]);
      expect(model.sample(t)).toEqual(samples[i]);
    }
    expect(draw(NaN)).toEqual(draw(0));
    expect(draw(-99)).toEqual(draw(-1));
    expect(draw(99)).toEqual(draw(1.7));
    expect(JSON.stringify({ play, model })).toEqual(preserved);
  });

  it('resolves by ID even when labels, array order and IDs across opposing sides overlap', () => {
    const play = study();
    const center = runner(play, 'C').id;
    defender(play, 'DT-S').id = center;
    defender(play, 'SAM').id = '__proto__';
    const { draw, model } = setup(play);
    const expected = draw(.61);
    const next = setLabel(structuredClone(play), center, 'QB');
    next.players.reverse();
    next.defense!.defenders.reverse();
    const actual = setup(next).draw(.61);
    expect(actual).toEqual(expected);
    expect(actual.contacts).toContainEqual({ offenseId: center, defenseId: center, weight: 1 });
    expect(actual.facingDefense[center]).not.toEqual(actual.facing[center]);
    expect(actual.defense[center]).not.toEqual(model.sample(.61).positions[center]);
    expect(Object.hasOwn(actual.defense, '__proto__')).toBe(true);
  });

  const unsupported: Record<string, (p: PlayDocV4) => PlayDocV4> = {
    'custom label without a run concept': p => ({ ...p, concept: undefined }),
    'missing exchange': p => clearPlayer(p, runner(p, 'QB').id),
    'unmatched blocking rule': p => setBlock(p, runner(p, 'C').id, 'down'),
    'no defensive front': p => setDefense(p, null),
    'duplicate defender ID': p => { p.defense!.defenders[1].id = p.defense!.defenders[0].id; return p; },
    'duplicate player ID': p => { runner(p, 'H').id = runner(p, 'X').id; return p; },
  };
  it.each(Object.entries(unsupported))('keeps the fit and exchange off for %s', (_, edit) => {
    const { draw, play } = setup(edit(study()));
    expect(draw(.75)).toMatchObject({ available: false, enabled: false, contacts: [] });
    expect(draw(.75).football).toBeUndefined();
    expect(draw(.75).defense).toEqual(Object.fromEntries((play.defense?.defenders ?? []).map(d => [d.id, d.at])));
  });
});

describe('route break orientation', () => {
  it.each([-1,1])('eases through a full reversal on side %i without a one-frame flip', sign => {
    const x = sign * 11;
    const path = [{x, y:0},{x, y:6},{x, y:6},{x, y:3}];
    const track = { playerId: 'x', path, lengthYd: 9, endsAt: 1.5 };
    const before = structuredClone(track);
    expect(routeFacing(track,0)).toBe(0);
    expect(routeFacing(track,1)).toBeCloseTo(-sign * Math.PI / 2,6);
    expect(routeFacing(track,1.5)).toBeCloseTo(-sign * Math.PI,6);
    for (let i = 1; i <= 180; i++) {
      const dx = difference(routeFacing(track,i / 120),routeFacing(track,(i - 1) / 120));
      expect(dx).toBeLessThan(.12);
    }
    expect(track).toEqual(before);
  });
});
