// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import {
  BILINGUAL_REVIEW_MARKER,
  FILM_SCRIPT_VERSION,
  localizeFamilyPrompt,
  localizeFilmRows,
  powerPullerInfo,
} from '../filmBilingual';
import { activeChoices, families, starter, withFilmChoices, type FilmKind } from '../filmInstall';
import { allFilmJobs } from '../filmJobs';
import { filmUnit } from '../filmUnits';
import { resolveLivePlay } from '../livePlay';
import { installPass } from '../passInstall';
import { withPerimeter } from '../perimeter';
import { createPlayDocV4, type PlayDocV4 } from '../playDocumentV4';
import { flipPlay, setBall, setDefense } from '../playEditsV4';
import { applyProtection } from '../protection';
import { projectSlantPolicy } from '../slantPolicy';
import { teachingMotion } from '../teachingMotion';
import type { CoverageId } from '../types';
import { newZoneRehearsal } from '../zoneRehearsal';

const doubles = SPREAD_FORMATIONS.find(f => f.id === 'doubles')!;
const makeSF = (cov: CoverageId, hash: PlayDocV4['ball']['hash'], mirror: boolean) => {
  let p = applyProtection(
    installPass(setDefense(setBall(createPlayDocV4('ag-day2', doubles), hash), cov), 'slant-flat'),
    { kind: 'half-slide', side: 'right' },
  );
  if (mirror) p = flipPlay(p);
  return p;
};

describe('Day 2 · Route-to-pursuit continuity, H post-release jump, and MIKE five-man timing', () => {
  it('eliminates H post-release jump across all Pro Style / Dragon-Lion Slant Flat reps at 60 Hz', () => {
    const setups = [
      activeChoices(starter('slant-flat', 0)),
      activeChoices(starter('slant-flat', 1)),
      activeChoices(starter('slant-flat', 2)),
      { ...activeChoices(starter('slant-flat', 2)), sf_mfo_and_inside_help_rule: 'reset_backside_slant_flat' },
    ];
    let worstStep = 0;
    let worstHStep = 0;
    for (const choices of setups) {
      for (const hash of ['left', 'middle', 'right'] as const) {
        for (const mirror of [false, true]) {
          for (const cov of ['cover-1', 'cover-2', 'cover-3', 'cover-4'] as const) {
            const p = projectSlantPolicy(withFilmChoices(makeSF(cov, hash, mirror), choices));
            const live = resolveLivePlay(p);
            const hId = p.players.find(pl => pl.role === 'H')!.id;
            const dt = 1 / 60;
            const steps = Math.ceil(live.duration * 60);
            let prevO = live.sample(0).positions;
            let prevD = teachingMotion(p, live, 0, true).defense;
            for (let i = 1; i <= steps; i++) {
              const t = Math.min(live.duration, i * dt);
              const curO = live.sample(t).positions;
              const curD = teachingMotion(p, live, t, true).defense;
              for (const pl of p.players) {
                const d = Math.hypot(curO[pl.id].x - prevO[pl.id].x, curO[pl.id].y - prevO[pl.id].y);
                worstStep = Math.max(worstStep, d);
                if (pl.id === hId) worstHStep = Math.max(worstHStep, d);
              }
              for (const def of p.defense!.defenders) {
                const d = Math.hypot(curD[def.id].x - prevD[def.id].x, curD[def.id].y - prevD[def.id].y);
                worstStep = Math.max(worstStep, d);
              }
              prevO = curO;
              prevD = curD;
            }
          }
        }
      }
    }
    expect(worstHStep).toBeLessThan(0.18);
    expect(worstStep).toBeLessThan(0.20);
  }, 15000);

  it('bounds MIKE five-man free-release man-tracking speed while preserving catches and holds', () => {
    for (const cov of ['cover-1', 'cover-2', 'cover-3', 'cover-4'] as const) {
      for (const mirror of [false, true]) {
        const p = projectSlantPolicy(withFilmChoices(makeSF(cov, 'middle', mirror), {
          ...activeChoices(starter('slant-flat', 1)),
          sf_mfo_and_inside_help_rule: 'checkdown_to_rb',
        }));
        const live = resolveLivePlay(p);
        const mike = p.defense!.defenders.find(d => d.role === 'MIKE')!;
        let maxSpd = 0;
        let prev = teachingMotion(p, live, 0, true).defense[mike.id];
        for (let i = 1; i <= Math.ceil(live.duration * 60); i++) {
          const t = Math.min(live.duration, i / 60);
          const cur = teachingMotion(p, live, t, true).defense[mike.id];
          maxSpd = Math.max(maxSpd, Math.hypot(cur.x - prev.x, cur.y - prev.y) * 60);
          prev = cur;
        }
        // Previously 10.64 yd/s in Cover 1 five-man; now bounded below 8.5 yd/s (<= 7.2 yd/s pre-release).
        expect(maxSpd, `${cov}/m=${mirror}`).toBeLessThan(8.5);
        expect(live.finish).toBeDefined();
      }
    }
  });
});

