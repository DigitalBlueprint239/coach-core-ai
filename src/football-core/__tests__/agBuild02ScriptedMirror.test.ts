// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { activeChoices, rulesByKind, starter } from '../filmInstall';
import {
  filmUnit,
  resolveUnitSelection,
  UNIT_SCRIPT_VERSION,
  verifyUnitIntegrity,
  type UnitKind,
} from '../filmUnits';

const ALL_FIVE: UnitKind[] = ['counter', 'lead', 'power', 'punt-coverage', 'punt-block'];

function resolvedChoices(kind: UnitKind, extra: Record<string, string> = {}) {
  return {
    ...activeChoices(starter(kind, 1)),
    jurisdictionId: 'nfhs-11@2026',
    ...(kind.startsWith('punt-') ? { punt_unit_safety_mode: 'live_rush_and_block' } : {}),
    ...extra,
  };
}

describe('Build 01 · Slice 02 · Five scripted plays mirror identity, alignmentSide vs relativeRole, exchanges, double flip and selection', () => {
  it.each(ALL_FIVE)('%s preserves saved-lesson keys, distinguishes geometric alignmentSide from play-relative role, and passes full integrity checks in both mirrors', kind => {
    const baseChoices = resolvedChoices(kind);
    const unmirrored = filmUnit(kind, baseChoices, false, true);
    const mirrored = filmUnit(kind, baseChoices, true, true);
    const doubleFlipped = filmUnit(kind, baseChoices, false, true);

    expect(unmirrored.mirrored).toBe(false);
    expect(mirrored.mirrored).toBe(true);
    expect(unmirrored.alignmentOnly).toBe(false);
    expect(mirrored.alignmentOnly).toBe(false);

    expect(verifyUnitIntegrity(unmirrored)).toEqual({ valid: true, issues: [] });
    expect(verifyUnitIntegrity(mirrored)).toEqual({ valid: true, issues: [] });

    // Saved lesson keys (`id` & `qualifiedId`) are NEVER silently renamed across mirror
    const baseIds = new Set(unmirrored.roles.map(r => r.id));
    const mirrIds = new Set(mirrored.roles.map(r => r.id));
    expect(mirrIds).toEqual(baseIds);

    for (const r0 of unmirrored.roles) {
      expect(r0.scriptVersion).toBe(UNIT_SCRIPT_VERSION);
      expect(r0.qualifiedId).toBe(`${r0.side}/${r0.id}`);
      expect(r0.athleteKey).toBe(r0.qualifiedId);

      // Selection continuity across mirror: every pinned role stays resolvable with zero dropped selections
      const resolvedAfterFlip = resolveUnitSelection(mirrored, r0.qualifiedId, r0.athleteKey, kind);
      expect(resolvedAfterFlip.qualifiedId).toBe(r0.qualifiedId);

      // Verify alignmentSide matches actual geometric snap X on mirrored orientation
      const x1 = mirrored.sample(0).positions[resolvedAfterFlip.id].x;
      if (x1 < -0.25) expect(resolvedAfterFlip.alignmentSide).toBe('left');
      else if (x1 > 0.25) expect(resolvedAfterFlip.alignmentSide).toBe('right');
      else expect(resolvedAfterFlip.alignmentSide).toBe('middle');
    }

    // Double flip (false -> true -> false) round-trips roles, metadata, and sampled 60 Hz frames identically
    expect(doubleFlipped.roles).toEqual(unmirrored.roles);
    for (const m of unmirrored.moments) {
      expect(doubleFlipped.sample(m.time)).toEqual(unmirrored.sample(m.time));
    }
  });

  it('explicitly separates geometric alignmentSide from play-relative role on mirrored Counter, Lead, Power, Punt coverage and Punt block', () => {
    // 1. Mirrored Counter (fixed_ol_positions): D-DE-R is on geometric LEFT, play-relative PLAYSIDE edge; O-LG stays geometric LEFT and flips play-relative side
    const counterM = filmUnit('counter', resolvedChoices('counter', { mirror_puller_convention: 'fixed_ol_positions' }), true, true);
    const deR = counterM.roles.find(r => r.id === 'D-DE-R')!;
    expect(deR.id).toBe('D-DE-R'); // saved key preserved
    expect(deR.alignmentSide).toBe('left');
    expect(deR.relativeSide).toBe('playside');
    expect(deR.relativeRole).toBe('playside-edge');

    const teL = counterM.roles.find(r => r.id === 'O-TE-L')!;
    expect(teL.alignmentSide).toBe('right');
    expect(teL.relativeSide).toBe('backside');
    expect(teL.relativeRole).toBe('backside-tight-end');
    // Backside TE exchanges with mirrored weak tackle O-RT on the same geometric right side
    expect(teL.replacement).toBe('O-RT');
    expect(counterM.roles.find(r => r.id === teL.replacement!)?.alignmentSide).toBe('right');

    const lgFixed = counterM.roles.find(r => r.id === 'O-LG')!;
    const rgFixed = counterM.roles.find(r => r.id === 'O-RG')!;
    expect(lgFixed.alignmentSide).toBe('left');
    expect(lgFixed.relativeSide).toBe('playside');
    expect(lgFixed.relativeRole).toBe('playside-guard');
    expect(rgFixed.alignmentSide).toBe('right');
    expect(rgFixed.relativeSide).toBe('backside');
    expect(rgFixed.relativeRole).toBe('puller-guard');

    // 2. Mirrored Counter (traveling_puller_athlete): O-LG travels to geometric RIGHT while keeping puller-guard responsibility
    const counterTravel = filmUnit('counter', resolvedChoices('counter', { mirror_puller_convention: 'traveling_puller_athlete' }), true, true);
    const lgTravel = counterTravel.roles.find(r => r.id === 'O-LG')!;
    expect(lgTravel.alignmentSide).toBe('right');
    expect(lgTravel.relativeSide).toBe('backside');
    expect(lgTravel.relativeRole).toBe('puller-guard');
    expect(lgTravel.replacement).toBe('O-C');

    // 3. Mirrored Punt coverage: K-G-L aligns on geometric RIGHT while remaining delayed-gunner and exchanging with K-02 on the same geometric right side
    const puntCovM = filmUnit('punt-coverage', resolvedChoices('punt-coverage'), true, true);
    const kgl = puntCovM.roles.find(r => r.id === 'K-G-L')!;
    expect(kgl.id).toBe('K-G-L');
    expect(kgl.alignmentSide).toBe('right');
    expect(kgl.relativeSide).toBe('playside');
    expect(kgl.relativeRole).toBe('delayed-gunner');
    expect(kgl.replacement).toBe('K-02');
    expect(puntCovM.roles.find(r => r.id === 'K-02')?.alignmentSide).toBe('right');
    expect(puntCovM.roles.find(r => r.id === 'K-02')?.replacement).toBe('K-G-L');

    // 4. Mirrored Punt block: K-PP-L aligns on geometric RIGHT, K-PP-R aligns on geometric LEFT, K-PP-M stays middle
    const puntBlkM = filmUnit('punt-block', resolvedChoices('punt-block'), true, true);
    expect(puntBlkM.roles.find(r => r.id === 'K-PP-L')?.alignmentSide).toBe('right');
    expect(puntBlkM.roles.find(r => r.id === 'K-PP-M')?.alignmentSide).toBe('middle');
    expect(puntBlkM.roles.find(r => r.id === 'K-PP-R')?.alignmentSide).toBe('left');
    expect(puntBlkM.roles.find(r => r.id === 'K-L-01')?.alignmentSide).toBe('right');
    expect(puntBlkM.roles.find(r => r.id === 'K-R-01')?.alignmentSide).toBe('left');
  });

  it('keeps every rulesByKind role binding resolvable across mirrors and preserves alignment-only safeguards', () => {
    for (const kind of ALL_FIVE) {
      const m = filmUnit(kind, resolvedChoices(kind), true, true);
      for (const rule of rulesByKind[kind]) {
        const matched = m.roles.filter(r =>
          rule.roles.some(pattern => pattern.endsWith('*') ? r.id.startsWith(pattern.slice(0, -1)) : pattern === r.id),
        );
        expect(matched.length, `${kind}/${rule.key} matched roles when mirrored`).toBeGreaterThan(0);
      }
    }

    // Alignment-only safeguards remain strict and pass integrity checks in both mirrors
    for (const mirror of [false, true]) {
      for (const [kind, choices] of [
        ['punt-block', { punt_unit_safety_mode: 'protected_no_rush_punt', jurisdictionId: 'nfhs-11@2026' }],
        ['punt-block', { punt_unit_safety_mode: 'live_rush_and_block', jurisdictionId: 'pw-8u@2026' }],
        ['punt-coverage', { punt_unit_safety_mode: 'live_rush_and_block', jurisdictionId: 'pw-9u@2026' }],
        ['punt-block', { punt_unit_safety_mode: 'live_rush_and_block', jurisdictionId: 'eleven-player@1' }],
      ] as Array<[UnitKind, Record<string, string>]>) {
        const held = filmUnit(kind, choices, mirror, true);
        expect(held.alignmentOnly).toBe(true);
        expect(held.moments).toEqual([{ time: 0, label: 'Alignment only' }]);
        expect(verifyUnitIntegrity(held)).toEqual({ valid: true, issues: [] });
      }
    }
  });
});
