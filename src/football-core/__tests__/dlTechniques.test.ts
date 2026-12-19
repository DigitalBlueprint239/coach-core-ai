// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { setDefensiveCall } from '../defensiveCalls';
import { dlTechniques, techniqueGuide } from '../dlTechniques';
import { installPass } from '../passInstall';
import { createPlayDocV4, type PlayDocV4 } from '../playDocumentV4';
import { flipPlay, movePlayer, setOnLine, setAlignmentAxis, setBall, setDefense, setDefensiveFront, setRouteDepth } from '../playEditsV4';
import { newZoneRehearsal } from '../zoneRehearsal';

const base = (id: string) => setDefense(createPlayDocV4('techniques', SPREAD_FORMATIONS.find(f => f.id === id)!), 'cover-3');
const pass = installPass(base('doubles'), 'slant-flat');
const run = newZoneRehearsal('techniques');
const trey = base('trey-right');
const player = (play: PlayDocV4, role: string) => play.players.find(p => p.role === role)!;
const codes = (play: PlayDocV4) => dlTechniques(play).map(d => d.code);
function at(play: PlayDocV4, x: number): PlayDocV4 {
  const defense = play.defense!;
  const end = defense.defenders.find(d => d.role === 'DE-S')!;
  return { ...play, defense: { ...defense, defenders: [{ ...end, at: { x, y: 1.3 } }] } };
}

