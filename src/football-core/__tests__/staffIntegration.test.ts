// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { installCheck, installedQuestionNodeId, isPaused, resolveStaffPlay, setPlayVariation } from '../installCheck';
import { jurisdictionForPlay, resolveJurisdiction } from '../jurisdiction';
import { installPass } from '../passInstall';
import { createPlayDocV4, validatePlayDocV4, type PlayDocV4 } from '../playDocumentV4';
import { flipPlay, setDefense, setMotion } from '../playEditsV4';
import { setJurisdiction, setJerseyNumber, setMotionTiming } from '../profileEdits';
import { applyProtection } from '../protection';
import { RULE_NODES } from '../ruleNode';
import { answerGate, createStaffRulebook, exportStaffRulebook, importStaffRulebook, restoreStaffRulebook, resolveTerm,
  setStaffDecision, setStaffTerm, type StaffRulebook } from '../staffRulebook';
import { labelFor } from '../terminology';
import { newZoneRehearsal, setZoneRelease, zoneReview } from '../zoneRehearsal';

function numbered(play: PlayDocV4) {
  return play.players.reduce((p, player, i) => setJerseyNumber(p, player.id, i < 5 ? i + 55 : i + 1), play);
}

const check = (play: PlayDocV4, staff: StaffRulebook) => installCheck(play, { staff, jurisdiction: jurisdictionForPlay(play) });
const edge = 'inside-zone-edge@1';
const dt = 'inside-zone-strong-dt@1';
const nt = 'inside-zone-strong-nt@1';
const key = 'slant-flat-cover-2@1';
const highSchool = 'nfhs-11@2026';
function staffFor(profile: string) {
  let staff = createStaffRulebook('Hawks', profile);
  staff = setStaffDecision(staff, edge, 'unblocked-by-design');
  staff = setStaffDecision(staff, dt, 'center-to-mike');
  return setStaffDecision(staff, nt, 'backside-tackle-to-will');
}
function slantFlat() {
  const formation = SPREAD_FORMATIONS.find(f => f.id === 'doubles')!;
  const drawing = createPlayDocV4('Hawks', formation);
  return applyProtection(installPass(setDefense(drawing, 'cover-2'), 'slant-flat'), {kind:'half-slide', side:'right'});
}

