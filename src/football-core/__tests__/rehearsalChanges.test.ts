import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { createPlayDocV4, type PlayDocV4 } from '../playDocumentV4';
import { clearPlayer, movePlayer, setLabel, setMotion, setOnLine, setRoutePoints } from '../playEditsV4';
import { compareRevisions } from '../rehearsalChanges';
import { newZoneRehearsal } from '../zoneRehearsal';

const blank = () => createPlayDocV4('team-a', SPREAD_FORMATIONS[0]);
const next = (play: PlayDocV4) => ({ ...structuredClone(play), revision: play.revision + 1 });
const id = (p: PlayDocV4, role: string) => p.players.find(player => player.role === role)!.id;

describe('revision comparison by stable player id', () => {
  it('rejects a different team, same revision or a backwards comparison', () => {
    const play = blank();
    expect(() => compareRevisions(play, { ...next(play), teamId: 'team-b' })).toThrow();
    expect(() => compareRevisions(play, structuredClone(play))).toThrow();
    expect(() => compareRevisions(next(play), play)).toThrow();
  });

  it('ignores map key, player and assignment order including two jobs on the same player', () => {
    const play = blank();
    const x = id(play, 'X');
    const pin = setMotion(setRoutePoints(play, x, [{ x: 2, y: 3 }]), x, 'jet');
    const later = next(pin);
    later.players.reverse();
    later.assignments.reverse();
    later.assignments = later.assignments.map(a => a.kind === 'route'
      ? { points: a.points.map(p => ({ y: p.y, x: p.x })), playerId: a.playerId, kind: a.kind }
      : a);
    expect(compareRevisions(pin, later)).toEqual({ team: [], roles: [] });
  });

  it('detects a hand-edited path when the assignment name and endpoint stay identical', () => {
    const play = blank();
    const x = id(play, 'X');
    const pin = setRoutePoints(play, x, [{ x: 0, y: 4 }, { x: 5, y: 6 }]);
    const later = setRoutePoints(next(pin), x, [{ x: 0, y: 5 }, { x: 5, y: 6 }]);
    expect(compareRevisions(pin, later)).toEqual({
      team: [], roles: [{ id: x, name: 'X', changes: ['Assignment detail changed'], before: 'Custom route', after: 'Custom route' }],
    });
  });

  it('separates team changes from position changes and preserves both inputs', () => {
    const pin = blank();
    const x = id(pin, 'X');
    const later = setOnLine(setLabel(movePlayer(next(pin), x, { x: -18, y: -1.5 }), x, 'Ace'), x, false);
    later.notes = 'Review splits';
    later.ball.hash = 'left';
    later.read = [{ focus: 'One', text: 'Check the leverage.' }];
    const originals = structuredClone([pin, later]);
    expect(compareRevisions(pin, later)).toEqual({
      team: ['Ball spot', 'Read order', 'Coaching notes'],
      roles: [{ id: x, name: 'Ace', changes: ['X → Ace', '1 yd right', '0.7 yd back', 'Now off the line'],
        before: 'No assignment', after: 'No assignment' }],
    });
    expect([pin, later]).toEqual(originals);
  });

  it('never reuses a removed player’s assignment when the replacement has the same role', () => {
    const play = blank();
    const x = id(play, 'X');
    const pin = setRoutePoints(play, x, [{ x: 0, y: 5 }]);
    const later = clearPlayer(next(pin), x);
    const replacement = 'p' + ++later.playerSeq;
    later.players.find(p => p.id === x)!.id = replacement;
    expect(compareRevisions(pin, later).roles).toEqual([
      { id: x, name: 'X', changes: ['Removed'], before: 'Custom route', after: 'Off the sheet' },
      { id: replacement, name: 'X', changes: ['Added'], before: 'Off the sheet', after: 'No assignment' },
    ]);
  });

  it('flags a changed target projection when the linked run no longer has a valid exchange', () => {
    const pin = newZoneRehearsal('team-a');
    const later = clearPlayer(next(pin), id(pin, 'RB'));
    const { roles } = compareRevisions(pin, later);
    expect(roles.find(r => r.id === id(pin, 'C'))?.changes).toContain('Target DT-S → unresolved');
    expect(roles.find(r => r.id === id(pin, 'RB'))).toMatchObject({ before: 'Run to the strong side, guard outside hip', after: 'No assignment' });
    expect(roles.some(r => r.name === 'X')).toBe(false);
  });

  it('shows the loss of an exchange without repeating a stale QB instruction', () => {
    const pin = newZoneRehearsal('team-a');
    const later = clearPlayer(next(pin), id(pin, 'RB'));
    const qb = compareRevisions(pin, later).roles.find(row => row.id === id(pin, 'QB'))!;
    expect(qb.before).toContain('Give to RB');
    expect(qb.after).not.toMatch(/hand the ball|give to RB/i);
    expect(qb.after).toMatch(/review/i);
  });

  it('detects a changed unsynced read but never exposes it as player guidance', () => {
    const pin = blank();
    const later = next(pin);
    later.assignments.push({ kind: 'read', playerId: id(pin, 'QB'), key: 'Stale route', rule: 'Look for the hitch' });
    const change = compareRevisions(pin, later);
    expect(change.roles[0].after).toMatch(/review/i);
    expect(JSON.stringify(change)).not.toMatch(/hitch|Stale route/);
  });
});
