import { describe, expect, it } from 'vitest';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { PASS_CONCEPTS } from '../content/concepts.pass';
import { createPlayDocV4, validatePlayDocV4, type PlayDocV4 } from '../playDocumentV4';
import {
  assignRoute, flipPlay, jobOf, movePlayer, playFromConceptV4, removeJob, setBlock, setDefense, setMotion, setProtect,
} from '../playEditsV4';
import { applyProtection, canApplyProtection, clearProtection, protectionReview, type ProtectionCall } from '../protection';

const doubles = SPREAD_FORMATIONS.find(f => f.id === 'doubles')!;
const draft = () => playFromConceptV4('sample', PASS_CONCEPTS.find(c => c.id === 'smash')!, doubles).play;
const look = () => setDefense(draft(), 'cover-3');
const full = { kind: 'full-slide', side: 'right' } as const;
const half = { kind: 'half-slide', side: 'right' } as const;
const five: ProtectionCall = { kind: 'big-on-big', side: 'right', pointId: 'd6' };
const pressure = (play: PlayDocV4, ...ids: string[]): PlayDocV4 => ({
  ...play, defense: { ...play.defense!, pressureIds: ids },
});
const targets = (play: PlayDocV4) => Object.fromEntries(
  Object.entries(protectionReview(play)!.jobs).map(([id, job]) => [id, job.targetId]));