describe('Day 2 · Counter Box vs Spill, Lead Lever Fit reconciliation, and Power puller', () => {
  const baseChoices = {
    gap_edge_spill_response: 'log_and_bounce',
    backside_gap_protection_rule: 'c_back_lt_weak_b_flag_edge',
    mirror_puller_convention: 'fixed_ol_positions',
    power_edge_pressure_override: 'strict_inside_insert_by_rule',
  };

  it('preserves Counter Box vs Spill distinction in both directions', () => {
    for (const mirror of [false, true]) {
      const box = filmUnit('counter', { ...baseChoices, def_single_high_run_fit: 'uniform_box_force' }, mirror, false);
      const spillBounce = filmUnit('counter', { ...baseChoices, def_single_high_run_fit: 'split_counter_spill_vs_lead_lever', gap_edge_spill_response: 'log_and_bounce' }, mirror, false);
      const spillTight = filmUnit('counter', { ...baseChoices, def_single_high_run_fit: 'split_counter_spill_vs_lead_lever', gap_edge_spill_response: 'stay_tight_inside' }, mirror, false);

      expect(box.roles.find(r => r.id === 'D-DE-R')?.job).toBe('Box the kick');
      expect(spillBounce.roles.find(r => r.id === 'D-DE-R')?.job).toBe('Spill the kick');
      for (const role of ['O-H', 'O-RB', 'D-DE-R', 'D-LB-L', 'D-S2', 'D-FS']) {
        expect(spillBounce.sample(2.96).positions[role]).not.toEqual(spillTight.sample(2.96).positions[role]);
        expect(spillBounce.sample(2.96).positions[role]).not.toEqual(box.sample(2.96).positions[role]);
      }
    }
  });

  it('reconciles Lead lever fit (D-LB-M, D-LB-R, D-S) at 1.53, 1.80 and 3.50 both directions with unaffected controls', () => {
    const affected = ['D-LB-R', 'D-LB-M', 'D-S'];
    const unaffected = ['O-QB', 'O-LT', 'O-LG', 'O-C', 'O-RG', 'O-RT', 'O-TE-L', 'O-WR-1', 'O-WR-2', 'D-DE-L', 'D-DT-L', 'D-DT-R', 'D-CB-L', 'D-CB-R'];

    for (const mirror of [false, true]) {
      const box = filmUnit('lead', { def_single_high_run_fit: 'uniform_box_force' }, mirror, false);
      const lever = filmUnit('lead', { def_single_high_run_fit: 'split_counter_spill_vs_lead_lever' }, mirror, false);

      // Reconciled text: no spill/scrape contradiction on D-LB-M
      const mJob = lever.roles.find(r => r.id === 'D-LB-M')!;
      expect(mJob.job).toBe('Scrape behind inside lever');
      expect(mJob.job).not.toMatch(/spill/i);
      expect(mJob.next).toMatch(/Scrape/i);
      expect(lever.roles.find(r => r.id === 'D-LB-R')?.job).toBe('Inside lever');
      expect(lever.roles.find(r => r.id === 'D-S')?.job).toBe('Outside lever');

      // Affected defenders move differently at Insert 1.53, Crease 1.80, and Whistle 3.50
      for (const t of [1.53, 1.80, 3.50]) {
        const bPos = box.sample(t).positions;
        const lPos = lever.sample(t).positions;
        for (const id of affected) {
          expect(lPos[id], `${id} @ t=${t} m=${mirror}`).not.toEqual(bPos[id]);
        }
        // Unaffected controls stay identical
        for (const id of unaffected) {
          expect(lPos[id], `control ${id} @ t=${t} m=${mirror}`).toEqual(bPos[id]);
        }
      }

      // Unresolved staff technique stays held explicitly
      const unresolved = filmUnit('lead', {}, mirror, false);
      expect(unresolved.warnings[0]).toMatch(/Coach Choice Needed/);
      for (const id of affected) {
        expect(unresolved.roles.find(r => r.id === id)?.job).toBe('Coach Choice Needed');
        expect(unresolved.sample(1.80).positions[id]).toEqual(unresolved.sample(0).positions[id]);
      }
    }
  });

  it('tracks the actual Power puller (LG, RG mirrored, LG traveling, or C center pull) in English and Spanish', () => {
    const fixedOrig = powerPullerInfo({ backside_gap_protection_rule: 'c_back_lt_weak_b_flag_edge', mirror_puller_convention: 'fixed_ol_positions' }, false);
    const fixedMirr = powerPullerInfo({ backside_gap_protection_rule: 'c_back_lt_weak_b_flag_edge', mirror_puller_convention: 'fixed_ol_positions' }, true);
    const travelMirr = powerPullerInfo({ backside_gap_protection_rule: 'c_back_lt_weak_b_flag_edge', mirror_puller_convention: 'traveling_puller_athlete' }, true);
    const centerPull = powerPullerInfo({ backside_gap_protection_rule: 'center_pull_switch_vs_over', mirror_puller_convention: 'fixed_ol_positions' }, false);

    expect(fixedOrig).toMatchObject({ roleId: 'O-LG', en: 'left guard', es: 'guardia izquierdo' });
    expect(fixedMirr).toMatchObject({ roleId: 'O-RG', en: 'right guard', es: 'guardia derecho' });
    expect(travelMirr).toMatchObject({ roleId: 'O-LG', en: 'left guard', es: 'guardia izquierdo' });
    expect(centerPull).toMatchObject({ roleId: 'O-C', en: 'center', es: 'centro' });

    expect(localizeFamilyPrompt('power', { backside_gap_protection_rule: 'center_pull_switch_vs_over' }, 'en')).toContain('center');
    expect(localizeFamilyPrompt('power', { backside_gap_protection_rule: 'center_pull_switch_vs_over' }, 'es')).toContain('centro');
    expect(localizeFamilyPrompt('power', { backside_gap_protection_rule: 'c_back_lt_weak_b_flag_edge', mirror_puller_convention: 'fixed_ol_positions' }, 'es', true)).toContain('guardia derecho');
  });
});

