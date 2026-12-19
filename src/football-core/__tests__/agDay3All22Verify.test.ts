// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { plays } from '../../features/coachDemo/catalog';
import { demoRead, practiceLooks } from '../../features/coachDemo/rehearsal';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { localizeFilmRows } from '../filmBilingual';
import { activeChoices, starter, withFilmChoices } from '../filmInstall';
import { allFilmJobs } from '../filmJobs';
import { filmUnit, type UnitKind } from '../filmUnits';
import { installCheck, installedQuestionNodeId, isPaused, resolveStaffPlay } from '../installCheck';
import { jurisdictionForPlay } from '../jurisdiction';
import { resolveLivePlay } from '../livePlay';
import { installPass } from '../passInstall';
import { withPerimeter } from '../perimeter';
import { createPlayDocV4 } from '../playDocumentV4';
import { setDefense } from '../playEditsV4';
import { applyProtection } from '../protection';
import { createStaffRulebook, setFilmPolicy } from '../staffRulebook';
import { teachingMotion } from '../teachingMotion';
import { newZoneRehearsal } from '../zoneRehearsal';

describe('Day 3 · All 22 verification at 60 Hz, named moments, alignment-only punts, and approval/text alignment', () => {
  it('rechecks all 22 across all 128 practice looks at 60 Hz and named moments including contact and whistle', () => {
    let lookCount = 0;
    let maxStepAll = 0;
    let contactChecked = 0;

    for (const call of plays) {
      for (const mirror of [false, true]) {
        for (const { play, id } of practiceLooks(call, mirror)) {
          lookCount++;
          const label = `${call.id}/${id}/m=${mirror}`;
          const live = resolveLivePlay(play);
          const f = live.finish!;
          expect(f, label).toBeDefined();
          expect(allFilmJobs(play, live), label).toHaveLength(22);

          // Check every named moment including Contact and Whistle
          for (const ev of live.events) {
            const snap = live.sample(ev.t);
            const mot = teachingMotion(play, live, ev.t, true);
            expect(Object.keys(snap.positions), `${label}@${ev.label}`).toHaveLength(22 - 11);
            expect(Object.keys(mot.defense), `${label}@${ev.label}`).toHaveLength(11);
            for (const pt of [...Object.values(snap.positions), ...Object.values(mot.defense)]) {
              expect(Number.isFinite(pt.x) && Number.isFinite(pt.y), `${label}@${ev.label}`).toBe(true);
            }
          }
          if (f.result === 'tackle') {
            expect(f.contact, label).toBeGreaterThan(0);
            expect(f.whistle, label).toBeGreaterThanOrEqual(f.contact);
            contactChecked++;
          }

          // Sample at 60 Hz across entire play duration
          const steps = Math.ceil(live.duration * 60);
          let prevO = live.sample(0).positions;
          let prevD = teachingMotion(play, live, 0, true).defense;
          for (let i = 1; i <= steps; i++) {
            const t = Math.min(live.duration, i / 60);
            const curO = live.sample(t).positions;
            const curD = teachingMotion(play, live, t, true).defense;
            for (const p of play.players) {
              maxStepAll = Math.max(maxStepAll, Math.hypot(curO[p.id].x - prevO[p.id].x, curO[p.id].y - prevO[p.id].y));
            }
            for (const d of play.defense!.defenders) {
              maxStepAll = Math.max(maxStepAll, Math.hypot(curD[d.id].x - prevD[d.id].x, curD[d.id].y - prevD[d.id].y));
            }
            prevO = curO;
            prevD = curD;
          }
        }
      }
    }

    expect(lookCount).toBe(128);
    expect(contactChecked).toBeGreaterThan(60);
    expect(maxStepAll).toBeLessThan(0.22);
  }, 30000);

  it('rechecks all 5 unit walkthroughs at 60 Hz in both directions and preserves safe alignment-only punt states', () => {
    const unitKinds: UnitKind[] = ['counter', 'lead', 'power', 'punt-coverage', 'punt-block'];
    for (const kind of unitKinds) {
      for (const mirror of [false, true]) {
        const choices = {
          ...activeChoices(starter(kind, 1)),
          jurisdictionId: 'nfhs-11@2026',
          ...(kind.startsWith('punt-') ? { punt_unit_safety_mode: 'live_rush_and_block' } : {}),
        };
        const unit = filmUnit(kind, choices, mirror, true);
        expect(unit.roles).toHaveLength(22);
        expect(unit.warnings).toEqual([]);
        const steps = Math.ceil(unit.duration * 60);
        let prev = unit.sample(0).positions;
        for (let i = 1; i <= steps; i++) {
          const t = Math.min(unit.duration, i / 60);
          const cur = unit.sample(t).positions;
          expect(Object.keys(cur)).toHaveLength(22);
          for (const r of unit.roles) {
            expect(Math.hypot(cur[r.id].x - prev[r.id].x, cur[r.id].y - prev[r.id].y)).toBeLessThan(0.20);
          }
          prev = cur;
        }
        // Check named moments
        for (const m of unit.moments) {
          expect(Object.keys(unit.sample(m.time).positions)).toHaveLength(22);
        }
      }
    }

    // Safe alignment-only punt states preserved
    const alignmentOnlyCases: Array<[UnitKind, Record<string, string>]> = [
      ['punt-block', {}],
      ['punt-block', { punt_unit_safety_mode: 'protected_no_rush_punt', jurisdictionId: 'nfhs-11@2026' }],
      ['punt-block', { punt_unit_safety_mode: 'special_teams_disabled', jurisdictionId: 'nfhs-11@2026' }],
      ['punt-coverage', { punt_unit_safety_mode: 'special_teams_disabled', jurisdictionId: 'nfhs-11@2026' }],
      ['punt-block', { punt_unit_safety_mode: 'live_rush_and_block', jurisdictionId: 'pw-8u@2026' }],
      ['punt-coverage', { punt_unit_safety_mode: 'live_rush_and_block', jurisdictionId: 'pw-8u@2026' }],
      ['punt-block', { punt_unit_safety_mode: 'live_rush_and_block', jurisdictionId: 'pw-9u@2026' }],
      ['punt-coverage', { punt_unit_safety_mode: 'live_rush_and_block', jurisdictionId: 'pw-9u@2026' }],
      ['punt-block', { punt_unit_safety_mode: 'live_rush_and_block', jurisdictionId: 'eleven-player@1' }],
      ['punt-coverage', { punt_unit_safety_mode: 'live_rush_and_block', jurisdictionId: 'eleven-player@1', teamJurisdictionId: 'pw-8u@2026' }],
    ];
    for (const [kind, choices] of alignmentOnlyCases) {
      const held = filmUnit(kind, choices, false, true);
      expect(held.moments).toEqual([{ time: 0, label: 'Alignment only' }]);
      expect(held.roles.every(r => r.job === 'Alignment only')).toBe(true);
      expect(held.sample(0)).toEqual(held.sample(held.duration));
    }
  });

  it('independently verifies Codex approval gates and teaching text against resolved jobs', () => {
    const iz = withPerimeter(newZoneRehearsal('verify-team'));
    const rb = setFilmPolicy(createStaffRulebook(iz.teamId, iz.ruleProfileId), 'inside-zone', starter('inside-zone', 2));
    const check = installCheck(iz, { staff: rb, jurisdiction: jurisdictionForPlay(iz) });
    // Unreviewed teaching always stays draft (never silently promoted to platform-verified)
    expect(check.weakest).toBe('draft');
    expect(check.findings).toEqual([]);
    expect(installedQuestionNodeId(iz, rb)).toBe('inside-zone-give@1');

    const projected = resolveStaffPlay(iz, rb);
    const live = resolveLivePlay(projected);
    const read = demoRead(projected)!;
    const jobs = allFilmJobs(projected, live);
    expect(read.nodeId).toBe('inside-zone-give@1');
    expect(read.answer).toContain('called handoff');
    expect(jobs.find(j => j.side === 'offense' && j.label === 'QB')?.next).toContain('called handoff');
    expect(jobs.find(j => j.side === 'defense' && j.label === 'WILL')?.key).toContain('unblocked cut key');
    expect(localizeFilmRows(jobs, 'inside-zone', 'es').every(r => r.bilingualReviewRequired)).toBe(true);

    // Unset Slant Flat outlet under full slide holds player-check approval
    const doubles = SPREAD_FORMATIONS.find(f => f.id === 'doubles')!;
    const sf = applyProtection(
      installPass(setDefense(createPlayDocV4('verify-team', doubles), 'cover-2'), 'slant-flat'),
      { kind: 'half-slide', side: 'right' },
    );
    const invalidOutlet = withFilmChoices(sf, {
      ...activeChoices(starter('slant-flat', 0)),
      sf_protection_package: 'full_slide_no_rb_checkdown',
      sf_mfo_and_inside_help_rule: 'checkdown_to_rb',
    });
    const sfCheck = installCheck(invalidOutlet, { jurisdiction: jurisdictionForPlay(invalidOutlet) });
    expect(isPaused(sfCheck, 'player-check')).toBe(true);
    expect(installedQuestionNodeId(invalidOutlet)).toBeUndefined();
  });
});