describe('protection for the stored front', () => {
  it('assigns all six gaps on a full slide and leaves a second threat in a filled gap free', () => {
    const base = look();
    const play = applyProtection(pressure(base, 'd5', 'd6', 'd7'), full);
    const review = protectionReview(play)!;
    expect(validatePlayDocV4(play)).toEqual([]);
    expect(review.valid).toBe(true);
    expect(review.jobs.p1.title).toMatch(/left B/i);
    expect(review.jobs.p2.title).toMatch(/left A/i);
    expect(review.jobs.p3.title).toMatch(/right A/i);
    expect(review.jobs.p4.title).toMatch(/right B/i);
    expect(review.jobs.p5.title).toMatch(/right C/i);
    expect(review.jobs.p7.title).toMatch(/left C/i);
    expect(targets(play)).toEqual({ p1: 'd7', p2: 'd3', p3: 'd6', p4: 'd2', p5: 'd1', p7: 'd4' });
    expect(review.freeIds).toEqual(['d5']);
    expect(review.warnings.join(' ')).toMatch(/SAM/);
    expect(base.assignments).toEqual(draft().assignments);
  });

  it('takes two down linemen on the man side and uses the back for inside-out pressure', () => {
    const play = applyProtection(pressure(look(), 'd7', 'd6'), half);
    const review = protectionReview(play)!;
    expect(review.freeIds).toEqual([]);
    expect(review.jobs.p1.title).toMatch(/man.*DE-W/i);
    expect(review.jobs.p2.title).toMatch(/man.*NT/i);
    expect(review.jobs.p7.title).toMatch(/left.*WILL/i);
    expect(review.jobs.p3.targetId).toBe('d6');
    expect(targets(play).p7).toBe('d7');
    const left = applyProtection(pressure(play, 'd5', 'd6'), { ...half, side: 'left' });
    expect(targets(left).p7).toBe('d6');
    expect(protectionReview(left)?.freeIds).toEqual(['d5']);
    expect(protectionReview(left)?.warnings.join(' ')).toMatch(/cross|backfield/i);
  });

  it('locks the four down plus the declared inside backer without erasing the RB route', () => {
    const source = assignRoute(pressure(look(), 'd6', 'd7'), 'p7', 'swing');
    const mike = applyProtection(source, five);
    expect(jobOf(mike, 'p7')).toEqual(jobOf(source, 'p7'));
    expect(targets(mike)).toEqual({ p1: 'd4', p2: 'd3', p3: 'd6', p4: 'd2', p5: 'd1' });
    expect(protectionReview(mike)?.freeIds).toEqual(['d7']);
    const will = applyProtection(mike, { ...five, pointId: 'd7' });
    expect(targets(will)).toEqual({ p1: 'd4', p2: 'd7', p3: 'd3', p4: 'd2', p5: 'd1' });
    expect(protectionReview(will)?.freeIds).toEqual(['d6']);
    expect(protectionReview(will)?.warnings.join(' ')).toMatch(/MIKE/);
  });

  it.each([full, half, five])('retains blocker and threat identities after a flip, reorder and round trip for $kind', call => {
    const play = applyProtection(pressure(look(), 'd5', 'd6', 'd7'), call);
    const clone: PlayDocV4 = JSON.parse(JSON.stringify(play));
    clone.players.reverse();
    clone.defense!.defenders.reverse();
    const mirror = flipPlay(clone);
    expect(mirror.protection?.side).toBe('left');
    expect(targets(mirror)).toEqual(targets(play));
    expect(protectionReview(mirror)?.freeIds).toEqual(protectionReview(play)?.freeIds);
    expect(flipPlay(mirror)).toEqual(clone);
  });

  it('leaves route, motion, manual protection and run conflicts untouched', () => {
    for (const play of [
      assignRoute(look(), 'p7', 'swing'), setBlock(look(), 'p4', 'pull-kick'),
      setMotion(look(), 'p7', 'across'), setProtect(look(), 'p1', 'check-release'),
      { ...look(), concept: { id: 'inside-zone@1', family: 'run' as const } },
    ]) {
      expect(canApplyProtection(play, half)).toBeTruthy();
      expect(applyProtection(play, half)).toBe(play);
    }
  });

  it('rejects a missing front, detached RB, incomplete line or swapped guards', () => {
    const empty = setDefense(createPlayDocV4('team', SPREAD_FORMATIONS.find(f => f.id === 'empty')!, 'Empty'), 'cover-2');
    for (const play of [draft(), empty, movePlayer(look(), 'p4', { x: -3, y: 0 }), movePlayer(look(), 'p1', { x: -5, y: 4 })]) {
      expect(canApplyProtection(play, full)).toBeTruthy();
      expect(applyProtection(play, full)).toBe(play);
    }
    expect(protectionReview(applyProtection(empty, five))?.valid).toBe(true);
  });

  it('refuses bad linebacker IDs, duplicate extra rushers and a second copy of a down rusher', () => {
    for (const pointId of [undefined, 'd8', 'd3', 'd5', 'd404']) {
      expect(canApplyProtection(look(), { ...five, pointId })).toBeTruthy();
    }
    for (const ids of [['d6', 'd6'], ['d1'], ['d99']]) {
      expect(canApplyProtection(pressure(look(), ...ids), half)).toBeTruthy();
    }
  });

  it('withholds inferred assignments when the front or a recorded assignment stops matching', () => {
    const play = applyProtection(look(), full);
    const shifted = structuredClone(play);
    shifted.defense!.defenders.find(d => d.role === 'DT-S')!.at.x = -3;
    for (const edited of [
      shifted, setDefense(play, null), removeJob(play, 'p2'), assignRoute(play, 'p7', 'swing'),
      setProtect(play, 'p1', 'man'), setBlock(play, 'p4', 'base'),
    ]) {
      expect(protectionReview(edited)).toMatchObject({ valid: false, jobs: {} });
      expect(protectionReview(edited)?.warnings.length).toBeGreaterThan(0);
    }
  });

  it('recalculates straight rush lanes and preserves assignments through unrelated route edits', () => {
    const play = applyProtection(look(), full);
    const edited = assignRoute(play, 'p8', 'go');
    expect(protectionReview(edited)).toEqual(protectionReview(play));
    expect(targets(edited).p3).toBeUndefined();
    const added = pressure(edited, 'd6');
    expect(targets(added).p3).toBe('d6');
    added.defense!.defenders.find(d => d.role === 'MIKE')!.at.x = -1;
    expect(targets(added).p3).toBeUndefined();
    expect(protectionReview(added)?.freeIds).toEqual(['d6']);
  });

  it('accounts for every declared rusher once across looks, calls and mirrors', () => {
    const calls: ProtectionCall[] = [half, full, { ...half, side: 'left' }, { ...full, side: 'left' },
      five, { ...five, pointId: 'd7' }];
    for (const coverage of ['cover-0', 'cover-1', 'cover-2', 'cover-3', 'cover-4'] as const) {
      for (let mask = 0; mask < 8; mask++) {
        const extra = ['d5', 'd6', 'd7'].filter((_, i) => (mask & (1 << i)) !== 0);
        const source = pressure(setDefense(draft(), coverage), ...extra);
        for (const call of calls) {
          const assigned = applyProtection(source, call);
          for (const p of [assigned, flipPlay(assigned)]) {
            const review = protectionReview(p)!;
            const targets = Object.values(review.jobs).flatMap(j => j.targetId ? [j.targetId] : []);
            const rush = ['d1', 'd2', 'd3', 'd4', ...extra];
            expect(review.valid).toBe(true);
            expect([...targets.filter(id => rush.includes(id)), ...review.freeIds].sort()).toEqual(rush);
            expect(new Set(targets).size).toBe(targets.length);
          }
        }
      }
    }
  });

  it('clears a hot answer and coach order even when only the point changes', () => {
    const p = applyProtection(pressure(look(), 'd6', 'd7'), five);
    const prev = { ...p, hot: { defenderId: 'd7', playerId: 'p8', key: 'v1-0123456789abcdef' },
      read: [{ focus: 'Target p8 · v1-0123456789abcdef', text: 'X · Hitch' }] };
    const next = applyProtection(prev, { ...five, pointId: 'd7' });
    expect(next.hot).toBeUndefined();
    expect(next.read).toEqual([]);
    expect(clearProtection(prev).hot).toBeUndefined();
    expect(prev.hot.defenderId).toBe('d7');
  });

  it('removes a saved package without deleting later manual edits and never revives a coach order', () => {
    const base = { ...look(), read: [{ focus: 'Target p8 · v1-1234', text: 'old' }] };
    expect(protectionReview(base)).toBeUndefined();
    const play = applyProtection(base, half);
    expect(play.read).toEqual([]);
    expect(applyProtection(play, half)).toBe(play);
    const edited = setBlock(assignRoute(play, 'p7', 'swing'), 'p2', 'down');
    const cleared = clearProtection(edited);
    expect(cleared.protection).toBeUndefined();
    expect(jobOf(cleared, 'p7')?.kind).toBe('route');
    expect(jobOf(cleared, 'p2')?.kind).toBe('block');
    expect(jobOf(cleared, 'p3')).toBeUndefined();
    expect(cleared.read).toEqual([]);
  });
});
