// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { activeChoices, starter, withFilmChoices } from '../filmInstall';
import { filmUnit } from '../filmUnits';
import { zoneInstallProjection } from '../filmZone';
import { puntRushPermission, resolveJurisdiction } from '../jurisdiction';
import { resolveLivePlay } from '../livePlay';
import { passDecision } from '../passDecision';
import { installPass } from '../passInstall';
import { withPerimeter } from '../perimeter';
import { createPlayDocV4, type PlayDocV4 } from '../playDocumentV4';
import { flipPlay, setBall, setDefense } from '../playEditsV4';
import { applyProtection } from '../protection';
import { projectSlantPolicy } from '../slantPolicy';
import type { CoverageId } from '../types';
import { newZoneRehearsal, resolveRehearsal, setZoneRelease, zoneReview } from '../zoneRehearsal';

const doubles = SPREAD_FORMATIONS.find(f => f.id === 'doubles')!;
const makeSF = (cov: CoverageId, hash: PlayDocV4['ball']['hash'], mirror: boolean) => {
  let p = applyProtection(
    installPass(setDefense(setBall(createPlayDocV4('ag-day1', doubles), hash), cov), 'slant-flat'),
    { kind: 'half-slide', side: 'right' },
  );
  if (mirror) p = flipPlay(p);
  return p;
};

