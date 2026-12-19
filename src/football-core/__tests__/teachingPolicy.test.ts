// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { families, rulesByKind, starter, type FilmKind } from '../filmInstall';
import { installCheck, installedQuestionNodeId, isPaused, resolveStaffPlay, setPlayVariation } from '../installCheck';
import { jurisdictionForPlay } from '../jurisdiction';
import type { PlayDocV4 } from '../playDocumentV4';
import { flipPlay } from '../playEditsV4';
import { createStaffRulebook, setFilmPolicy, setStaffDecision, type StaffRulebook } from '../staffRulebook';
import { teachingCheckHeld, teachingHoldsRole, teachingPolicyFor } from '../teachingPolicy';
import { newZoneRehearsal, resolveRehearsal, setZoneRelease, zoneReview } from '../zoneRehearsal';

const kind = 'inside-zone';
const edge = 'inside-zone-edge@1';
const dt = 'inside-zone-strong-dt@1';
const nt = 'inside-zone-strong-nt@1';
const stock = newZoneRehearsal('Hawks');
const empty = createStaffRulebook(stock.teamId, stock.ruleProfileId);
const named = setStaffDecision(setStaffDecision(empty, dt, 'center-to-mike'), nt, 'backside-tackle-to-will');
const check = (play: PlayDocV4, staff: StaffRulebook) => installCheck(play, { staff, jurisdiction: jurisdictionForPlay(play) });

