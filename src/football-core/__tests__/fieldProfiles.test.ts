import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { alignDefense, resolveZoneDrop } from '../defense';
import { createPlayDocV4, FIELD_PROFILES, formationOf, validatePlayDocV4 } from '../playDocumentV4';
import { flipPlay, setBall, setDefense } from '../playEditsV4';
import { installPass, installedRead, passOptions } from '../passInstall';

const base = () => createPlayDocV4('demo', SPREAD_FORMATIONS.find(f => f.id === 'doubles')!, 'Quick game');

describe('V4 active field', () => {
  it.each(['left', 'middle', 'right'] as const)('T-11 Slant Flat on the %s hash mirrors or names the blocked landmark', hash => {
    const play = setBall(base(), hash);
    const before = structuredClone(play);
    for (const rep of [play, flipPlay(play)]) {
      const { choices, findings } = passOptions(rep);
      const available = choices.some(o => o.call.id === 'slant-flat');
      expect(available).toBe(hash === 'middle');
      if (!available) {
        expect(installPass(rep, 'slant-flat')).toBe(rep);
        const finding = findings?.find(f => f.callId === 'slant-flat');
        expect(finding).toMatchObject({ gate: 'G-geometry', hash: rep.ball.hash, landmark: 'sideline-buffer' });
        expect(finding?.message).toContain(rep.ball.hash + ' hash');
        expect(finding?.message).toContain('sideline');
      }
    }
    expect(play).toEqual(before);
  });

  it.each([6.17, 8.89])('T-12 Cover 2 and inside-hash-2 at 10 yards use %s from center', hashFromCenterYd => {
    const field = { ...FIELD_PROFILES['hs-11@1'], hashFromCenterYd };
    const look = alignDefense('cover-2', formationOf(base()), field);
    for (const role of ['SS', 'FS']) {
      const side = role === 'SS' ? 'right' : 'left';
      const sign = side === 'right' ? 1 : -1;
      expect(look.find(d => d.role === role)?.at).toEqual({ x: sign * hashFromCenterYd, y: 12 });
      expect(resolveZoneDrop(field, 'inside-hash-2', 10, side)).toEqual({ x: sign * (hashFromCenterYd - 2), y: 10 });
      expect(resolveZoneDrop(field, 'inside-hash-2', 10, side, side)?.x).toBeCloseTo(-2 * sign);
    }
  });

  it('T-12 preserves the stored v1 look until the coach explicitly reapplies it', () => {
    const original = setDefense(base(), 'cover-2');
    original.defense!.alignedBy = 'cc-align@1';
    original.defense!.defenders.find(d => d.role === 'SS')!.at.x = 8.9;
    const saved = JSON.parse(JSON.stringify(original));
    expect(validatePlayDocV4(saved)).toEqual([]);
    const updated = setDefense(saved, 'cover-2');
    expect(updated.defense?.alignedBy).toBe('cc-align@2');
    expect(updated.defense?.defenders.find(d => d.role === 'SS')?.at.x).toBe(8.89);
    expect(saved).toEqual(original);
  });

  it('T-12 editor and installed read resolve the same non-default field', () => {
    const play = { ...base(), fieldProfileId: 'ncaa-11@1' };
    const rep = setDefense(installPass(play, 'slant-flat'), 'cover-2');
    expect(rep.defense?.defenders.find(d => d.role === 'SS')?.at.x).toBe(FIELD_PROFILES[play.fieldProfileId].hashFromCenterYd);
    expect(installedRead(rep)).toBeDefined();
    expect(installedRead({ ...rep, fieldProfileId: 'hs-11@1' })).toBeUndefined();
  });
});
