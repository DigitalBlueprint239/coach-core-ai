// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { RULE_NODES, type FootballRuleNode } from '../ruleNode';
import { createStaffRulebook, exportStaffRulebook, importStaffRulebook, resolveTerm, resolveVariation,
  type SideOfBall, type StaffRulebook } from '../staffRulebook';
import { applyTerminology, labelFor } from '../terminology';

function season(year: string, star: string, six: string): StaffRulebook['seasons'][string] {
  const term = (side: SideOfBall, canonicalId: string, name: string) => ({ side, canonicalId, term: name, season: year });
  return {
    terminology: {
      offense: { right: term('offense', 'right', 'Rip') },
      defense: { rotate: term('defense', 'rotate', 'Rip'), [star]: term('defense', star, 'Star') },
      'special-teams': {},
    },
    routeNumbers: { 6: six },
    dlTechniqueLabels: {},
    strength: { order: ['field'], tieBreak2x2: ['call'], warnFrontCoverageMismatch: true },
    callGrammar: { order: ['formation', 'concept'], separator: ' ' },
  };
}

function staff(teamId: string, six = 'dig') {
  const rb = createStaffRulebook(teamId, 'eleven-player@1');
  rb.seasons = { '2025': season('2025', 'SS', six), '2026': season('2026', 'SAM', six) };
  return rb;
}

describe('T-17 Scoped staff terminology', () => {
  it('resolves Rip by side and a route number by staff without interpreting Cover 6 as a route', () => {
    const a = staff('A'), b = staff('B', 'drag');
    expect(resolveTerm(a, '2026', 'offense', ' RIP ')).toMatchObject({ canonicalId: 'right' });
    expect(resolveTerm(a, '2026', 'defense', 'Rip')).toMatchObject({ canonicalId: 'rotate' });
    expect(resolveTerm(a, '2026', 'offense', '6')).toMatchObject({ canonicalId: 'dig' });
    expect(resolveTerm(b, '2026', 'offense', '6')).toMatchObject({ canonicalId: 'drag' });
    for (const word of ['6', 'Cover 6']) {
      expect(resolveTerm(a, '2026', 'defense', word)).toEqual({ gate: 'G-variation-undecided', reason: 'unknown-term' });
    }
    expect(resolveTerm(a, '2026', 'special-teams', 'Rip')).toHaveProperty('reason', 'unknown-term');
  });

  it('keeps Star scoped by season, retaining the legacy presentation signatures', () => {
    const rb = staff('A');
    expect(resolveTerm(rb, '2025', 'defense', 'Star')).toMatchObject({ canonicalId: 'SS' });
    expect(resolveTerm(rb, '2026', 'defense', 'Star')).toMatchObject({ canonicalId: 'SAM' });
    expect(labelFor('SS', rb, '2025', 'defense')).toBe('Star');
    expect(labelFor('SS', rb, '2026', 'defense')).toBe('SS');
    expect(applyTerminology('SAM and SS', rb, '2026', 'defense')).toBe('Star and SS');
    expect(applyTerminology('SAM and SS', rb, '2026', 'offense')).toBe('SAM and SS');
    expect(applyTerminology('SAM and SS', { SS: 'Rover' })).toBe('SAM and Rover');
  });

  it('requires disambiguation rather than picking the first matching alias', () => {
    const rb = staff('A');
    rb.seasons['2026'].terminology.defense.rotate.aliases = ['Star'];
    expect(resolveTerm(rb, '2026', 'defense', 'Star')).toEqual({ gate: 'G-variation-undecided', reason: 'ambiguous-term' });
    expect(labelFor('SAM', rb, '2026', 'defense')).toBe('SAM');
  });
});

describe('T-18 Coach-owned rulebook', () => {
  it('round trips team choices and terminology and rejects malformed imports', () => {
    const rb = staff('A');
    rb.decisions['inside-zone-edge@1'] = { askEveryTime: true };
    rb.decisions['slant-flat-cover-2@1'] = { variationId: 'corner' };
    const raw = exportStaffRulebook(rb);
    expect(importStaffRulebook(raw)).toEqual(rb);
    expect(() => importStaffRulebook(raw.replace('"season": "2025"', '"season": "2026"'))).toThrow();
    expect(() => importStaffRulebook(raw.replace('"askEveryTime": true', '"askEveryTime": false'))).toThrow();
    expect(() => importStaffRulebook(raw.replace('"offense": {', '"__proto__": {'))).toThrow();
  });

  it('orders play, team, then genuinely reviewed default without changing a frozen node', () => {
    const rb = staff('A');
    const node: FootballRuleNode = structuredClone(RULE_NODES['slant-flat-cover-2@1']);
    const point = node.decisionPoint!;
    point.defaultVariationId = 'corner';
    expect(resolveVariation(node, rb)).toBeUndefined();
    point.variations[0].verification = {
      status: 'coach_reviewed', evidence: [],
      reviews: [{ reviewerId: 'Casey Example', reviewCredential: 'hs-position-coach', reviewedAt: '2026-01-01' }],
    };
    expect(resolveVariation(node, rb)?.id).toBe('corner');
    rb.decisions[point.id] = { askEveryTime: true };
    expect(resolveVariation(node, rb)).toBeUndefined();
    rb.decisions[point.id] = { variationId: 'linebacker' };
    expect(resolveVariation(node, rb)?.id).toBe('linebacker');
    expect(resolveVariation(node, rb, 'corner')?.id).toBe('corner');
    expect(resolveVariation(node, rb, 'retired')).toBeUndefined();
    expect(RULE_NODES[node.id].decisionPoint!.variations[0].verification.status).toBe('draft');
  });
});