describe('Inside Zone gate and teaching calls', () => {
  it('honors a teaching answer without writing a gate choice', () => {
    const staff = setFilmPolicy(named, kind, starter(kind, 0));
    expect(check(stock, staff).findings).toEqual([]);
    expect(staff.decisions[edge]).toBeUndefined();
  });

  it('honors a free-end gate answer when only the equivalent teaching answer is blank', () => {
    const policy = starter(kind, 0);
    policy.install_options.iz_backside_end_rule.selected = null;
    const staff = setFilmPolicy(setStaffDecision(named, edge, 'unblocked-by-design'), kind, policy);
    expect(check(stock, staff).findings).toEqual([]);
    expect(installedQuestionNodeId(stock, staff)).toBe('inside-zone-give@1');
    expect(policy.install_options.iz_backside_end_rule.selected).toBeNull();
  });

  it('does not use a preset to bypass Ask each time', () => {
    const ask = setFilmPolicy(setStaffDecision(named, edge, 'ask'), kind, starter(kind, 0));
    const hold = check(stock, ask).findings.find(f => f.nodeId === edge);
    expect(hold?.question).toContain('This play only');
    expect(hold?.options).toBeUndefined();
    expect(check(setPlayVariation(stock, edge, 'unblocked-by-design'), ask).findings).toEqual([]);
    expect(ask.decisions[edge]).toEqual({askEveryTime: true});
  });

  it.each([stock, flipPlay(stock)])('holds a movement rule against a fixed play-only exception ($formation.strength)', drawing => {
    const play = setPlayVariation(drawing, dt, 'playside-guard-to-mike');
    const before = JSON.stringify(play);
    const movement = setFilmPolicy(named, kind, starter(kind, 1));
    const conflict = check(play, movement);
    expect(conflict.findings.find(f => f.nodeId === dt)?.question).toMatch(/climber|movement/i);
    for (const output of ['3d','player-check','print','wristband','belt-card'] as const) expect(isPaused(conflict, output)).toBe(true);
    expect(isPaused(conflict, '2d')).toBe(false);
    expect(installedQuestionNodeId(play, movement)).toBeUndefined();
    expect(zoneReview(resolveStaffPlay(play, movement))?.jobs.p4.secondTarget).toBe('MIKE');
    const fixed = setFilmPolicy(movement, kind, starter(kind, 0));
    expect(check(play, fixed).findings).toEqual([]);
    const projected = resolveStaffPlay(play, fixed);
    expect(projected.players.find(p => p.id === 'p4')?.role).toBe(play.formation.strength === 'right' ? 'RG' : 'LG');
    expect(zoneReview(projected)?.jobs.p4.secondTarget).toBe('MIKE');
    expect(resolveRehearsal(projected).jobs.p4.secondTarget).toBe('MIKE');
    const inherit = setPlayVariation(play, dt);
    expect(check(inherit, movement).findings).toEqual([]);
    expect(resolveRehearsal(resolveStaffPlay(inherit, movement)).jobs.p3.secondTarget).toBe('MIKE');
    expect(JSON.stringify(play)).toBe(before);
  });

  it('does not erase a second pair’s assignment or a stored release while a conflict is open', () => {
    const staff = setFilmPolicy(named, kind, starter(kind, 1));
    const saved = setZoneRelease(stock, 'd3', 'p2', 'd7');
    const play = setPlayVariation(saved, dt, 'playside-guard-to-mike');
    const projection = resolveStaffPlay(play, staff);
    expect(projection.releases).toEqual(expect.arrayContaining(saved.releases!));
    expect(resolveRehearsal(projection).jobs.p2.secondTarget).toBe('WILL');
    expect(resolveRehearsal(projection).jobs.p4.secondTarget).toBe('MIKE');
    const specific = setZoneRelease(play, 'd2', 'p3', 'd6');
    expect(resolveStaffPlay(specific, staff).releases).toEqual(specific.releases);
    expect(isPaused(check(specific, staff), '3d')).toBe(true);
  });

  it('cannot hide Ask or play-only calls by removing the nose combo or blocking the end', () => {
    const lock = setFilmPolicy(named, kind, starter(kind, 2));
    for (const [id, choice] of [[edge, 'unblocked-by-design'], [nt, 'backside-guard-to-will']]) {
      for (const result of [check(stock, setStaffDecision(lock, id, 'ask')), check(setPlayVariation(stock, id, choice), lock)]) {
        expect(result.findings).toContainEqual(expect.objectContaining({nodeId: id, ruleLocator: 'iz_backside_end_rule'}));
        expect(isPaused(result, '3d')).toBe(true);
      }
    }
    expect(check(stock, lock).findings).toEqual([]);
    expect(resolveRehearsal(resolveStaffPlay(stock, lock)).jobs.p1.target).toBe('DE-W');
    expect(teachingPolicyFor(stock, lock, kind).install_options.iz_backside_end_rule.selected).toBe('lock_emol_with_bst');
  });

  it.each([dt, nt])('keeps an explicit Ask on %s when the movement example supplies the climb', id => {
    const staff = setFilmPolicy(setStaffDecision(named, id, 'ask'), kind, starter(kind, 1));
    const result = check(stock, staff);
    expect(result.findings).toContainEqual(expect.objectContaining({nodeId: id, ruleLocator: 'iz_combo_climber_rule'}));
    expect(teachingCheckHeld(teachingPolicyFor(stock, staff, kind), result)).toBe(true);
    expect(isPaused(result, 'print')).toBe(true);
  });
});

