// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { SPREAD_FORMATIONS } from '../content/formations.spread';
import { installCheck, installedBlockingNodeId, installedQuestionNodeId, isPaused, resolveStaffPlay } from '../installCheck';
import { jurisdictionForPlay } from '../jurisdiction';
import { installPass } from '../passInstall';
import { createPlayDocV4, type PlayDocV4 } from '../playDocumentV4';
import { flipPlay, setDefense, setRouteDepth } from '../playEditsV4';
import { setHot, setRotation, togglePressure } from '../pressure';
import { applyProtection } from '../protection';
import { RULE_NODES } from '../ruleNode';
import { answerGate, createStaffRulebook, type StaffRulebook } from '../staffRulebook';
import { newZoneRehearsal, setZoneRelease, zoneReview } from '../zoneRehearsal';

const team = () => createStaffRulebook('A', 'eleven-player@1');
const zone = () => newZoneRehearsal('A');
function pass() {
  const base = createPlayDocV4('A', SPREAD_FORMATIONS.find(f => f.id === 'doubles')!);
  return applyProtection(installPass(setDefense(base, 'cover-3'), 'slant-flat'), { kind: 'half-slide', side: 'right' });
}
const check = (play: PlayDocV4, staff: StaffRulebook) => installCheck(play, { jurisdiction: jurisdictionForPlay(play), staff });

function choose(play: PlayDocV4, staff: StaffRulebook, label: string) {
  const finding = check(play, staff).findings.find(f => f.options?.includes(label));
  expect(finding, label).toBeDefined();
  return answerGate(staff, finding!, label);
}

function installZone(play: PlayDocV4) {
  let rb = team();
  for (const label of ['C to MIKE', 'LT to WILL', 'Leave DE-W unblocked by design']) rb = choose(play, rb, label);
  return rb;
}