describe('Day 1 · Slant Flat 216-case matrix (3 hashes × 2 mirrors × Cover 1–4 × 9 setups)', () => {
  const setups: Array<{ name: string; choices: Record<string, string>; expectedTwoHigh: 'Y' | 'X' | 'H' | 'RB' | 'HOLD' }> = [
    { name: 'youth_simple_flat', choices: activeChoices(starter('slant-flat', 0)), expectedTwoHigh: 'Y' },
    { name: 'college_spread_reset_plain', choices: activeChoices(starter('slant-flat', 1)), expectedTwoHigh: 'X' },
    { name: 'pro_style_lion', choices: activeChoices(starter('slant-flat', 2)), expectedTwoHigh: 'H' },
    {
      name: 'pro_style_dragon_lion_reset_opposite',
      choices: { ...activeChoices(starter('slant-flat', 2)), sf_mfo_and_inside_help_rule: 'reset_backside_slant_flat' },
      expectedTwoHigh: 'H',
    },
    {
      name: 'six_man_reset_plain',
      choices: { ...activeChoices(starter('slant-flat', 0)), sf_mfo_and_inside_help_rule: 'reset_backside_slant_flat' },
      expectedTwoHigh: 'X',
    },
    {
      name: 'six_man_checkdown_rb',
      choices: { ...activeChoices(starter('slant-flat', 0)), sf_mfo_and_inside_help_rule: 'checkdown_to_rb' },
      expectedTwoHigh: 'RB',
    },
    {
      name: 'five_man_checkdown_rb',
      choices: { ...activeChoices(starter('slant-flat', 1)), sf_mfo_and_inside_help_rule: 'checkdown_to_rb' },
      expectedTwoHigh: 'RB',
    },
    {
      name: 'full_slide_work_flat',
      choices: { ...activeChoices(starter('slant-flat', 0)), sf_protection_package: 'full_slide_no_rb_checkdown' },
      expectedTwoHigh: 'Y',
    },
    {
      name: 'full_slide_intentional_hold',
      choices: {
        ...activeChoices(starter('slant-flat', 0)),
        sf_protection_package: 'full_slide_no_rb_checkdown',
        sf_mfo_and_inside_help_rule: 'throwaway_protect_ball',
      },
      expectedTwoHigh: 'HOLD',
    },
  ];

  it('evaluates all 216 cases deterministically without skipping Dragon/Lion opposite-side reset', () => {
    let total = 0;
    let dragonLionResetResolved = 0;
    let intentionalHolds = 0;
    let frontsideSingleHigh = 0;

    for (const setup of setups) {
      for (const hash of ['left', 'middle', 'right'] as const) {
        for (const mirror of [false, true]) {
          for (const cov of ['cover-1', 'cover-2', 'cover-3', 'cover-4'] as const) {
            total++;
            const p = projectSlantPolicy(withFilmChoices(makeSF(cov, hash, mirror), setup.choices));
            const live = resolveLivePlay(p);
            const tag = `${setup.name}/${hash}/m=${mirror}/${cov}`;
            if (cov === 'cover-1' || cov === 'cover-3') {
              // Ordinary frontside throws stay intact
              expect(live.finish, tag).toBeDefined();
              expect(p.players.find(pl => pl.id === live.finish!.targetId)?.role, tag).toBe('Z');
              frontsideSingleHigh++;
            } else if (setup.expectedTwoHigh === 'HOLD') {
              // Intentional hold stays held
              expect(live.finish, tag).toBeUndefined();
              expect(live.pass?.heldReason, tag).toMatch(/Protect the ball/);
              intentionalHolds++;
            } else {
              expect(live.finish, tag).toBeDefined();
              // WILL sits between the QB and the continuing X on these two
              // hashes. H is the next open option on the installed reset.
              const xClosed = setup.expectedTwoHigh === 'X' && cov === 'cover-4' && hash !== 'left';
              expect(p.players.find(pl => pl.id === live.finish!.targetId)?.role, tag).toBe(xClosed ? 'H' : setup.expectedTwoHigh);
              if (setup.name === 'pro_style_dragon_lion_reset_opposite') {
                expect(live.finish!.reason, tag).toContain('weak Lion pair');
                dragonLionResetResolved++;
              }
            }
          }
        }
      }
    }

    expect(total).toBe(216);
    expect(frontsideSingleHigh).toBe(108);
    expect(intentionalHolds).toBe(12);
    expect(dragonLionResetResolved).toBe(12);
  });

  it('never forces a throw on Dragon/Lion opposite-side reset when both weak Lion windows are covered', () => {
    const p = projectSlantPolicy(withFilmChoices(makeSF('cover-2', 'middle', false), {
      ...activeChoices(starter('slant-flat', 2)),
      sf_mfo_and_inside_help_rule: 'reset_backside_slant_flat',
    }));
    const base = resolveRehearsal(p);
    let held = '';
    const decision = passDecision(p, {
      ...base,
      liveMotion(t) {
        const m = base.pass!.motion(t, base.sample(t).positions, base.sample(t).headings);
        // Move CB-W and WILL directly into the weak Lion H/X windows so neither is open.
        const h = p.players.find(pl => pl.role === 'H')!;
        const x = p.players.find(pl => pl.role === 'X')!;
        const cbw = p.defense!.defenders.find(d => d.role === 'CB-W')!;
        const will = p.defense!.defenders.find(d => d.role === 'WILL')!;
        const pos = base.sample(t).positions;
        return {
          ...m,
          defense: { ...m.defense, [will.id]: { ...pos[h.id] }, [cbw.id]: { ...pos[x.id] } },
        };
      },
    }, reason => { held = reason; });
    expect(decision).toBeUndefined();
    expect(held).toMatch(/No clear staff outlet/);
  });
});

