// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { plays } from '../../features/coachDemo/catalog';
import { clearDrafts, readDraft, saveDraft } from '../../features/coachDemo/coachDraftStore';
import { practiceLooks, practicePlay } from '../../features/coachDemo/rehearsal';
import { card, pinLesson } from '../../features/coachDemo/studioLesson';
import { defensiveCallIssue } from '../callRules';
import { confirmProgression, inspectPlayV4 } from '../checksV4';
import { setDefensiveCall } from '../defensiveCalls';
import { allFilmJobs } from '../filmJobs';
import { filmUnit, type UnitKind } from '../filmUnits';
import { installCheck, isPaused, setPlayVariation } from '../installCheck';
import { jurisdictionForPlay } from '../jurisdiction';
import { resolveLivePlay } from '../livePlay';
import type { PlayDocV4 } from '../playDocumentV4';
import { assignRoute, flipPlay, movePlayer, setBall, setDefensiveFront, setRouteDepth } from '../playEditsV4';
import { setJurisdiction } from '../profileEdits';
import { applyProtection } from '../protection';
import { answerGate, createStaffRulebook, setStaffDecision } from '../staffRulebook';

const slantEntry = plays.find(c => c.id === 'slant-flat')!;
const zoneEntry = plays.find(c => c.id === 'inside-zone@1')!;

afterEach(() => {
  clearDrafts();
  sessionStorage.clear();
  localStorage.clear();
});

