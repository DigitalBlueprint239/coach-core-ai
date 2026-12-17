import { checkPlayV4 } from '../checksV4';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { createPlayDocV4, resolveGeometry, type PlayDocV4 } from '../playDocumentV4';
import { assignRoute, flipPlay, movePlayer, setDefense, setOnLine, setRoutePoints } from '../playEditsV4';
import { ROUTES } from '../routes';
import type { OffenseRole, RouteId } from '../types';

const doubles = () => createPlayDocV4('demo', SPREAD_FORMATIONS.find(f => f.id === 'doubles')!);
const player = (play: PlayDocV4, role: OffenseRole) => play.players.find(p => p.role === role)!;
const findings = (play: PlayDocV4, code: string) => checkPlayV4(play).filter(f => f.code === code);

describe('V4 alignment and eligibility', () => {
  it('keeps all original spread alignments inside their declared line bands', () => {
    for (const formation of SPREAD_FORMATIONS) {
      const play = createPlayDocV4('demo', formation);
      expect(checkPlayV4(play).filter(f => f.code.startsWith('formation.'))).toEqual([]);
    }
  });

  it.each([4, -5])('FB-003 flags an on-line X at y = %i even with seven line flags', y => {
    const play = doubles();
    const x = player(play, 'X');
    const moved = movePlayer(play, x.id, { x: x.at.x, y });
    expect(findings(moved, 'formation.alignment')).toMatchObject([{
      severity: 'error', provisional: true, playerIds: [x.id], message: expect.stringContaining('X'),
    }]);
    expect(findings(moved, 'formation.illegal')).toEqual([]);
  });

  it('detects an off-line player drawn on the line and tackles or guards moved across the center', () => {
    const play = doubles();
    const h = player(play, 'H');
    const rt = player(play, 'RT');
    expect(findings(movePlayer(play, h.id, { x: h.at.x, y: 0 }), 'formation.alignment')[0]?.playerIds).toEqual([h.id]);
    const moved = movePlayer(play, rt.id, { x: -3, y: -0.5 });
    expect(findings(moved, 'formation.line-order')[0]?.playerIds).toContain(rt.id);
  });

  it('flags a covered X and asks for review if two receivers are tied for the end', () => {
    const play = doubles();
    const x = player(play, 'X');
    const h = player(play, 'H');
    const routed = assignRoute(setOnLine(play, h.id, true), x.id, 'go');
    const covered = movePlayer(routed, h.id, { x: x.at.x - 1, y: -0.5 });
    expect(findings(covered, 'eligibility.ineligible-receiver')[0]?.playerIds).toEqual([x.id]);
    const tied = movePlayer(routed, h.id, { x: x.at.x, y: -0.5 });
    expect(findings(tied, 'eligibility.undetermined')).toMatchObject([{ severity: 'error', playerIds: [x.id] }]);
  });

  it('a covered player with a route behind the line still needs eligibility review', () => {
    const play = doubles();
    const guard = player(play, 'LG');
    const screen = setRoutePoints(play, guard.id, [{ x: -3, y: -1 }]);
    expect(findings(screen, 'eligibility.ineligible-receiver')[0]?.playerIds).toEqual([guard.id]);
  });
});

describe('FB-008 field width from each hash', () => {
  const matrix = (['left', 'middle', 'right'] as const)
    .flatMap(hash => [false, true].map(mirrored => ({ hash, mirrored })));
  it.each(matrix)('$hash hash with mirror = $mirrored checks both sides and preserves the drawing', ({ hash, mirrored }) => {
    const base = setDefense(doubles(), 'cover-2');
    const play = { ...(mirrored ? flipPlay(base) : base), ball: { hash } };
    const before = JSON.stringify(play);
    const offense = findings(play, 'field.player-out-of-bounds');
    const defense = findings(play, 'field.defender-out-of-bounds');
    if (hash === 'middle') {
      expect(offense).toEqual([]);
      expect(defense).toEqual([]);
    } else {
      const x = hash === 'left' ? -19 : 19;
      const cb = play.defense!.defenders.find(p => p.at.x === Math.sign(x) * 20)!;
      expect(offense.map(f => f.playerIds)).toEqual([[play.players.find(p => p.at.x === x)!.id]]);
      expect(defense).toMatchObject([{
        severity: 'error', defenderIds: [cb.id], playerIds: [], message: expect.stringContaining(cb.role),
      }]);
    }
    expect(JSON.stringify(play)).toEqual(before);
    expect(resolveGeometry(flipPlay(flipPlay(play)))).toEqual(resolveGeometry(play));
  });
});

describe('FB-006 stored route depth', () => {
  it.each([2, undefined])('flags a two-yard Corner with a backward stem even if depth is %s', depth => {
    const play = doubles();
    const h = player(play, 'H');
    play.assignments = [{
      playerId: h.id, kind: 'route', points: [{ x: 0, y: -3 }, { x: -6, y: 2 }],
      template: { routeId: 'corner', side: 'left', interpretation: 'cc-routes@2', depth },
    }];
    const before = resolveGeometry(play);
    expect(findings(play, 'route.invalid-depth')).toMatchObject([{
      severity: 'error', playerIds: [h.id], message: expect.stringContaining('Corner'),
    }]);
    expect(resolveGeometry(play)).toEqual(before);
  });

  it('respects an intentional Swing release, custom paths and every default template', () => {
    const play = doubles();
    const h = player(play, 'H');
    for (const route of Object.keys(ROUTES) as RouteId[]) {
      expect(findings(assignRoute(play, h.id, route), 'route.invalid-depth')).toEqual([]);
    }
    const custom = setRoutePoints(play, h.id, [{ x: 1, y: -2 }, { x: 3, y: 0 }]);
    expect(findings(custom, 'route.invalid-depth')).toEqual([]);
  });
});