describe('Day 1 · Competition punt restrictions (Pop Warner 2026–27 Part V Rule 1 §3 A.2 & unknown permission)', () => {
  const baseLive = {
    punt_unit_safety_mode: 'live_rush_and_block',
    punt_protection_overload_rule: 'shield_red_black_mirror',
    punt_coverage_contain_model: 'arrival_2nd_man_outside_stop',
    punt_arrival_tie_break: 'outside_leverage_takes_contain',
  };

  it.each(['pw-8u@2026', 'pw-9u@2026'] as const)('protects %s on BOTH punt-coverage and punt-block including a live override', profileId => {
    const profile = resolveJurisdiction(profileId);
    expect(profile.kicking).toEqual({ kickoffs: false, puntRush: false });
    expect(profile.verification.evidence.some(e => e.locator?.includes('Part V Rule 1 §3 A.2'))).toBe(true);

    const perm = puntRushPermission(profileId);
    expect(perm.status).toBe('prohibited');
    if (perm.status === 'prohibited') {
      expect(perm.season).toBe('2026–27');
      expect(perm.format).toMatch(/11-man tackle/i);
      expect(perm.locator).toContain('Part V Rule 1 §3 A.2');
    }

    // Live rush override is blocked on BOTH kicking (punt-coverage) and receiving (punt-block) units
    for (const kind of ['punt-coverage', 'punt-block'] as const) {
      const held = filmUnit(kind, { ...baseLive, jurisdictionId: profileId }, false, true);
      expect(held.moments).toEqual([{ time: 0, label: 'Alignment only' }]);
      expect(held.roles.every(r => r.job === 'Alignment only')).toBe(true);
      expect(held.warnings[0]).toMatch(/Competition restriction.*Part V Rule 1 §3 A\.2/);
      expect(held.sample(0)).toEqual(held.sample(held.duration));
    }

    // Protected no-rush punt: punt-block stays Alignment only, punt-coverage runs safely with zero rush
    const protectedBlock = filmUnit('punt-block', { ...baseLive, punt_unit_safety_mode: 'protected_no_rush_punt', jurisdictionId: profileId }, false, true);
    expect(protectedBlock.moments).toEqual([{ time: 0, label: 'Alignment only' }]);
    const protectedCov = filmUnit('punt-coverage', { ...baseLive, punt_unit_safety_mode: 'protected_no_rush_punt', jurisdictionId: profileId }, false, true);
    expect(protectedCov.moments.length).toBeGreaterThan(1);
    expect(protectedCov.warnings).toEqual([]);
    // Gunners do not cross LOS before kick in protected no-rush mode
    expect(protectedCov.sample(2.08).positions['K-G-L'].y).toBeCloseTo(-0.35);
    expect(protectedCov.sample(2.08).positions['K-G-R'].y).toBeCloseTo(-0.35);
  });

  it('enforces team restriction on the generic stock path (eleven-player@1) and holds unknown permissions', () => {
    // Generic stock path with Pop Warner 8U/9U team restriction
    for (const teamId of ['pw-8u@2026', 'pw-9u@2026'] as const) {
      const perm = puntRushPermission('eleven-player@1', teamId);
      expect(perm.status).toBe('prohibited');
      for (const kind of ['punt-coverage', 'punt-block'] as const) {
        const held = filmUnit(kind, { ...baseLive, jurisdictionId: 'eleven-player@1', teamJurisdictionId: teamId }, false, true);
        expect(held.moments).toEqual([{ time: 0, label: 'Alignment only' }]);
        expect(held.warnings[0]).toMatch(/Competition restriction.*Part V Rule 1 §3 A\.2/);
      }
    }

    // Unknown permission (eleven-player@1, pw-11@2026 without age band, or omitted) stays held pending verification
    for (const j of [undefined, 'eleven-player@1', 'pw-11@2026'] as const) {
      expect(puntRushPermission(j).status).toBe('unverified');
      for (const kind of ['punt-coverage', 'punt-block'] as const) {
        const held = filmUnit(kind, { ...baseLive, ...(j ? { jurisdictionId: j } : {}) }, false, true);
        expect(held.moments).toEqual([{ time: 0, label: 'Alignment only' }]);
        expect(held.warnings[0]).toMatch(/Official check needed/);
      }
    }

    // Working control: explicitly permitted HS/NCAA profile allows live rush when staff selects it
    for (const j of ['nfhs-11@2026', 'ncaa-11@2026'] as const) {
      expect(puntRushPermission(j).status).toBe('allowed');
      const liveBlock = filmUnit('punt-block', { ...baseLive, jurisdictionId: j }, false, true);
      expect(liveBlock.moments.length).toBe(4);
      expect(liveBlock.sample(2.08).positions['R-04'].y).toBeLessThan(-5);
    }
  });
});