describe('Scoped teaching policy and role readiness', () => {
  it('shows only a compatible free-end choice and never attaches a fallback to a drawing', () => {
    const staff = setStaffDecision(named, edge, 'unblocked-by-design');
    for (const play of [stock, flipPlay(stock)]) {
      const effective = teachingPolicyFor(play, staff, kind);
      expect(effective.install_options).toEqual({
        iz_combo_climber_rule: {selected: null}, iz_backside_end_rule: {selected: 'unblocked_by_design'},
        iz_rb_aiming_landmark: {selected: null}, iz_rpo_attachment_mode: {selected: null},
      });
      expect(resolveStaffPlay(play, staff).installPolicy).toBeUndefined();
      expect(installedQuestionNodeId(play, staff)).toBe('inside-zone-give@1');
      expect(teachingHoldsRole(effective,'QB')).toBe(true);
      expect(teachingHoldsRole(effective,'DE-W')).toBe(false);
    }
    expect(staff.filmPolicies).toBeUndefined();
    expect(teachingPolicyFor(newZoneRehearsal('Hawks', 'weak'), staff, kind)).toEqual(starter(kind, 3));
    expect(teachingPolicyFor(stock, setStaffDecision(staff, edge, 'ask'), kind)).toEqual(starter(kind, 3));
  });

  it('prefers play calls, preserves wording and rejects stale authority', () => {
    const staff = setFilmPolicy(setStaffDecision(named, edge, 'unblocked-by-design'), kind, starter(kind, 1));
    const local = starter(kind, 0);
    local.install_options.iz_backside_end_rule = {selected: null, custom_cue_en: 'Free end', custom_cue_es: 'Ala libre'};
    const play = {...stock, installPolicy: local};
    const effective = teachingPolicyFor(play, staff, kind);
    expect(effective.install_options.iz_combo_climber_rule.selected).toBe('fixed_named_climber');
    expect(effective.install_options.iz_backside_end_rule).toEqual({selected: 'unblocked_by_design'});
    expect(local.install_options.iz_backside_end_rule).toEqual({selected: null, custom_cue_en: 'Free end', custom_cue_es: 'Ala libre'});
    expect(teachingPolicyFor(stock, {...staff, teamId: 'Owls'}, kind)).toEqual(starter(kind, 3));
    expect(teachingPolicyFor(stock, {...staff, jurisdictionId: 'unknown@1'}, kind)).toEqual(starter(kind, 3));
    const answered = setPlayVariation(stock, edge, 'unblocked-by-design');
    expect(teachingPolicyFor(answered, empty, kind).install_options.iz_backside_end_rule.selected).toBe('unblocked_by_design');
    expect(teachingPolicyFor({...answered, teamId: 'Owls'}, empty, kind)).toEqual(starter(kind, 3));
    const stale = {...stock, installPolicy: starter('slant-flat', 0)};
    expect(teachingPolicyFor(stale, staff, kind)).toEqual(starter(kind, 3));
    expect(isPaused(check(stale, staff), '3d')).toBe(true);
  });

  it('separates an unrelated missing film choice from a global hold, even with identical rule locators', () => {
    const policy = starter(kind, 0);
    policy.install_options.iz_backside_end_rule.selected = null;
    policy.install_options.iz_rb_aiming_landmark.selected = null;
    const staff = setFilmPolicy(setStaffDecision(named, edge, 'unblocked-by-design'), kind, policy);
    const effective = teachingPolicyFor(stock, staff, kind);
    const result = check(stock, staff);
    expect(teachingCheckHeld(effective, result)).toBe(false);
    expect(teachingHoldsRole(effective, 'RB')).toBe(true);
    expect(teachingHoldsRole(effective, 'C')).toBe(false);
    expect(teachingCheckHeld(effective, {...result, weakest: 'rejected'})).toBe(true);
    const ask = setStaffDecision(staff, edge, 'ask');
    expect(teachingCheckHeld(teachingPolicyFor(stock, ask, kind), check(stock, ask))).toBe(true);
    const lock = setFilmPolicy(setStaffDecision(named, edge, 'ask'), kind, starter(kind, 2));
    expect(teachingCheckHeld(policy, check(stock, lock))).toBe(true);
  });

  it.each(Object.keys(families) as FilmKind[])('uses only matching roles for missing choices on %s', family => {
    const policy = teachingPolicyFor(stock, empty, family);
    expect(policy).toEqual(starter(family, 3));
    const first = rulesByKind[family][0].roles[0];
    expect(teachingHoldsRole(policy, first)).toBe(true);
    expect(teachingHoldsRole(policy, 'not-a-role')).toBe(false);
    if (family.startsWith('punt-')) {
      expect(teachingHoldsRole(policy, 'K-99')).toBe(true);
      expect(teachingHoldsRole(policy, 'R-99')).toBe(true);
      expect(teachingHoldsRole(policy, 'K')).toBe(false);
    }
  });
});
