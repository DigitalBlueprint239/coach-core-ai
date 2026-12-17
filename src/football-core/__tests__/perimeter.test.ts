import { describe, expect, it } from 'vitest';
import { perimeter, withPerimeter } from '../perimeter';
import { validatePlayDocV4 } from '../playDocumentV4';
import { assignRoute, flipPlay, movePlayer, setBlock, setDefense } from '../playEditsV4';
import { ZONE_CLOCK } from '../runGame';
import { teachingMotion } from '../teachingMotion';
import { buildTimeline } from '../timelineV4';
import type { Yards } from '../types';
import { newZoneRehearsal, resolveRehearsal } from '../zoneRehearsal';

const base = () => newZoneRehearsal('local-example');
const give = () => withPerimeter(base());
const distance = (a: Yards, b: Yards) => Math.hypot(a.x - b.x, a.y - b.y);
const end = ZONE_CLOCK.landmark;

describe('Doubles perimeter example', () => {
  it('requires explicit opt-in and leaves the original drawing, assignments and route clock intact', () => {
    const original = base(), copy = structuredClone(original);
    const play = withPerimeter(original);
    expect(original).toEqual(copy);
    expect(perimeter(original)).toBeUndefined();
    expect(withPerimeter(play)).toBe(play);
    expect(validatePlayDocV4(play)).toEqual([]);
    expect({ ...play, tags: original.tags }).toEqual(original);
    expect(buildTimeline(play)).toEqual(buildTimeline(original));
    const model = perimeter(play)!;
    expect(Object.keys(model.jobs).sort()).toEqual(['p10', 'p11', 'p8', 'p9']);
    expect(model.jobs.p8.title).toContain('CB-W');
    expect(model.jobs.p11.title).toContain('CB-S');
    expect(model.jobs.p10.title).toContain('SAM');
    expect(model.jobs.p9.title).toContain('pursuit');
  });

  it.each(['cover-1', 'cover-2', 'cover-3', 'cover-4'] as const)(
    'keeps all ten outside players moving in distinct lanes for %s and its mirror', coverage => {
      const play = setDefense(give(), coverage);
      const copy = structuredClone(play);
      const flipped = flipPlay(copy);
      flipped.players.reverse();
      flipped.defense!.defenders.reverse();
      const a = perimeter(play)!, b = perimeter(flipped)!;
      for (const [players, field, mirror, heading, mirrorHeading] of [
        [play.players, a.positions, b.positions, a.headings, b.headings],
        [play.defense!.defenders, a.defense, b.defense, a.facingDefense, b.facingDefense],
      ] as const) {
        const start = field(0);
        expect(field(-1)).toEqual(start);
        expect(field(NaN)).toEqual(start);
        expect(field(4)).toEqual(field(end));
        for (const [id, point] of Object.entries(start)) {
          expect(point).toEqual(players.find(p => p.id === id)!.at);
          expect(distance(point, field(end)[id])).toBeGreaterThan(.6);
          for (const t of [0, .1, .25, .55, .8, 1.3, end]) {
            const original = field(t)[id], other = mirror(t)[id];
            expect(other.x).toBeCloseTo(-original.x, 9);
            expect(other.y).toBeCloseTo(original.y, 9);
            expect(Math.sin(mirrorHeading(t)[id])).toBeCloseTo(-Math.sin(heading(t)[id]), 9);
            expect(Math.cos(mirrorHeading(t)[id])).toBeCloseTo(Math.cos(heading(t)[id]), 9);
          }
        }
      }
      const all = (t: number) => [...Object.values(a.positions(t)), ...Object.values(a.defense(t))];
      let previous = all(0), nearest = Infinity, fastest = 0;
      expect(previous).toHaveLength(10);
      for (let frame = 1; frame <= end * 120; frame++) {
        const now = all(frame / 120);
        now.forEach((p, i) => {
          fastest = Math.max(fastest, distance(p, previous[i]) * 120);
          for (let j = 0; j < i; j++) nearest = Math.min(nearest, distance(p, now[j]));
        });
        previous = now;
      }
      expect(nearest).toBeGreaterThan(.92);
      expect(fastest).toBeLessThan(6);
      expect(play).toEqual(copy);
    });

  it('releases into a smaller cushion against press and closes under control on the off corner', () => {
    const press = perimeter(setDefense(give(), 'cover-1'))!;
    const off = perimeter(setDefense(give(), 'cover-3'))!;
    expect(press.positions(end).p11.y).toBeLessThan(1);
    expect(off.positions(end).p11.y).toBeGreaterThan(4);
    for (const model of [off, press]) {
      const at = model.positions(end), defenders = model.defense(end);
      for (const [receiver, target] of [['p8', 'd9'], ['p11', 'd8'], ['p10', 'd5']]) {
        expect(Math.abs(at[receiver].x)).toBeLessThan(Math.abs(defenders[target].x));
        expect(distance(at[receiver], defenders[target])).toBeGreaterThan(1);
        expect(distance(at[receiver], defenders[target])).toBeLessThan(1.3);
      }
    }
  });

  it('adds the perimeter to the shared run without disturbing the exchange, clock or chalkboard', () => {
    const draft = base(), raw = resolveRehearsal(draft);
    const play = give(), rep = resolveRehearsal(play);
    expect(rep.paths).toEqual(raw.paths);
    expect(rep.events).toEqual(raw.events);
    expect(Object.keys(rep.jobs)).toHaveLength(11);
    const still = teachingMotion(play, rep, end, false);
    for (const d of play.defense!.defenders) expect(still.defense[d.id]).toEqual(d.at);
    const moved = new Set<string>();
    for (const t of [0, .16, .25, .4, .6, .8, 1.2, end]) {
      const before = raw.sample(t), now = rep.sample(t);
      const fit = teachingMotion(play, rep, t, true);
      expect(now.ball).toEqual(before.ball);
      expect(now.carrier).toBe(before.carrier);
      for (const p of play.players) {
        if (rep.paths[p.id]) expect(now.positions[p.id]).toEqual(before.positions[p.id]);
        if (distance(p.at, now.positions[p.id]) > .1) moved.add('offense.' + p.id);
      }
      for (const d of play.defense!.defenders) {
        if (distance(d.at, fit.defense[d.id]) > .1) moved.add('defense.' + d.id);
      }
    }
    expect(moved.size).toBe(22);
  });

  it('declines a changed receiver, unsupported run or altered front even with a copied marker', () => {
    const play = give();
    const altered = structuredClone(play);
    altered.defense!.defenders.find(d => d.role === 'SAM')!.at.x += 1;
    const weak = newZoneRehearsal('local-example', 'weak');
    expect(withPerimeter(weak)).toBe(weak);
    for (const p of [altered, weak, setDefense(play, null), setDefense(play, 'cover-0'),
      assignRoute(play, 'p8', 'go'), setBlock(play, 'p10', 'base'),
      movePlayer(play, 'p9', { x: -11, y: -2 })]) {
      expect(perimeter({ ...p, tags: play.tags })).toBeUndefined();
    }
  });
});
