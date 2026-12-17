import { checkPlayV4, inspectPlayV4, confirmProgression } from '../checksV4';
import { PASS_CONCEPTS } from '../content/concepts.pass';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { assignRoute, flipPlay, playFromConceptV4, setBall, setBlock, setDefense, setLabel, setRoutePoints, movePlayer } from '../playEditsV4';
import { validatePlayDocV4 } from '../playDocumentV4';
import { newZoneRehearsal, resolveRehearsal } from '../zoneRehearsal';

const smash = (id = 'doubles') => playFromConceptV4('demo', PASS_CONCEPTS.find(c => c.id === 'smash')!,
  SPREAD_FORMATIONS.find(f => f.id === id)!).play;
const fourGo = () => ['p8','p9','p10','p11'].reduce((play, id) => assignRoute(play, id, 'go'), smash());

describe('instruction integrity from the current document', () => {
  it('invalidates reattached steps after unrelated routes, alignments, coverage and protection edits', () => {
    const p = confirmProgression(fourGo(), ['p9']);
    for (const edit of [assignRoute(p, 'p10', 'dig'), movePlayer(p, 'p9', {x:-11,y:-2}),
      setDefense(p, 'cover-2'), setBlock(p, 'p2', 'base')]) {
      expect(inspectPlayV4({...edit,read:p.read}).qb.kind).toBe('review');
    }
    const shuffled = {...p, assignments: p.assignments.slice().reverse(), players: p.players.slice().reverse()};
    expect(inspectPlayV4(flipPlay(shuffled)).qb.kind).toBe('coach');
  });
  it('cannot confirm a wrong-way route template or a quarterback who is blocking', () => {
    const crossed = movePlayer(smash(), 'p9', {x:9, y:-2});
    expect(inspectPlayV4(crossed).qb.options).toEqual([]);
    expect(resolveRehearsal(crossed).jobs.p9.title).toMatch(/check route/i);
    const blocked = setBlock(fourGo(), 'p6', 'pull-kick');
    expect(confirmProgression(blocked, ['p8'])).toBe(blocked);
  });
  it('recognizes both sides of Doubles Smash and requires post-snap confirmation', () => {
    const play = setDefense(smash(), 'cover-2');
    for (const [p, pair] of [[play, 'X / H'], [flipPlay(play), 'Z / Y']] as const) {
      const { qb } = inspectPlayV4(p);
      expect(qb.kind).toBe('smash');
      expect(qb.lines.join(' ')).toContain('Left ' + pair);
      expect(qb.lines.join(' ')).toMatch(/safety/i);
    }
    expect(inspectPlayV4(smash()).qb.kind).toBe('smash');
    expect(inspectPlayV4(setDefense(smash(), 'cover-3')).qb.kind).toBe('review');
    play.defense!.defenders.find(d => d.role === 'SS')!.at.y = 4;
    expect(inspectPlayV4(play).qb.kind).toBe('review');
  });
  it('catches stale, migrated and incomplete reads even without an edit event', () => {
    const altered = smash();
    const first = altered.assignments.find(a => a.kind === 'route')!;
    first.points[0].y += 1;
    const swapped = smash();
    [swapped.players[7].at.x, swapped.players[8].at.x] = [swapped.players[8].at.x, swapped.players[7].at.x];
    const forged = smash();
    forged.read[0].text = 'unsafe cue';
    for (const p of [altered, swapped, forged, smash('trips-right'), {...fourGo(), read: smash().read}]) {
      expect(checkPlayV4(p).map(f => f.code)).toContain('qb.review');
      expect(inspectPlayV4(p).qb.lines).toEqual([]);
    }
  });
  it('supports a custom ordered progression bound to receiver IDs, never a guessed Four Verticals read', () => {
    const draft = fourGo();
    const reviewed = confirmProgression(draft, ['p10','p9']);
    expect(validatePlayDocV4(reviewed)).toEqual([]);
    for (const p of [reviewed, setLabel(flipPlay(reviewed), 'p9', 'Blue')]) {
      const {qb} = inspectPlayV4(JSON.parse(JSON.stringify(p)));
      expect(qb.kind).toBe('coach');
      expect(qb.lines.join(' ')).toMatch(/Y · Go.*H · Go/);
      expect(qb.lines.join(' ')).not.toMatch(/hitch|corner|seam/i);
    }
    for (const ids of [[], ['p8','p8'], ['p1'], ['p99']]) expect(confirmProgression(draft,ids)).toBe(draft);
    const edited = setRoutePoints(reviewed, 'p9', [{x:1,y:8}]);
    expect(inspectPlayV4({...edited, read: reviewed.read}).qb.kind).toBe('review');
    expect(inspectPlayV4(setBall(reviewed, 'left')).qb.kind).toBe('review');
    expect(confirmProgression(setBall(draft, 'left'), ['p9'])).toEqual(setBall(draft, 'left'));
  });
  it('reports the free interior defender without inventing a block in either direction', () => {
    const weak = newZoneRehearsal('demo','weak');
    for (const [p, tackle] of [[weak,'RT'], [flipPlay(weak),'LT']] as const) {
      const text = checkPlayV4(p).map(f => f.message).join(' ');
      expect(text).toContain('DT-S');
      expect(text).toContain(tackle);
      expect(inspectPlayV4(p).qb.kind).toBe('none');
    }
  });
  it('requires fresh confirmation on a new defensive look or changed ball spot', () => {
    const reviewed = confirmProgression(fourGo(), ['p9', 'p11']);
    const changedLook = setDefense(reviewed, 'cover-3');
    expect(inspectPlayV4(changedLook).qb.kind).toBe('review');
    const renewed = confirmProgression(changedLook, ['p11']);
    expect(inspectPlayV4(renewed).qb.kind).toBe('coach');
    expect(inspectPlayV4(setDefense(renewed, null)).qb.kind).toBe('review');
    expect(setBall(reviewed, 'right').read).toEqual([]);
    expect(setBall(reviewed, 'middle').read).toEqual(reviewed.read);
    expect(inspectPlayV4(flipPlay(reviewed)).qb.kind).toBe('coach');
  });
  it('excludes ambiguous and unsupported jobs from selectable targets', () => {
    const unrelated = fourGo();
    unrelated.assignments.push({kind:'read', playerId:'p7', key:'OLD', rule:'Hidden'});
    expect(inspectPlayV4(unrelated).qb.options).toEqual([]);
    const bad = assignRoute(fourGo(), 'p6', 'go');
    expect(inspectPlayV4(bad).qb.options).toEqual([]);
    const changed = fourGo();
    const first = changed.assignments.find(a => a.kind === 'route')!;
    first.points[0].y = 0;
    expect(inspectPlayV4(changed).qb.options).toEqual([]);
  });
});