describe('Day 2 · Stable versioned script, side-qualified role IDs, and 154/154 bilingual coverage across all 7 examples', () => {
  it('produces complete, review-marked Spanish for all 7 families × 22 roles (154/154) with zero fallback leaks', () => {
    const kinds = Object.keys(families) as FilmKind[];
    let totalRoles = 0;
    const fallbacks: string[] = [];

    for (const kind of kinds) {
      let rows;
      if (kind === 'slant-flat') {
        const p = projectSlantPolicy(withFilmChoices(makeSF('cover-2', 'middle', false), activeChoices(starter('slant-flat', 0))));
        rows = allFilmJobs(p, resolveLivePlay(p));
      } else if (kind === 'inside-zone') {
        const p = withFilmChoices(withPerimeter(newZoneRehearsal('ag-day2')), activeChoices(starter('inside-zone', 2)));
        rows = allFilmJobs(p, resolveLivePlay(p));
      } else {
        const choices = {
          ...activeChoices(starter(kind, 1)),
          jurisdictionId: 'nfhs-11@2026',
          ...(kind.startsWith('punt-') ? { punt_unit_safety_mode: 'live_rush_and_block' } : {}),
        };
        rows = filmUnit(kind, choices, false, true).roles;
      }

      expect(rows).toHaveLength(22);
      const localized = localizeFilmRows(rows, kind, 'es');
      expect(localized).toHaveLength(22);
      expect(new Set(localized.map(r => r.qualifiedId)).size).toBe(22);

      for (const r of localized) {
        totalRoles++;
        expect(r.scriptVersion).toBe(FILM_SCRIPT_VERSION);
        expect(r.scriptId).toBe(`${kind}@2`);
        expect(r.qualifiedId).toBe(`${r.side}/${r.id}`);
        expect(r.reviewMarker).toBe(BILINGUAL_REVIEW_MARKER.es);
        expect(r.bilingualReviewRequired).toBe(true);
        for (const field of ['job', 'key', 'first', 'trigger', 'next', 'finish'] as const) {
          expect(r[field].trim().length, `${kind}/${r.qualifiedId}.${field}`).toBeGreaterThan(0);
          if (r[field].includes('revisar traducción')) {
            fallbacks.push(`${kind}/${r.qualifiedId}.${field}: ${r[field]}`);
          }
        }
      }
    }

    expect(totalRoles).toBe(154);
    expect(fallbacks).toEqual([]);
  });
});