describe('Day 1 · Base Inside Zone called give, named vs movement climbers, and explicit conflicts', () => {
  const baseZone = () => withPerimeter(newZoneRehearsal('ag-day1'));

  it('preserves called give and distinguishes named climbers from movement-triggered overtake', () => {
    const namedPlay = withFilmChoices(
      setZoneRelease(setZoneRelease(baseZone(), 'd2', 'p4', 'd6'), 'd3', 'p2', 'd7'),
      {
        iz_combo_climber_rule: 'fixed_named_climber',
        iz_rb_aiming_landmark: 'playside_guard_outside_hip',
        iz_backside_end_rule: 'unblocked_by_design',
        iz_rpo_attachment_mode: 'none_called_give',
      },
    );
    const namedProj = zoneInstallProjection(namedPlay);
    expect(namedProj.calledGive).toBe(true);
    expect(namedProj.mode).toBe('named');
    expect(namedProj.conflicts).toEqual([]);
    expect(namedProj.changes).toHaveLength(2);
    expect(namedProj.changes.every(c => c.source === 'manual-named')).toBe(true);
    expect(namedProj.changes.find(c => c.comboDefender === 'DT-S')?.climberRole).toBe('RG');

    const movePlay = withFilmChoices(baseZone(), {
      iz_combo_climber_rule: 'movement_triggered_hands_overtake',
      iz_rb_aiming_landmark: 'playside_guard_outside_hip',
      iz_backside_end_rule: 'unblocked_by_design',
      iz_rpo_attachment_mode: 'none_called_give',
    });
    const moveProj = zoneInstallProjection(movePlay);
    expect(moveProj.calledGive).toBe(true);
    expect(moveProj.mode).toBe('movement');
    expect(moveProj.conflicts).toEqual([]);
    expect(moveProj.changes).toHaveLength(2);
    expect(moveProj.changes.every(c => c.source === 'movement-overtake')).toBe(true);
    expect(moveProj.changes.find(c => c.comboDefender === 'DT-S')?.climberRole).toBe('C');
    expect(zoneReview(moveProj.projected)?.jobs.p6.detail).toMatch(/hand the ball/);
  });

  it('holds manual-vs-movement, lock-vs-NT-climb, and Zone Read/RPO conflicts explicitly without inferring a read', () => {
    // Manual RG->MIKE conflicts with movement overtake C->MIKE
    const manualVsMove = withFilmChoices(setZoneRelease(baseZone(), 'd2', 'p4', 'd6'), {
      iz_combo_climber_rule: 'movement_triggered_hands_overtake',
      iz_rb_aiming_landmark: 'playside_a_gap',
      iz_backside_end_rule: 'unblocked_by_design',
      iz_rpo_attachment_mode: 'none_called_give',
    });
    expect(zoneInstallProjection(manualVsMove).conflicts.map(c => c.code)).toContain('manual-vs-movement-climber');

    // Lock DE-W conflicts with saved climb off NT
    const lockVsNt = withFilmChoices(setZoneRelease(baseZone(), 'd3', 'p1', 'd7'), {
      iz_combo_climber_rule: 'movement_triggered_hands_overtake',
      iz_rb_aiming_landmark: 'crack_of_center',
      iz_backside_end_rule: 'lock_emol_with_bst',
      iz_rpo_attachment_mode: 'none_called_give',
    });
    expect(zoneInstallProjection(lockVsNt).conflicts.map(c => c.code)).toContain('lock-vs-nt-climb');

    // Zone Read / RPO stays held and base called give is preserved
    const readAttempt = withFilmChoices(baseZone(), {
      iz_combo_climber_rule: 'fixed_named_climber',
      iz_rb_aiming_landmark: 'playside_guard_outside_hip',
      iz_backside_end_rule: 'leave_unblocked_switch_to_zone_read',
      iz_rpo_attachment_mode: 'downfield_pass_rpo',
    });
    const readProj = zoneInstallProjection(readAttempt);
    expect(readProj.calledGive).toBe(true);
    expect(readProj.conflicts.filter(c => c.code === 'separate-install-required')).toHaveLength(2);
    expect(zoneReview(readProj.projected)?.jobs.p6.detail).toMatch(/hand the ball/);
  });
});