describe('Defensive line techniques describe the saved front', () => {
  const looks = {
    '43-over': ['5', '1', '3', '5'],
    'nickel-425': ['5', '1', '3', '5'],
    '34-base': ['4', '0', '4'],
    'youth-53': ['Edge', '3', '0', '3', 'Edge'],
    'goal-line-62': ['Edge', 'B', 'A', 'A', 'B', 'Edge'],
  };
  for (const [id, expected] of Object.entries(looks)) {
    it(id + ' keeps techs on the same defenders on both hashes and reverses their order on a flip', () => {
      for (const seed of [pass, run]) for (const hash of ['middle', 'left', 'right'] as const) {
        const play = setBall(setDefensiveFront(seed, id), hash);
        const before = JSON.stringify(play);
        const entries = dlTechniques(play);
        expect(entries.map(d => d.code)).toEqual(expected);
        expect(entries.every(d => d.id && d.description)).toBe(true);
        const mirror = dlTechniques(flipPlay(play));
        expect(mirror.map(d => [d.id, d.role, d.code, d.side])).toEqual(entries.reverse().map(d =>
          [d.id, d.role, d.code, d.side === 'middle' ? 'middle' : d.side === 'right' ? 'left' : 'right']));
        expect(JSON.stringify(play)).toBe(before);
      }
    });
  }
  it('uses the new blocker alignment after editing a guard without retagging on route edits', () => {
    const target = (play: PlayDocV4) => dlTechniques(play).find(d => d.role === 'DT-S');
    const guard = player(pass, 'RG');
    const changed = setAlignmentAxis(pass, guard.id, 'x', 3);
    expect(target(pass)).toMatchObject({ code: '3', description: 'Outside shoulder of right guard' });
    expect(target(changed)).toMatchObject({ code: '2', description: 'Head up on right guard' });
    const split = setAlignmentAxis(changed, guard.id, 'x', 3.5);
    expect(target(split)).toMatchObject({ code: '2i', description: 'Inside shoulder of right guard' });
    const edited = setRouteDepth(split, player(split, 'X').id, 8);
    expect(edited).not.toEqual(split);
    expect(target(edited)).toEqual(target(split));
    expect(target(flipPlay(edited))?.description).toBe('Inside shoulder of left guard');
  });
  it('never retags the line from a stunt path or counts blitzing linebackers', () => {
    const pressure = setDefensiveCall(run, 'double-fire+tex+opp-et');
    expect(pressure.defense?.packageId).toBe('double-fire+tex+opp-et');
    expect(codes(pressure)).toEqual(codes(run));
    expect(dlTechniques(pressure).map(d => d.role)).toEqual(['DE-W', 'NT', 'DT-S', 'DE-S']);
  });
  it('recognizes the center shade and the inside and outside shoulders on both sides', () => {
    for (const [offset, code] of [[0,'0'], [.5,'1'], [.9,'1'], [1.7,'2i'], [2.3,'2'], [2.9,'3'],
      [4,'4i'], [4.6,'4'], [5.6,'5'], [6.7,'Edge']] as const) {
      for (const sign of [-1, 1]) {
        const [d] = dlTechniques(at(pass, sign * offset));
        expect(d.code).toBe(code);
        expect(d.side).toBe(!offset ? 'middle' : sign < 0 ? 'left' : 'right');
        expect(d.gap).toBeUndefined();
        if (offset) expect(d.description.toLowerCase()).toContain(d.side);
      }
    }
  });
  it('reports space between blockers without guessing a shoulder or a gap responsibility', () => {
    for (const [x, gap] of [[1.15,'A'], [3.45,'B'], [5.75,'C']] as const) {
      const [d] = dlTechniques(at(trey, x));
      expect(d).toMatchObject({ gap, code: gap, ambiguous: true });
      expect(d.description).toContain('gap between');
    }
    const wide = setAlignmentAxis(pass, player(pass, 'RG').id, 'x', 3.5);
    expect(dlTechniques(at(wide, 1.5))[0]).toMatchObject({ gap: 'A', ambiguous: true });
  });
  it('uses an attached TE only on his actual side and separates the two naming conventions', () => {
    for (const [x, classic, sequential] of [[6.3,'7','6i'], [6.9,'6','6'], [7.5,'9','7'], [9,'Wide 9','Wide 9']] as const) {
      const play = at(trey, x);
      expect(dlTechniques(play)[0].code).toBe(classic);
      expect(dlTechniques(play, 'sequential')[0].code).toBe(sequential);
      expect(dlTechniques(flipPlay(play))[0]).toMatchObject({ code: classic, side: 'left' });
      expect(codes(at(trey, -x))).toEqual(['Edge']);
    }
    const off = setAlignmentAxis(trey, player(trey, 'TE').id, 'y', -2);
    expect(codes(at(off, 6.9))).toEqual(['Edge']);
    const split = setAlignmentAxis(trey, player(trey, 'TE').id, 'x', 12);
    expect(codes(at(split, 6.9))).toEqual(['Edge']);
  });
  it('anchors on the attached Y when the outside receiver is off, never on a slot or wing', () => {
    const y = player(pass, 'Y'), z = player(pass, 'Z');
    const off = setOnLine(movePlayer(pass, z.id, { x: z.at.x, y: -1.5 }), z.id, false);
    const attached = setOnLine(movePlayer(off, y.id, { x: 7, y: -0.5 }), y.id, true);
    const covered = setOnLine(movePlayer(pass, y.id, { x: 7, y: -0.5 }), y.id, true);
    const wing = setOnLine(movePlayer(off, y.id, { x: 7, y: -1.5 }), y.id, false);
    for (const x of [6.7, 7]) {
      expect(dlTechniques(at(attached, x))[0]).toMatchObject({code:'6', side:'right', description:'Head up on right attached Y'});
      expect(dlTechniques(flipPlay(at(attached, x)))[0]).toMatchObject({code:'6', side:'left'});
      for (const other of [pass, covered, wing]) expect(codes(at(other, x))).toEqual(['Edge']);
    }
    expect(codes(at(attached, 6.4))).toEqual(['7']);
    expect(codes(at(attached, 7.6))).toEqual(['9']);
    expect(codes(at(attached, 9))).toEqual(['Wide 9']);
    expect(codes(at(attached, -7))).toEqual(['Edge']);
  });
  it('avoids assigning a technique to off-ball defenders and refuses incomplete or duplicated landmarks', () => {
    expect(dlTechniques(setDefense(pass, null))).toEqual([]);
    const off = at(pass, 0);
    off.defense!.defenders[0].at.y = 3;
    expect(dlTechniques(off)).toEqual([]);
    for (const role of ['C', 'RG', 'LT']) {
      const p = player(pass, role);
      expect(dlTechniques({ ...pass, players: pass.players.filter(q => q !== p) })).toEqual([]);
      expect(dlTechniques({ ...pass, players: [...pass.players, { ...p, id: 'p99' }] })).toEqual([]);
    }
    expect(dlTechniques(setAlignmentAxis(pass, player(pass, 'LG').id, 'x', 0))).toEqual([]);
    const d = pass.defense!;
    expect(dlTechniques({ ...pass, defense: { ...d, defenders: [...d.defenders, d.defenders[0]] } })).toEqual([]);
  });
  it('keeps the guide unambiguous, including the optional next outside blocker', () => {
    const classic = techniqueGuide('classic');
    const sequential = techniqueGuide('sequential');
    expect(classic.map(t => t.code)).toEqual(['0','1','2i','2','3','4i','4','5','7','6','9','8','Wide 9']);
    expect(sequential.map(t => t.code)).toEqual(['0','1','2i','2','3','4i','4','5','6i','6','7','8i','8','9','Wide 9']);
    expect(classic.find(t => t.code === '7')?.description).toContain('Inside shoulder');
    expect(sequential.find(t => t.code === '7')?.description).toContain('Outside shoulder');
  });
});
