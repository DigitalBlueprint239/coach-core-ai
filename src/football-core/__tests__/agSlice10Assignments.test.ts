import { describe, expect, it } from 'vitest';
import { plays } from '../../features/coachDemo/catalog';
import { practiceLooks } from '../../features/coachDemo/rehearsal';
import { allCalls, setDefensiveCall, supportsCall } from '../defensiveCalls';
import { liveFronts } from '../defense';
import { withFilmChoices } from '../filmInstall';
import { allFilmJobs } from '../filmJobs';
import { resolveLivePlay } from '../livePlay';
import { flipPlay, setBall, setDefense, setRouteDepth } from '../playEditsV4';
import { applyProtection, protectionReview } from '../protection';

const slantEntry = plays.find(c => c.id === 'slant-flat')!;
const zoneEntry = plays.find(c => c.id === 'inside-zone@1')!;
const HASHES: Array<'left' | 'middle' | 'right'> = ['left', 'middle', 'right'];

describe('AG 10 · Supported Slant Flat and Inside Zone assignment certification', () => {
  it('eliminates compressed-boundary outside-flat leverage inversions under double-fire on 34-base (SS vs JACK) and 43-over (SAM vs DE-S)', () => {
    const doubleFirePkgs = allCalls.filter(id => id.startsWith('double-fire'));
    const inversions: string[] = [];
    const seen = new Set<string>();

    for (const mirror of [false, true]) {
      const dir = mirror ? -1 : 1;
      for (const front of ['43-over', '34-base', 'nickel-425'] as const) {
        for (const look of practiceLooks(slantEntry, mirror, front)) {
          for (const hash of HASHES) {
            const base = setBall(look.play, hash);
            for (const pkg of doubleFirePkgs) {
              if (!supportsCall(base, pkg)) continue;
              const play = setDefensiveCall(base, pkg);
              const d = play.defense!;
              const key = `${mirror}|${front}|${d.coverageId}|${d.rotation ?? ''}|${hash}|${pkg}`;
              if (seen.has(key)) continue;
              seen.add(key);
              const live = resolveLivePlay(play);
              if (!live.pass) continue;
              for (const sideSign of [1, -1] as const) {
                const edgeRole = front === '34-base' && sideSign === -dir ? 'JACK'
                  : sideSign === dir ? 'DE-S' : 'DE-W';
                const edge = d.defenders.find(x => x.role === edgeRole);
                if (!edge) continue;
                for (const def of d.defenders) {
                  const isOverhang = ['SAM', 'NICKEL', 'SS'].includes(def.role);
                  if (!isOverhang || def.id === edge.id || def.deep) continue;
                  const fit = live.pass.fits[def.id];
                  if (fit?.task === 'flat' && Math.sign(def.at.x) === sideSign) {
                    const margin = sideSign * (def.at.x - edge.at.x);
                    if (margin < 0) {
                      inversions.push(
                        `${front} mir=${mirror} ${d.coverageId} rot=${d.rotation ?? '-'} hash=${hash} ${pkg}: ${def.role}(${def.at.x.toFixed(2)}) inside ${edge.role}(${edge.at.x.toFixed(2)})`,
                      );
                    }
                  }
                }
              }
            }
          }
        }
      }
    }

    expect(inversions).toEqual([]);

    // Explicit coordinate verification on both directions:
    for (const mirror of [false, true]) {
      const s = mirror ? -1 : 1;
      const strongBoundary = mirror ? 'left' : 'right';
      const weakBoundary = mirror ? 'right' : 'left';

      // 34-base Cover 3 + double-fire on weak boundary: SS clears JACK (-/+6.6 -> -/+6.7)
      const oddBase = setBall(practiceLooks(slantEntry, mirror, '34-base').find(l => l.id === 'cover-3')!.play, weakBoundary);
      const oddDbl = setDefensiveCall(oddBase, 'double-fire+tex+opp-et');
      const jack = oddDbl.defense!.defenders.find(d => d.role === 'JACK')!;
      const ssOdd = oddDbl.defense!.defenders.find(d => d.role === 'SS')!;
      expect(jack.at.x).toBeCloseTo(-s * 6.6, 5);
      expect(ssOdd.at.x).toBeCloseTo(-s * 6.7, 5);
      expect(-s * (ssOdd.at.x - jack.at.x)).toBeCloseTo(0.1, 5);

      // 43-over Cover 3 + double-fire on strong boundary: SAM becomes strong flat and clears DE-S (+/-5.6 -> +/-5.7)
      const overC3 = setBall(practiceLooks(slantEntry, mirror, '43-over').find(l => l.id === 'cover-3')!.play, strongBoundary);
      const overDbl = setDefensiveCall(overC3, 'double-fire+tex');
      const des = overDbl.defense!.defenders.find(d => d.role === 'DE-S')!;
      const sam = overDbl.defense!.defenders.find(d => d.role === 'SAM')!;
      expect(des.at.x).toBeCloseTo(s * 5.6, 5);
      expect(sam.at.x).toBeCloseTo(s * 5.7, 5);
      expect(s * (sam.at.x - des.at.x)).toBeCloseTo(0.1, 5);

      // 43-over Cover 2 + double-fire+tex+opp-et+roll-3 on strong boundary: SAM becomes strong flat and clears DE-S
      const overC2 = setBall(practiceLooks(slantEntry, mirror, '43-over').find(l => l.id === 'cover-2')!.play, strongBoundary);
      const overRoll = setDefensiveCall(overC2, 'double-fire+tex+opp-et+roll-3');
      const samRoll = overRoll.defense!.defenders.find(d => d.role === 'SAM')!;
      expect(samRoll.at.x).toBeCloseTo(s * 5.7, 5);

      // Control: base 43-over Cover 3 inside-hook SAM stays untouched at +/-5.55
      const samBase = overC3.defense!.defenders.find(d => d.role === 'SAM')!;
      expect(samBase.at.x).toBeCloseTo(s * 5.55, 5);
    }
  }, 20000);

  it('fails closed when MIKE blitzes in Cover 4 Slant Flat (never reading a blitzer) and keeps MIKE+SS inside cue when MIKE drops', () => {
    const sfC4 = practiceLooks(slantEntry, false, '43-over').find(l => l.id === 'cover-4')!.play;
    const mike = sfC4.defense!.defenders.find(d => d.role === 'MIKE')!;
    const withPlan = withFilmChoices(sfC4, {
      sf_protection_package: 'six_man_half_slide_check_release',
      sf_mfo_and_inside_help_rule: 'work_flat_or_checkdown',
      sf_receiver_press_stem_rule: 'fixed_depth_landmark',
      sf_qb_press_timing_rule: 'gun_catch_and_throw',
      sf_concept_variant: 'plain_doubles_slant_flat',
    });
    // Raw MIKE blitz: MIKE leaves coverage so passDecision must fail closed and never cite MIKE as coverage help
    const blitzed = { ...withPlan, defense: { ...withPlan.defense!, pressureIds: [mike.id] } };
    const live = resolveLivePlay(blitzed);
    expect(live.finish).toBeUndefined();
    expect(live.pass?.heldReason ?? '').not.toContain('Check MIKE');

    // Control: when MIKE is NOT blitzing in Cover 4, cue checks MIKE and SS inside
    const baseLive = resolveLivePlay(withPlan);
    const baseReason = baseLive.finish?.reason ?? baseLive.pass?.heldReason ?? '';
    expect(baseReason).toContain('Check MIKE and SS inside');
  });

  it('preserves called give on base Inside Zone, no fake checkdown/hot on Slant Flat, and exact mirror/hash/front/protection invariants', () => {
    // 1. Inside Zone across all 5 live fronts and both mirrors keeps QB as called give & 22 unique jobs
    for (const mirror of [false, true]) {
      for (const { id: front } of liveFronts) {
        const iz = practiceLooks(zoneEntry, mirror, front).find(l => l.id === 'cover-3')!.play;
        const live = resolveLivePlay(iz);
        const jobs = allFilmJobs(iz, live);
        expect(jobs).toHaveLength(22);
        expect(new Set(jobs.map(j => j.qualifiedId)).size).toBe(22);
        const qb = jobs.find(j => j.side === 'offense' && j.label === 'QB')!;
        expect(qb.job).toBe('Give to RB');
        expect(qb.next).not.toMatch(/read option|keep if/i);
      }
    }

    // 2. Inside Zone 4-3 Over backside lock updates LT/RT, DE-W, and WILL consistently in both directions
    const izOver = practiceLooks(zoneEntry, false, '43-over').find(l => l.id === 'cover-3')!.play;
    for (const mirror of [false, true]) {
      const p = withFilmChoices(mirror ? flipPlay(izOver) : izOver, {
        iz_combo_climber_rule: 'movement_triggered_hands_overtake',
        iz_rb_aiming_landmark: 'playside_guard_outside_hip',
        iz_backside_end_rule: 'lock_emol_with_bst',
        iz_rpo_attachment_mode: 'none_called_give',
      });
      const live = resolveLivePlay(p);
      const jobs = allFilmJobs(p, live);
      const btRole = mirror ? 'RT' : 'LT';
      expect(jobs.find(j => j.side === 'offense' && j.label === btRole)!.job).toBe('Block DE-W');
      expect(jobs.find(j => j.side === 'defense' && j.label === 'DE-W')!.job).toBe('Fight the block');
      expect(jobs.find(j => j.side === 'defense' && j.label === 'WILL')!.key).toContain('unblocked');
    }

    // 3. Full-slide protection with no RB checkdown never invents an RB route or target; depth edit invalidates stale read
    const sfOver = practiceLooks(slantEntry, false, '43-over').find(l => l.id === 'cover-3')!.play;
    for (const cov of ['cover-2', 'cover-3', 'cover-4'] as const) {
      const fullSlide = withFilmChoices(setDefense(sfOver, cov), {
        sf_protection_package: 'full_slide_no_rb_checkdown',
        sf_mfo_and_inside_help_rule: 'work_flat_or_checkdown',
        sf_receiver_press_stem_rule: 'fixed_depth_landmark',
        sf_qb_press_timing_rule: 'gun_catch_and_throw',
        sf_concept_variant: 'plain_doubles_slant_flat',
      });
      const live = resolveLivePlay(fullSlide);
      const rb = fullSlide.players.find(p => p.role === 'RB')!;
      expect(live.routes.some(r => r.playerId === rb.id)).toBe(false);
      expect(live.finish?.targetId).not.toBe(rb.id);
    }

    const depthEdited = setRouteDepth(sfOver, sfOver.players.find(p => p.role === 'Z')!.id, 10);
    expect(resolveLivePlay(depthEdited).finish).toBeUndefined();

    // 4. Protection symmetry across all 5 fronts, half-slide/full-slide, both directions
    for (const mirror of [false, true]) {
      for (const { id: front } of liveFronts) {
        const sf = practiceLooks(slantEntry, mirror, front).find(l => l.id === 'cover-3')!.play;
        for (const kind of ['half-slide', 'full-slide'] as const) {
          for (const side of ['left', 'right'] as const) {
            const rev = protectionReview(applyProtection(sf, { kind, side }));
            expect(rev?.valid).toBe(true);
            expect(rev?.freeIds).toEqual([]);
          }
        }
      }
    }
  });
});
