// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { starter } from '../filmInstall';
import { installCheck, installedBlockingNodeId, installedQuestionNodeId, isPaused, resolveStaffPlay, setPlayVariation } from '../installCheck';
import { jurisdictionForPlay } from '../jurisdiction';
import { withPerimeter } from '../perimeter';
import type { PlayDocV4 } from '../playDocumentV4';
import { flipPlay } from '../playEditsV4';
import { createStaffRulebook, setFilmPolicy, setStaffDecision } from '../staffRulebook';
import { clearZoneRelease, newZoneRehearsal, setZoneRelease, zoneReview } from '../zoneRehearsal';

const kind = 'inside-zone';
const stock = withPerimeter(newZoneRehearsal('test'));
const movement = starter(kind, 1);
const team = setFilmPolicy(createStaffRulebook(stock.teamId, stock.ruleProfileId), kind, movement);
const dt = 'inside-zone-strong-dt@1';
const nt = 'inside-zone-strong-nt@1';
const check = (p: PlayDocV4, staff = team) => installCheck(p, {jurisdiction:jurisdictionForPlay(p), staff});

describe.each([stock, flipPlay(stock)])('Inside Zone saved climbs, strength $formation.strength', drawing => {
  it.each([
    ['d2', 'p4', 'p3', 'd6', dt, 'DT-S'],
    ['d3', 'p2', 'p1', 'd7', nt, 'NT'],
  ])('holds the saved climb off %s when movement calls for its partner', (defender, saved, partner, lb, nodeId, role) => {
    const play = setZoneRelease(drawing, defender, saved, lb);
    const before = JSON.stringify(play);
    const result = check(play);
    expect(result.findings).toHaveLength(1);
    const [issue] = result.findings;
    expect(issue).toMatchObject({gate:'G-variation-undecided', ruleLocator:'iz_combo_climber_rule', nodeId});
    expect(issue.playerIds).toEqual(expect.arrayContaining([saved, partner]));
    expect(issue.defenderIds).toEqual(expect.arrayContaining([defender, lb]));
    expect(issue.message).toContain(role);
    expect(issue.question).toContain('Name each climber');
    expect(issue.question).toMatch(/clear/i);
    expect(isPaused(result, '2d')).toBe(false);
    for (const output of ['3d','player-check','print','belt-card','wristband'] as const) expect(isPaused(result, output)).toBe(true);
    expect(installedQuestionNodeId(play, team)).toBeUndefined();
    expect(installedBlockingNodeId(play, team)).toBeUndefined();
    expect(resolveStaffPlay(play, team).releases).toEqual(expect.arrayContaining(play.releases!));
    expect(JSON.stringify(play)).toBe(before);
    const cleared = clearZoneRelease(play, defender);
    expect(check(cleared).findings).toEqual([]);
    expect(resolveStaffPlay(cleared, team).releases).toContainEqual(expect.objectContaining({defenderId:defender, playerId:partner}));
    expect(check(setZoneRelease(drawing, defender, partner, lb)).findings).toEqual([]);
  });

  it('keeps both saved calls under an explicit named policy and distinguishes two conflicting pairs', () => {
    const play = setZoneRelease(setZoneRelease(drawing, 'd2', 'p4', 'd6'), 'd3', 'p2', 'd7');
    expect(check(play).findings.map(f => f.nodeId).sort()).toEqual([dt, nt]);
    const fixed = {...play, installPolicy:starter(kind, 0)};
    expect(check(fixed).findings).toEqual([]);
    const jobs = zoneReview(resolveStaffPlay(fixed, team))!.jobs;
    expect(jobs.p4.secondTarget).toBe('MIKE');
    expect(jobs.p2.secondTarget).toBe('WILL');
    expect(installedQuestionNodeId(fixed, team)).toBe('inside-zone-give@1');
  });

  it('honors play-only movement, deduplicates Ask and named exceptions, and keeps the existing lock hold', () => {
    const play = {...setZoneRelease(drawing, 'd2', 'p4', 'd6'), installPolicy:starter(kind, 2)};
    expect(installCheck(play).findings).toHaveLength(1);
    expect(check(play, setStaffDecision(team, dt, 'ask')).findings).toHaveLength(1);
    expect(check(setPlayVariation(play, dt, 'playside-guard-to-mike')).findings).toHaveLength(1);
    const lock = {...setZoneRelease(drawing, 'd3', 'p1', 'd7'), installPolicy:starter(kind, 2)};
    expect(check(lock).findings).toHaveLength(1);
    expect(isPaused(check(lock), '3d')).toBe(true);
  });
});