describe('Staff Rulebook and competition integration', () => {
  it('restores v1 notebooks intact and advances beyond either revision on explicit restore', () => {
    const v1 = createStaffRulebook('Hawks', 'eleven-player@1');
    const answered = staffFor(v1.jurisdictionId);
    expect(importStaffRulebook(exportStaffRulebook(v1), v1)).toEqual(v1);
    const snapshot = JSON.stringify(answered);
    const restored = restoreStaffRulebook(v1, snapshot);
    expect(restored.version).toBe(5);
    expect(restored.id).toBe('staff-Hawks@5');
    expect(restored.decisions).toEqual(answered.decisions);
    expect(restoreStaffRulebook(restored, snapshot).version).toBe(6);
    expect(JSON.stringify(answered)).toBe(snapshot);
    expect(() => importStaffRulebook(snapshot, { ...v1, teamId: 'Other' })).toThrow(/team/);
    expect(() => restoreStaffRulebook({ ...v1, jurisdictionId: highSchool }, snapshot)).toThrow(/competition/);
  });

  it('rejects invalid decision versions, stale choices, undocumented approval fields and ambiguous terms', () => {
    const rb = staffFor(highSchool);
    for (const invalid of [
      { ...rb, version: rb.version + 1 }, { ...rb, verification: {} },
      { ...rb, jurisdictionId: 'unknown@1' },
      { ...rb, decisions: { 'inside-zone-edge@99': { variationId: 'unblocked-by-design' } } },
      { ...rb, decisions: { [edge]: { variationId: 'zone-read' } } },
      { ...rb, decisions: { [edge]: { variationId: 'unblocked-by-design', askEveryTime: true } } },
    ]) expect(() => importStaffRulebook(JSON.stringify(invalid))).toThrow();
    const labeled = setStaffTerm(rb, '2026', 'offense', 'X', 'Falcon');
    expect(() => setStaffTerm(labeled, '2026', 'offense', 'Y', '  fAlCoN  ')).toThrow(/Ambiguous/);
    const renamed = setStaffTerm(labeled, '2026', 'offense', 'Y', 'Eagle');
    renamed.seasons['2026'].terminology.offense.Y.aliases = ['falcon'];
    expect(() => importStaffRulebook(exportStaffRulebook(renamed))).toThrow(/Ambiguous/);
    expect(resolveTerm(renamed, '2026', 'offense', 'Falcon')).toHaveProperty('reason', 'ambiguous-term');
    expect(() => setStaffTerm(labeled, '2026', 'defense', '__proto__', 'Star')).toThrow();
    expect(() => setStaffDecision(rb, edge, 'not-an-option')).toThrow(/supported/);
  });

  it('edits terms and clears a decision without bleeding across seasons or sides', () => {
    const initial = staffFor(highSchool);
    let rb = setStaffTerm(initial, '2026', 'defense', 'SAM', 'Star');
    rb = setStaffTerm(rb, '2026', 'offense', 'Y', 'Star');
    rb = setStaffTerm(rb, '2025', 'defense', 'SS', 'Star');
    expect(resolveTerm(rb, '2026', 'offense', 'Star')).toHaveProperty('canonicalId', 'Y');
    expect(labelFor('SAM', rb, '2026', 'defense')).toBe('Star');
    expect(labelFor('SAM', rb, '2025', 'defense')).toBe('SAM');
    expect(setStaffTerm(rb, '2026', 'offense', 'Y', 'Star')).toBe(rb);
    rb = setStaffTerm(rb, '2026', 'defense', 'SAM', '');
    expect(labelFor('SAM', rb, '2026', 'defense')).toBe('SAM');
    expect(labelFor('SS', rb, '2025', 'defense')).toBe('Star');
    expect(setStaffDecision(rb, edge).decisions[edge]).toBeUndefined();
    expect(setStaffDecision(rb, edge, 'ask').decisions[edge]).toEqual({ askEveryTime: true });
    expect(importStaffRulebook(exportStaffRulebook(rb))).toEqual(rb);
    expect(initial.seasons).toEqual({});
    expect(initial.decisions).toEqual(rb.decisions);
  });

  it.each([highSchool, 'tx-uil-11@2026', 'ncaa-11@2026', 'pw-11@2026'])(
    'replays both orientations with a reloaded %s staff book without changing the play', profile => {
      const call = numbered(setJurisdiction(newZoneRehearsal('Hawks'), profile));
      expect(call.ruleProfileId).toBe(profile);
      const source = JSON.stringify(call);
      const rb = importStaffRulebook(exportStaffRulebook(staffFor(profile)));
      for (const play of [call, flipPlay(call)]) {
        expect(check(play, rb).findings).toEqual([]);
        expect(installedQuestionNodeId(play, rb)).toBe('inside-zone-give@1');
        expect(zoneReview(resolveStaffPlay(play, rb))?.jobs.p3.secondTarget).toBe('MIKE');
      }
      expect(JSON.stringify(call)).toBe(source);
      expect(check(call, staffFor('eleven-player@1')).findings.filter(f => f.gate === 'G-climb-unassigned')).toHaveLength(2);
      expect(isPaused(check(call, setStaffDecision(rb, edge, 'ask')), '3d')).toBe(true);
    });

  it('holds a nickname colliding with an unchanged role only on the affected side and season', () => {
    const play = numbered(setJurisdiction(newZoneRehearsal('Hawks'), highSchool));
    const old = setStaffTerm(staffFor(highSchool), '2025', 'defense', 'SAM', 'MIKE');
    const cross = setStaffTerm(old, '2026', 'offense', 'Y', 'MIKE');
    expect(check(play, cross).findings).toEqual([]);
    const clash = setStaffTerm(cross, '2026', 'defense', 'SAM', 'Mike');
    expect(check(play, clash).findings[0]).toMatchObject({
      gate:'G-variation-undecided', message:expect.stringMatching(/same defense name/),
    });
    expect(isPaused(check(play, clash), 'print')).toBe(true);
  });

  it('keeps an ask-each-time preference after answering an individual drawing', () => {
    const play = numbered(setJurisdiction(slantFlat(), highSchool));
    const undecided = staffFor(highSchool);
    const question = check(play, undecided).findings[0];
    const ask = setStaffDecision(undecided, key, 'ask');
    expect(answerGate(ask, question, question.options![0])).toBe(ask);
    const held = check(play, ask).findings[0];
    expect(held.options).toBeUndefined();
    expect(held.question).toContain('This play only');
    expect(check(setPlayVariation(play, key, 'corner'), ask).findings).toEqual([]);
    expect(check(play, ask).findings).toEqual([held]);
  });

  it('respects per-play exceptions and explicit releases, holding unsupported variants after save, flip and profile change', () => {
    const rb = setStaffDecision(staffFor(highSchool), key, 'linebacker');
    const play = numbered(setJurisdiction(slantFlat(), highSchool));
    expect(isPaused(check(play, rb), '3d')).toBe(true);
    const preset = setPlayVariation(play, key, 'corner');
    expect(validatePlayDocV4(preset)).toEqual([]);
    for (const edited of [JSON.parse(JSON.stringify(preset)), flipPlay(preset)]) {
      expect(check(edited, rb).findings).toEqual([]);
      expect(installedQuestionNodeId(edited, rb)).toBe('slant-flat@1');
    }
    expect(setPlayVariation(preset, key)).not.toHaveProperty('staffOverrides');
    expect(setJurisdiction(preset, 'pw-11@2026')).not.toHaveProperty('staffOverrides');
    const run = numbered(setJurisdiction(newZoneRehearsal('Hawks'), highSchool));
    const override = setPlayVariation(run, dt, 'playside-guard-to-mike');
    expect(zoneReview(resolveStaffPlay(override, rb))?.jobs.p4.secondTarget).toBe('MIKE');
    const explicit = setZoneRelease(override, 'd2', 'p3', 'd6');
    expect(zoneReview(resolveStaffPlay(explicit, rb))?.jobs.p3.secondTarget).toBe('MIKE');
    expect(rb.decisions[dt]).toEqual({ variationId: 'center-to-mike' });
    expect(RULE_NODES[dt].verification.status).toBe('draft');
  });

  it('cannot bypass active jurisdiction, team, stored override, jersey or motion checks with a weaker context', () => {
    const rb = setStaffDecision(staffFor(highSchool), key, 'corner');
    const play = numbered(setJurisdiction(slantFlat(), highSchool));
    const another = { ...setPlayVariation(play, key, 'corner'), teamId: 'Owls' };
    expect(validatePlayDocV4(another).join(' ')).toMatch(/Staff choices/);
    expect(isPaused(check(another, rb), '3d')).toBe(true);
    const bad = setJerseyNumber(play, 'p8', 64);
    const result = installCheck(bad, { staff:rb, jurisdiction:resolveJurisdiction('pw-11@2026') });
    expect(result.findings.map(f => f.ruleLocator)).toEqual(expect.arrayContaining(['profile-mismatch','receiver-number']));
    expect(isPaused(result, '2d')).toBe(false);
    expect(isPaused(result, '3d')).toBe(true);
    const motion = setMotionTiming(setMotion(play, 'p8', 'jet'), 'p8', {
      startsAt:-3, endsAt:-2, inMotionAtSnap:false,
    });
    expect(isPaused(check(motion, rb), '3d')).toBe(true);
    expect(installedQuestionNodeId(motion, rb)).toBeUndefined();
  });
});