describe('Slice 09 · Adversarial, Staff Resolution, Ball Transfer & Classroom-Only Certification', () => {
  it('resolves Cover 2 key hold and Inside Zone MIKE/WILL/DE-W holds via explicit staff actions and restores holds on reversal', () => {
    // 1. Slant Flat Cover 2 key hold -> answerGate opens all 4 gates -> reversal restores hold
    const c2 = practiceLooks(slantEntry, true, '43-over').find(l => l.id === 'cover-2')!.play;
    const j2 = jurisdictionForPlay(c2);
    let rb2 = createStaffRulebook(c2.teamId, j2.id);
    const beforeC2 = installCheck(c2, { jurisdiction: j2, staff: rb2 });
    const c2Finding = beforeC2.findings.find(f => f.nodeId && f.options?.length);
    expect(c2Finding).toBeDefined();
    expect(isPaused(beforeC2, 'player-check')).toBe(true);

    rb2 = answerGate(rb2, c2Finding!, c2Finding!.options![0]);
    const afterC2 = installCheck(c2, { jurisdiction: j2, staff: rb2 });
    expect(isPaused(afterC2, '3d')).toBe(false);
    expect(isPaused(afterC2, 'player-check')).toBe(false);
    expect(isPaused(afterC2, 'print')).toBe(false);
    expect(isPaused(afterC2, 'wristband')).toBe(false);

    // Reversal restores hold deterministically
    const reversedC2 = setStaffDecision(rb2, c2Finding!.nodeId!, undefined);
    expect(isPaused(installCheck(c2, { jurisdiction: j2, staff: reversedC2 }), 'player-check')).toBe(true);

    // 2. Inside Zone 43-over missing MIKE/WILL climbs & DE-W choice -> explicit staff actions resolve all 3
    const iz = practicePlay(zoneEntry, true)!;
    const jz = jurisdictionForPlay(iz);
    let rbz = createStaffRulebook(iz.teamId, jz.id);
    const beforeIz = installCheck(iz, { jurisdiction: jz, staff: rbz });
    expect(beforeIz.findings.map(f => f.gate)).toEqual(
      expect.arrayContaining(['G-climb-unassigned', 'G-unowned-defender']),
    );
    expect(isPaused(beforeIz, '3d')).toBe(true);

    for (let i = 0; i < 5; i++) {
      const ck = installCheck(iz, { jurisdiction: jz, staff: rbz });
      const f = ck.findings.find(x => x.nodeId && x.options?.length);
      if (!f) break;
      rbz = answerGate(rbz, f, f.options![0]);
    }
    const afterIz = installCheck(iz, { jurisdiction: jz, staff: rbz });
    expect(isPaused(afterIz, '3d')).toBe(false);
    expect(isPaused(afterIz, 'player-check')).toBe(false);
    expect(isPaused(afterIz, 'print')).toBe(false);
    expect(isPaused(afterIz, 'wristband')).toBe(false);

    // Per-play staff override and reversal (play override supersedes staff default, removing restores inheritance)
    const overridden = setPlayVariation(iz, 'inside-zone-strong-dt@1', 'playside-guard-to-mike');
    expect(overridden.staffOverrides?.choices['inside-zone-strong-dt@1']).toBe('playside-guard-to-mike');
    const restored = setPlayVariation(overridden, 'inside-zone-strong-dt@1', undefined);
    expect(restored.staffOverrides?.choices?.['inside-zone-strong-dt@1']).toBeUndefined();
  });

  it('tracks single ball ownership & transfer through mesh/throw/whistle, protection edits, youth box threats, and negative package controls', () => {
    // Inside Zone RB mesh & handoff transfer (C -> QB -> RB, single finite ball through whistle)
    const izY53 = setDefensiveFront(practicePlay(zoneEntry, true)!, 'youth-53');
    const liveIz = resolveLivePlay(izY53);
    expect(liveIz.finish?.kind).toBe('run');
    expect(liveIz.jobs[izY53.players.find(p => p.role === 'RB')!.id]).toBeDefined();
    expect(allFilmJobs(izY53, liveIz)).toHaveLength(22);
    for (const t of [0, 0.25, 0.55, 0.85, liveIz.duration]) {
      const f = liveIz.sample(t);
      const m = liveIz.liveMotion!(t);
      expect(f.ball).toBeDefined();
      expect(m.football).toBeDefined();
      expect(Number.isFinite(f.ball!.x) && Number.isFinite(f.ball!.y)).toBe(true);
      expect(f.ball!.x).toBeCloseTo(m.football!.x, 5);
    }
    // Youth 5-3 box threat explicitly surfaced in film jobs (MIKE free inside)
    const mikeJob = allFilmJobs(izY53, liveIz).find(j => j.side === 'defense' && j.label === 'MIKE');
    expect(mikeJob?.job).toMatch(/Free inside fit/i);

    // Slant Flat C -> QB -> release -> catch single ball & altered protection check
    const sf = practicePlay(slantEntry, true)!;
    const liveSf = resolveLivePlay(sf);
    expect(liveSf.finish?.kind).toBe('pass');
    expect(liveSf.finish!.arrival).toBeGreaterThan(liveSf.finish!.release);
    for (const t of [0, liveSf.finish!.readAt, liveSf.finish!.release, liveSf.finish!.arrival, liveSf.duration]) {
      const f = liveSf.sample(t);
      expect(f.ball && Number.isFinite(f.ball.x) && Number.isFinite(f.ball.y)).toBe(true);
    }

    // Altered protection: switching to full-slide on Slant Flat updates protection without inventing an RB checkdown
    const fullSlide = applyProtection(sf, { kind: 'full-slide', side: 'left' });
    const protInspect = inspectPlayV4(fullSlide);
    expect(protInspect.protection?.valid).toBe(true);
    expect(fullSlide.assignments.find(a => a.playerId === fullSlide.players.find(p => p.role === 'RB')!.id)?.kind).toBe('protect');

    // Negative controls: unsupported / conflicting defensive packages fail closed
    const goalLine = setDefensiveFront(sf, 'goal-line-62');
    const refused = setDefensiveCall(goalLine, 'double-fire+tex+opp-et+roll-3');
    expect(refused.defense?.packageId).toBeUndefined();
    const forcedInvalid: PlayDocV4 = {
      ...goalLine,
      defense: { ...goalLine.defense!, packageId: 'double-fire+tex+opp-et+roll-3' as const },
    };
    expect(defensiveCallIssue(forcedInvalid)).toBeDefined();
    expect(isPaused(installCheck(forcedInvalid), '3d')).toBe(true);

    // Pop Warner 8U bans blitz and head-up center on 34-base / youth-53
    const pw8u34 = setDefensiveFront(setJurisdiction(sf, 'pw-8u@2026'), '34-base');
    const pwCheck = installCheck(pw8u34);
    expect(isPaused(pwCheck, '3d')).toBe(true);
    expect(pwCheck.findings.length).toBeGreaterThan(0);

    // Two pressures + simultaneous stunts + rotation on BOTH compatible fronts (nickel-425 & 34-base)
    for (const front of ['nickel-425', '34-base'] as const) {
      const combo = setDefensiveCall(setDefensiveFront(setBall(sf, 'left'), front), 'double-fire+tex+opp-et+roll-3');
      expect(defensiveCallIssue(combo)).toBeUndefined();
      const liveCombo = resolveLivePlay(combo);
      expect(allFilmJobs(combo, liveCombo)).toHaveLength(22);
      expect(liveCombo.finish?.targetId).toBe(combo.players.find(p => p.role === 'Z')!.id);
    }
  });

  it('validates saved revision reload, stale progression invalidation, and unapproved lesson isolation', () => {
    const sf = practicePlay(slantEntry, false)!;
    const xId = sf.players.find(p => p.role === 'X')!.id;
    const zId = sf.players.find(p => p.role === 'Z')!.id;
    const edited = flipPlay(confirmProgression(assignRoute(sf, xId, 'hitch', 7), [xId, zId]));
    const ref1 = saveDraft({ ...edited, name: 'Reload Cert Play' }, { kind: 'new' });
    const loaded1 = readDraft(ref1.id, 1)!;
    expect(loaded1.revision).toBe(1);
    expect(loaded1.read).toHaveLength(2);

    // Route depth edit invalidates stale coach progression
    const depthChanged = setRouteDepth(loaded1, zId, 10);
    expect(depthChanged.read).toEqual([]);
    expect(isPaused(installCheck(depthChanged), 'player-check')).toBe(true);

    // Manual move + mirror twice restores exact start
    const moved = movePlayer(loaded1, xId, { x: loaded1.players.find(p => p.id === xId)!.at.x - 1, y: -0.8 });
    expect(flipPlay(flipPlay(moved)).players.map(p => p.at)).toEqual(moved.players.map(p => p.at));

    // Unapproved pinned lesson remains private from Player role until explicitly approved
    const moment = pinLesson(loaded1, {
      time: 1.06,
      selected: xId,
      three: true,
      camera: 'broadcast',
      teaching: false,
      clean: false,
      hidden: false,
      tactical: false,
      wide: false,
    }, 18);
    expect(moment.approved).toBe(false);
    expect(card(moment, 'Player', 18)).toBeUndefined();

    // Newer saved Rev 2 never mutates already-pinned Rev 1 snapshot
    const ref2 = saveDraft({ ...loaded1, name: 'Reload Cert Play v2' }, { kind: 'stored', id: ref1.id, revision: 1 }, loaded1);
    expect(ref2.revision).toBe(2);
    expect(moment.play.revision).toBe(1);
    expect(moment.play.name).toBe('Reload Cert Play');
  });

  it('keeps separate classroom and install boundaries for Counter, Lead, Power, Punt Coverage and Punt Block without expanding publishing permissions', () => {
    const kinds: UnitKind[] = ['counter', 'lead', 'power', 'punt-coverage', 'punt-block'];
    for (const kind of kinds) {
      for (const mirrored of [false, true]) {
        const model = filmUnit(kind, {}, mirrored, false);
        expect(model.roles).toHaveLength(22);
        expect(new Set(model.roles.map(r => r.qualifiedId ?? `${r.side}/${r.id}`)).size).toBe(22);
        for (const r of model.roles) {
          expect(r.job.trim().length).toBeGreaterThan(0);
          expect(r.key.trim().length).toBeGreaterThan(0);
          expect(r.first.trim().length).toBeGreaterThan(0);
        }
        const s0 = model.sample(0);
        const sEnd = model.sample(model.duration);
        expect(Object.keys(s0.positions)).toHaveLength(22);
        expect(Number.isFinite(s0.ball.x) && Number.isFinite(sEnd.ball.x)).toBe(true);
      }
    }
    // Pop Warner 8U punt safety keeps punt-coverage & punt-block alignment-only even under a live override
    const pwPuntCov = filmUnit('punt-coverage', { jurisdictionId: 'pw-8u@2026', punt_unit_safety_mode: 'live_rush_and_block' }, false, false);
    const pwPuntBlk = filmUnit('punt-block', { jurisdictionId: 'pw-8u@2026', punt_unit_safety_mode: 'live_rush_and_block' }, false, false);
    expect(pwPuntCov.alignmentOnly).toBe(true);
    expect(pwPuntBlk.alignmentOnly).toBe(true);
    // Only the separate V4 calls can start a run. Punt lessons stay classroom-only.
    for (const id of ['counter', 'iso', 'power', 'punt-coverage', 'punt-block']) {
      const call=plays.find(x=>x.id===id);
      if(id.startsWith('punt-')){
        expect(call).toBeUndefined();
        expect(practicePlay({...plays[0],id})).toBeUndefined();
      }else{
        expect(call,id).toBeDefined();
        expect(practicePlay(call!)?.players).toHaveLength(11);
      }
    }
  });
});