describe('T-18 Staff decisions and stop-and-ask gates', () => {
  it('blocks unsupported assignments everywhere except the drawing', () => {
    const play = zone();
    const result = installCheck(play);
    expect(result.findings.filter(f => f.gate === 'G-climb-unassigned')).toHaveLength(2);
    expect(result.findings.find(f => f.gate === 'G-unowned-defender')).toMatchObject({ defenderIds: ['d4'] });
    for (const channel of ['3d', 'player-check', 'print', 'wristband', 'belt-card'] as const) {
      expect(isPaused(result, channel)).toBe(true);
    }
    expect(isPaused(result, '2d')).toBe(false);
    expect(installedQuestionNodeId(play)).toBeUndefined();
    expect(installedBlockingNodeId(play)).toBeUndefined();
    // @ts-expect-error A finding must never disable the editable sheet.
    expect(result.findings[0].pauses.includes('2d')).toBe(false);
  });

  it('projects only explicit choices, including the mirrored call, without changing the play or promoting a node', () => {
    const play = zone();
    const before = structuredClone(play);
    const registry = structuredClone(RULE_NODES);
    const staff = installZone(play);
    expect(staff.version).toBe(4);
    expect(staff.decisions).toEqual({
      'inside-zone-strong-dt@1': { variationId: 'center-to-mike' },
      'inside-zone-strong-nt@1': { variationId: 'backside-tackle-to-will' },
      'inside-zone-edge@1': { variationId: 'unblocked-by-design' },
    });
    for (const drawing of [play, flipPlay(play)]) {
      expect(check(drawing, staff)).toMatchObject({ findings: [], weakest: 'draft' });
      const projection = resolveStaffPlay(drawing, staff);
      expect(zoneReview(projection)?.jobs.p3.secondTarget).toBe('MIKE');
      expect(zoneReview(projection)?.jobs.p1.secondTarget).toBe('WILL');
      expect(installedQuestionNodeId(drawing, staff)).toBe('inside-zone-give@1');
      expect(installedBlockingNodeId(drawing, staff)).toBe('inside-zone-blocking@1');
    }
    expect(play).toEqual(before);
    expect(RULE_NODES).toEqual(registry);
    expect(Object.values(RULE_NODES).every(n => Object.isFrozen(n.verification) && n.verification.status === 'draft')).toBe(true);
  });

  it('honors a per-play release over the team rule and never carries choices to a different team or profile', () => {
    const play = zone();
    const staff = installZone(play);
    const special = setZoneRelease(play, 'd2', 'p4', 'd6');
    expect(zoneReview(resolveStaffPlay(special, staff))?.jobs.p4.secondTarget).toBe('MIKE');
    const finding = installCheck(play).findings[0];
    expect(answerGate(staff, finding, 'guessed')).toBe(staff);
    for (const other of [{ ...staff, teamId: 'B' }, { ...staff, jurisdictionId: 'pw-8u@2026' }]) {
      expect(answerGate(other, finding, finding.options![0])).toBe(other);
      expect(check(play, other).findings).toEqual(installCheck(play).findings);
      expect(resolveStaffPlay(play, other)).toBe(play);
    }
  });

  it('revalidates the front instead of animating a stale choice', () => {
    const play = zone();
    const staff = installZone(play);
    play.defense!.defenders.find(d => d.role === 'MIKE')!.at.x = 8;
    expect(isPaused(check(play, staff), '3d')).toBe(true);
    expect(installedQuestionNodeId(play, staff)).toBeUndefined();
    expect(isPaused(installCheck(newZoneRehearsal('A', 'weak')), '3d')).toBe(true);
  });

  it('does not turn a free-form combination, an RPO or an unsupported look into a rehearsed call', () => {
    const drawing = createPlayDocV4('A', SPREAD_FORMATIONS.find(f => f.id === 'doubles')!);
    expect(installedQuestionNodeId(drawing)).toBeUndefined();
    expect(isPaused(installCheck(drawing), 'print')).toBe(false);
    const combo: PlayDocV4 = { ...drawing, assignments: [{ kind: 'block', playerId: 'p1', rule: 'combo' }] };
    expect(installCheck(combo).findings[0].gate).toBe('G-climb-unassigned');
    const rpo: PlayDocV4 = { ...pass(), concept: { id: 'uninstalled@1', family: 'rpo' } };
    const unsupported = setDefense(zone(), 'cover-0');
    for (const play of [combo, rpo, unsupported]) {
      const result = installCheck(play);
      expect(isPaused(result, '3d')).toBe(true);
      expect(isPaused(result, '2d')).toBe(false);
      expect(installedQuestionNodeId(play)).toBeUndefined();
    }
  });

  it('forwards a post-shift eligibility check without overwriting the original drawing', () => {
    const play = pass();
    const x = play.players.find(p => p.role === 'X')!;
    const h = play.players.find(p => p.role === 'H')!;
    const result = installCheck(play, {
      jurisdiction: jurisdictionForPlay(play), playId: 'stored-1',
      timeline: { snapAt: 3, moves: [{ playerId: h.id, startsAt: 0, endsAt: 1, at: { x: x.at.x - 1, y: 0 }, onLine: true }] },
    });
    expect(result.playId).toBe('stored-1');
    expect(result.findings).toContainEqual(expect.objectContaining({ gate: 'G-jurisdiction', ruleLocator: 'covered-receiver', playerIds: [x.id] }));
    expect(h.onLine).toBe(false);
  });

  it('requires the staff Cover 2 variant after rotation and never substitutes a corner for an unsupported LB key', () => {
    const installed = pass();
    expect(installedQuestionNodeId(installed)).toBe('slant-flat@1');
    const play = setRotation(installed, 'cover-2');
    const before = installCheck(play);
    expect(before.findings.map(f => f.gate)).toEqual(['G-variation-undecided']);
    expect(before.findings[0].pauses).toEqual(['player-check', 'wristband', 'belt-card']);
    expect(installedQuestionNodeId(play)).toBeUndefined();
    const staff = choose(play, team(), 'Read CB-S and check SAM inside');
    expect(installedQuestionNodeId(play, staff)).toBe('slant-flat@1');
    const alternative = choose(play, team(), 'Linebacker key — hold for a different install');
    expect(installedQuestionNodeId(play, alternative)).toBeUndefined();
    expect(isPaused(check(play, alternative), '3d')).toBe(true);
  });

  it('invalidates the answer on a route edit and counts a free rusher until the coach sets a valid hot answer', () => {
    const p = pass();
    const id = p.players.find(x => x.role === 'Z')!.id;
    const edited = setRouteDepth(p, id, 8);
    const result = installCheck(edited);
    expect(result.findings.find(f => f.gate === 'G-read-cleared')?.pauses).toEqual(['player-check', 'wristband']);
    expect(installedQuestionNodeId(edited)).toBeUndefined();
    const sam = p.defense!.defenders.find(d => d.role === 'SAM')!.id;
    const pressure = togglePressure(p, sam);
    expect(installCheck(pressure).findings).toContainEqual(expect.objectContaining({ gate: 'G-unowned-defender', defenderIds: [sam] }));
    const hot = setHot(pressure, sam, id);
    expect(isPaused(installCheck(hot), '3d')).toBe(false);
    expect(installedQuestionNodeId(hot)).toBeUndefined();
  });
});
