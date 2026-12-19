// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { rulesByKind, starter } from '../filmInstall';
import { filmUnit } from '../filmUnits';
import { teachingHoldsRole } from '../teachingPolicy';

const FIT_DEPENDENT_DEFENDERS = ['D-DE-R', 'D-LB-R', 'D-LB-M', 'D-LB-L', 'D-S', 'D-FS'] as const;
const INDEPENDENT_DEFENDERS = ['D-DE-L', 'D-DT-L', 'D-DT-R', 'D-CB-L', 'D-CB-R'] as const;
const OFFENSE_ROLES = ['O-LG', 'O-C', 'O-LT', 'O-RG', 'O-RT', 'O-TE-L', 'O-FB', 'O-WR-1', 'O-WR-2', 'O-QB', 'O-RB'] as const;
const CHECK_TIMES = [1.53, 1.80, 3.50] as const; // Insert, Crease, Whistle

describe('Build 01 · Slice 01 · Lead Custom unset fit and D-LB-M rule binding', () => {
  it('includes D-LB-M in def_single_high_run_fit.roles and holds all six fit-dependent defenders in teachingHoldsRole', () => {
    const leadRule = rulesByKind.lead.find(r => r.key === 'def_single_high_run_fit')!;
    expect(leadRule).toBeDefined();
    for (const id of FIT_DEPENDENT_DEFENDERS) {
      expect(leadRule.roles).toContain(id);
    }

    const customLead = starter('lead', 3); // Custom (unset)
    for (const id of FIT_DEPENDENT_DEFENDERS) {
      expect(teachingHoldsRole(customLead, id), `expected ${id} held in Lead Custom`).toBe(true);
    }
    for (const id of [...INDEPENDENT_DEFENDERS, ...OFFENSE_ROLES]) {
      expect(teachingHoldsRole(customLead, id), `expected independent ${id} NOT held by fit rule`).toBe(false);
    }

    // Selected fit clears teachingHoldsRole for all 6 defenders
    for (const presetIdx of [0, 1, 2]) {
      const resolved = starter('lead', presetIdx);
      for (const id of FIT_DEPENDENT_DEFENDERS) {
        expect(teachingHoldsRole(resolved, id), `preset ${presetIdx} ${id}`).toBe(false);
      }
    }
  });

  it('holds all 6 fit-dependent defenders stationary in Lead Custom while keeping independent assignments moving across both mirrors at Insert, Crease, and Whistle', () => {
    for (const mirror of [false, true]) {
      const custom = filmUnit('lead', {}, mirror, false);
      const box = filmUnit('lead', { def_single_high_run_fit: 'uniform_box_force' }, mirror, false);
      const lever = filmUnit('lead', { def_single_high_run_fit: 'split_counter_spill_vs_lead_lever' }, mirror, false);
      const spill = filmUnit('lead', { def_single_high_run_fit: 'uniform_spill_overlap' }, mirror, false);

      expect(custom.warnings[0]).toMatch(/Coach Choice Needed/);
      expect(box.warnings).toEqual([]);
      expect(lever.warnings).toEqual([]);
      expect(spill.warnings).toEqual([]);

      const snapCustom = custom.sample(0).positions;
      for (const id of FIT_DEPENDENT_DEFENDERS) {
        const role = custom.roles.find(r => r.id === id)!;
        expect(role.job, `${id} custom job`).toBe('Coach Choice Needed');
        expect(role.first, `${id} custom first`).toBe('Hold base alignment until the Lead fit is selected.');
        expect(role.next, `${id} custom next`).toBe('Confirm Box, Lever or Spill with the coach.');
        expect(role.finish, `${id} custom finish`).toBe('Wait for the staff fit call.');

        for (const t of CHECK_TIMES) {
          expect(custom.sample(t).positions[id], `Custom ${id} stationary @ t=${t} m=${mirror}`).toEqual(snapCustom[id]);
          // Box, Lever, and Spill controls MUST all move these 6 fit-dependent defenders away from snap alignment
          expect(box.sample(t).positions[id], `Box ${id} active @ t=${t} m=${mirror}`).not.toEqual(box.sample(0).positions[id]);
          expect(lever.sample(t).positions[id], `Lever ${id} active @ t=${t} m=${mirror}`).not.toEqual(lever.sample(0).positions[id]);
          expect(spill.sample(t).positions[id], `Spill ${id} active @ t=${t} m=${mirror}`).not.toEqual(spill.sample(0).positions[id]);
        }
      }

      // Independent defenders and all 11 offensive assignments MUST NOT freeze and stay identical to Box/Lever/Spill controls
      for (const id of [...INDEPENDENT_DEFENDERS, ...OFFENSE_ROLES]) {
        const customRole = custom.roles.find(r => r.id === id)!;
        expect(customRole.job, `independent ${id} not held`).not.toBe('Coach Choice Needed');
        for (const t of CHECK_TIMES) {
          const cPos = custom.sample(t).positions[id];
          expect(cPos, `independent ${id} moves @ t=${t} m=${mirror}`).not.toEqual(snapCustom[id]);
          expect(cPos, `independent ${id} matches Box @ t=${t} m=${mirror}`).toEqual(box.sample(t).positions[id]);
          expect(cPos, `independent ${id} matches Lever @ t=${t} m=${mirror}`).toEqual(lever.sample(t).positions[id]);
          expect(cPos, `independent ${id} matches Spill @ t=${t} m=${mirror}`).toEqual(spill.sample(t).positions[id]);
        }
      }

      // Controls distinguish Box vs Lever vs Spill at Insert (1.53), Crease (1.80), and Whistle (3.50)
      expect(box.roles.find(r => r.id === 'D-DE-R')?.job).toBe('Box the edge');
      expect(spill.roles.find(r => r.id === 'D-DE-R')?.job).toBe('Squeeze the edge');
      expect(lever.roles.find(r => r.id === 'D-LB-R')?.job).toBe('Inside lever');
      expect(lever.roles.find(r => r.id === 'D-LB-M')?.job).toBe('Scrape behind inside lever');
      expect(lever.roles.find(r => r.id === 'D-S')?.job).toBe('Outside lever');
      expect(spill.roles.find(r => r.id === 'D-LB-M')?.job).toBe('Plug inside the spill');
      expect(spill.roles.find(r => r.id === 'D-LB-L')?.job).toBe('Overlap the spill');
      expect(spill.roles.find(r => r.id === 'D-FS')?.job).toBe('Clean up the spill');

      for (const t of [1.53, 1.80]) {
        expect(spill.sample(t).positions['D-DE-R'], `Spill vs Box D-DE-R @ t=${t} m=${mirror}`).not.toEqual(box.sample(t).positions['D-DE-R']);
      }
      for (const t of CHECK_TIMES) {
        expect(spill.sample(t).positions['D-FS'], `Spill vs Box D-FS @ t=${t} m=${mirror}`).not.toEqual(box.sample(t).positions['D-FS']);
        expect(lever.sample(t).positions['D-LB-R'], `Lever vs Box D-LB-R @ t=${t} m=${mirror}`).not.toEqual(box.sample(t).positions['D-LB-R']);
        expect(lever.sample(t).positions['D-LB-M'], `Lever vs Box D-LB-M @ t=${t} m=${mirror}`).not.toEqual(box.sample(t).positions['D-LB-M']);
        expect(lever.sample(t).positions['D-S'], `Lever vs Box D-S @ t=${t} m=${mirror}`).not.toEqual(box.sample(t).positions['D-S']);
      }
    }
  });
});
