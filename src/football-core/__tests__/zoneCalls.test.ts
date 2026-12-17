import { describe, expect, it } from 'vitest';
import { clearZoneRelease, newZoneRehearsal, resolveRehearsal, setZoneRelease, zoneReview } from '../zoneRehearsal';
import { flipPlay, setBlock } from '../playEditsV4';
import { duplicatePlayDocV4, type PlayDocV4 } from '../playDocumentV4';
import { teachingMotion } from '../teachingMotion';

const base = () => newZoneRehearsal('local-team');
const called = () => setZoneRelease(base(), 'd2', 'p3', 'd6');
const both = () => setZoneRelease(called(), 'd3', 'p1', 'd7');

describe('coached Inside Zone releases', () => {
  it('does not infer a release before an explicit choice', () => {
    const play = base();
    const model = resolveRehearsal(play);
    expect(zoneReview(play)?.combos).toHaveLength(2);
    expect(model.jobs.p3.secondTarget).toBeUndefined();
    expect(model.events.some(e => e.label === 'Climb')).toBe(false);
    expect(model.sample(1.7).positions.p3).toEqual(model.sample(.6).positions.p3);
  });
  it('binds all four identities, leaves the partner on the front and describes the assignment on both rows', () => {
    const play = called();
    expect(play.releases).toEqual([{playerId:'p3',partnerId:'p4',defenderId:'d2',linebackerId:'d6'}]);
    const review = zoneReview(play)!;
    expect(review.jobs.p3).toMatchObject({target:'DT-S', secondTarget:'MIKE'});
    expect(review.jobs.p3.title).toMatch(/DT-S.*MIKE/);
    expect(review.jobs.p4.title).toMatch(/DT-S.*C.*MIKE/);
    expect(review.jobs.p4.secondTarget).toBeUndefined();
    expect(review.warnings.join(' ')).toMatch(/NT.*climb/);
    expect(review.warnings.join(' ')).not.toMatch(/Both blockers hold/);
    expect(zoneReview(both())!.warnings.join(' ')).not.toMatch(/who climbs/);
    expect(clearZoneRelease(play, 'd2')).toEqual(base());
    expect(clearZoneRelease(both())).toEqual(base());
  });
  it('can exchange release and hold duties and remove just one pair', () => {
    const first = both();
    const changed = setZoneRelease(first, 'd2', 'p4', 'd6');
    expect(changed.releases).toHaveLength(2);
    expect(zoneReview(changed)!.jobs.p4.secondTarget).toEqual('MIKE');
    expect(zoneReview(changed)!.jobs.p3.secondTarget).toBeUndefined();
    expect(clearZoneRelease(changed,'d2').releases).toEqual(first.releases?.filter(x => x.defenderId !== 'd2'));
    expect(first).toEqual(both());
  });
  it('rejects a stranger to the pair, a safety, a perimeter linebacker and a duplicate target', () => {
    const play = called();
    for (const [down,id,lb] of [['d2','p2','d6'],['d2','p3','d10'],['d2','p3','d5'],['d3','p2','d6'],['d1','p5','d6']]) {
      expect(setZoneRelease(play, down, id, lb)).toBe(play);
    }
    expect(setZoneRelease(play,'d2','p3','d6')).toBe(play);
  });
  it('reports the actual free linebacker after a coach redirects a release on a three-backer front', () => {
    const play = base();
    play.defense!.defenders.find(d => d.role === 'SAM')!.at.x = 5.7;
    const first = setZoneRelease(play,'d2','p4','d5');
    const done = setZoneRelease(first,'d3','p1','d7');
    const review = zoneReview(done)!;
    expect(review.jobs.p4.secondTarget).toBe('SAM');
    const free = review.issues.filter(i=>i.code==='run.unblocked-box-defender').flatMap(i=>i.defenderIds);
    expect(free).toEqual(['d6']);
    expect(review.warnings.join(' ')).not.toMatch(/SAM is in the box/);
  });
  it('refuses copied instructions when a changed front, partner or duplicate claim invalidates them', () => {
    for (const mutate of [
      (p: PlayDocV4) => { p.releases![0].partnerId = 'p2'; },
      (p: PlayDocV4) => { p.releases![0].defenderId = 'd1'; },
      (p: PlayDocV4) => { p.releases![0].linebackerId = 'd11'; },
      (p: PlayDocV4) => { p.releases!.push(p.releases![0]); },
      (p: PlayDocV4) => { p.defense!.defenders.find(d => d.id === 'd6')!.at.x = 8; },
    ]) {
      const play = called();
      mutate(play);
      expect(zoneReview(play)?.paused).toBe(true);
      expect(resolveRehearsal(play).jobs.p3).toBeUndefined();
      expect(resolveRehearsal(play).paths.p3).toBeUndefined();
    }
    const conflict = setBlock(called(), 'p4', 'pull-kick');
    expect(zoneReview(conflict)?.paused).toBe(true);
    expect(setZoneRelease(conflict, 'd2', 'p3', 'd6')).toBe(conflict);
  });
  it('keeps weak-side warnings and does not assign a free tackle', () => {
    const play = setZoneRelease(newZoneRehearsal('local-team','weak'),'d3','p3','d6');
    expect(play.releases).toHaveLength(1);
    for (const p of [play, flipPlay(play)]) {
      const review = zoneReview(p)!;
      expect(review.openJobs.p5.title).toBe('Unresolved block');
      expect(review.warnings.join(' ')).toContain('DT-S');
      expect(review.jobs.p3.secondTarget).toBe('MIKE');
    }
  });
  it('preserves the release on reordering, duplication, JSON reload and double mirror', () => {
    const play = both();
    const copy = duplicatePlayDocV4(JSON.parse(JSON.stringify(play)), 'ref', 'Next');
    copy.players.reverse();
    copy.defense!.defenders.reverse();
    copy.assignments.reverse();
    const model = resolveRehearsal(play);
    for (const doc of [copy, flipPlay(flipPlay(play))]) {
      expect(resolveRehearsal(doc).jobs).toEqual(model.jobs);
      expect(resolveRehearsal(doc).paths).toEqual(model.paths);
      expect(resolveRehearsal(doc).events).toEqual(model.events);
    }
    expect(zoneReview(flipPlay(play))!.jobs.p3.title).toContain('LG');
  });
  it.each(['p3','p4'])('animates %s off the double team around the down defender, preserving the exchange', player => {
    const play = setZoneRelease(both(),'d2',player,'d6');
    const model = resolveRehearsal(play), mirror = resolveRehearsal(flipPlay(play)), original = resolveRehearsal(base());
    const hold = player === 'p3' ? 'p4' : 'p3';
    expect(model.events.find(e => e.label === 'Climb')?.detail).toContain('MIKE');
    expect(model.sample(.6).positions[player]).toEqual(original.sample(.6).positions[player]);
    expect(model.sample(1.7).positions[hold]).toEqual(original.sample(.6).positions[hold]);
    expect(model.sample(1.7).positions[player].y).toBeGreaterThan(3.5);
    expect(model.sample(1.7).positions[player].x).toBeCloseTo(1.5);
    let closest = Infinity, fastest = 0;
    for (let i=60; i<=170; i++) {
      const t = i/100;
      const current = model.sample(t), reflected = mirror.sample(t);
      const at = current.positions[player], next = model.sample(t+.01).positions[player];
      expect(reflected.positions[player].x).toBeCloseTo(-at.x);
      expect(reflected.positions[player].y).toBeCloseTo(at.y);
      expect(current.ball).toEqual(original.sample(t).ball);
      expect(current.carrier).toEqual(original.sample(t).carrier);
      fastest = Math.max(fastest, Math.hypot(next.x-at.x,next.y-at.y)*100);
      closest = Math.min(closest,...play.defense!.defenders.map(d=>Math.hypot(d.at.x-at.x,d.at.y-at.y)));
    }
    expect(closest).toBeGreaterThan(.79);
    expect(fastest).toBeLessThan(7);
  });
  it.each([false,true])('releases the DL before fitting the linebacker, fit %s', fit => {
    const play = both(), model = resolveRehearsal(play);
    const marks = (t: number) => teachingMotion(play,model,t,fit).contacts.filter(c=>c.offenseId==='p3').map(c=>c.defenseId);
    expect(marks(.6)).toEqual(['d2']);
    expect(marks(1.3)).not.toContain('d2');
    expect(marks(1.7)).toEqual(['d6']);
    expect(teachingMotion(play,model,1.7,fit).contacts.some(c=>c.defenseId==='d2'&&c.offenseId==='p4')).toBe(true);
  });
});
