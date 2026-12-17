import type { GateFinding } from './gateTypes';
import type { JurisdictionId } from './jurisdiction';
import { reviewedNode, RULE_NODES, type FootballRuleNode } from './ruleNode';

export type SideOfBall = 'offense' | 'defense' | 'special-teams';
export type StrengthRule = 'field' | 'boundary' | 'open' | 'tight-end' | 'passing-strength' | 'back' | 'call' | 'formation-count';
export interface TermEntry { canonicalId: string; term: string; aliases?: string[]; playerText?: string; season: string; side: SideOfBall }
export interface StaffRulebook {
  id: string; teamId: string; version: number; jurisdictionId: JurisdictionId;
  seasons: Record<string, {
    terminology: Record<SideOfBall, Record<string, TermEntry>>;
    routeNumbers?: Record<number, string>;
    holeNumbering?: { scheme: 'even-right' | 'even-left' | 'wing-t' | 'custom'; map?: Record<string, string> };
    dlTechniqueLabels: Record<string, string>;
    strength: { order: StrengthRule[]; tieBreak2x2: StrengthRule[]; warnFrontCoverageMismatch: boolean };
    callGrammar: { order: Array<'formation' | 'strength' | 'motion' | 'protection' | 'concept' | 'tag'>; separator: ' ' | '-' };
    callSheetPresets?: Array<{ id: string; situations: string[]; columns: number; source: 'wristband' | 'call-sheet' | 'belt-card' }>;
  }>;
  decisions: Record<string, { variationId: string } | { askEveryTime: true }>;
  provenance: { createdBy: string; acceptedAiSuggestions?: string[] };
}

export function createStaffRulebook(teamId: string, jurisdictionId: JurisdictionId): StaffRulebook {
  return {
    id: 'staff-' + teamId + '@1', version: 1, teamId, jurisdictionId,
    seasons: {}, decisions: {}, provenance: { createdBy: teamId },
  };
}

type TermGate = { gate: 'G-variation-undecided'; reason: 'unknown-term' | 'ambiguous-term' };
const normalize = (s: string) => s.trim().toLowerCase();

/** The canonical route number map belongs to offense only. A shared alias must never break a tie. */
export function resolveTerm(rb: StaffRulebook, season: string, side: SideOfBall, term: string): TermEntry | TermGate {
  const search = normalize(term);
  const year = rb.seasons[season];
  const entries = Object.entries(year?.terminology?.[side] ?? {});
  const matches = new Map<string, TermEntry>();
  for (const [key, e] of entries) {
    if (search && e.side === side && e.season === season &&
        [key, e.canonicalId, e.term, ...(e.aliases ?? [])].some(t => normalize(t) === search)) {
      matches.set(e.canonicalId, e);
    }
  }
  if (side === 'offense' && /^(0|[1-9]\d*)$/.test(search)) {
    const id = year?.routeNumbers?.[Number(search)];
    if (id) {
      const entry = entries.find(([,e]) => e.side === side && e.season === season && e.canonicalId === id)?.[1];
      matches.set(id, entry ?? { canonicalId: id, term: id, season, side });
    }
  }
  if (matches.size === 1) return [...matches.values()][0];
  return { gate: 'G-variation-undecided', reason: matches.size ? 'ambiguous-term' : 'unknown-term' };
}

/** Unsupported explicit choices and askEveryTime suppress even a reviewed default. */
export function resolveVariation(node: FootballRuleNode, staff?: StaffRulebook, playOverride?: string) {
  const point = node.decisionPoint;
  if (!point) return;
  const choice = staff?.decisions[point.id];
  const find = (id?: string) => point.variations.find(v => v.id === id);
  if (playOverride !== undefined) return find(playOverride);
  if (choice) return 'variationId' in choice ? find(choice.variationId) : undefined;
  const fallback = find(point.defaultVariationId);
  return fallback && reviewedNode(fallback.verification) ? fallback : undefined;
}

/** Only options bound to this finding may become a team convention. Rule violations
 * and missing assignments without a safe resolution must be fixed in the editor. */
export function answerGate(rb: StaffRulebook, finding: GateFinding, option: string): StaffRulebook {
  if (!finding.nodeId || finding.teamId !== rb.teamId || finding.jurisdictionId !== rb.jurisdictionId) return rb;
  const point = RULE_NODES[finding.nodeId]?.decisionPoint;
  const index = finding.options?.indexOf(option) ?? -1;
  const variationId = finding.optionIds?.[index];
  if (!point || !variationId || !point.variations.some(v => v.id === variationId)) return rb;
  const prior = rb.decisions[point.id];
  if (prior && 'variationId' in prior && prior.variationId === variationId) return rb;
  const version = rb.version + 1;
  return {
    ...rb, version, id: 'staff-' + rb.teamId + '@' + version,
    decisions: { ...rb.decisions, [point.id]: { variationId } },
  };
}

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim();
const strings = (v: unknown) => Array.isArray(v) && v.every(text);
const dictionary = (v: unknown) => object(v) && Object.values(v).every(text);
const sides: SideOfBall[] = ['offense','defense','special-teams'];
const strengths = new Set(['field','boundary','open','tight-end','passing-strength','back','call','formation-count']);
const order = (v: unknown) => Array.isArray(v) && v.every(k => strengths.has(k));
const parts = new Set(['formation','strength','motion','protection','concept','tag']);

function validSeason(season: string, year: unknown) {
  if (!object(year) || !object(year.terminology)) return false;
  const { terminology, routeNumbers, holeNumbering, dlTechniqueLabels, strength, callGrammar, callSheetPresets } = year;
  return sides.every(side => {
    const entries = terminology[side];
    return object(entries) && Object.values(entries).every(e =>
      object(e) && e.season === season && e.side === side && text(e.canonicalId) && text(e.term) &&
      (e.aliases === undefined || strings(e.aliases)) && (e.playerText === undefined || text(e.playerText)));
  }) && (routeNumbers === undefined || (dictionary(routeNumbers) && Object.keys(routeNumbers as object).every(k => /^\d+$/.test(k)))) &&
    (holeNumbering === undefined || (object(holeNumbering) && ['even-right','even-left','wing-t','custom'].some(s => s === holeNumbering.scheme) &&
      (holeNumbering.map === undefined || dictionary(holeNumbering.map)))) &&
    dictionary(dlTechniqueLabels) && object(strength) && order(strength.order) && order(strength.tieBreak2x2) &&
    typeof strength.warnFrontCoverageMismatch === 'boolean' && object(callGrammar) &&
    Array.isArray(callGrammar.order) && callGrammar.order.every(k => parts.has(k)) &&
    (callGrammar.separator === ' ' || callGrammar.separator === '-') &&
    (callSheetPresets === undefined || (Array.isArray(callSheetPresets) && callSheetPresets.every(p =>
      object(p) && text(p.id) && strings(p.situations) && Number.isInteger(p.columns) && Number(p.columns) > 0 &&
      ['wristband','call-sheet','belt-card'].some(s => s === p.source))));
}

function rulebook(v: unknown): v is StaffRulebook {
  return object(v) && text(v.id) && text(v.teamId) && text(v.jurisdictionId) &&
    Number.isSafeInteger(v.version) && Number(v.version) > 0 &&
    object(v.provenance) && text(v.provenance.createdBy) &&
    (v.provenance.acceptedAiSuggestions === undefined || strings(v.provenance.acceptedAiSuggestions)) &&
    object(v.seasons) && Object.entries(v.seasons).every(([season, year]) => validSeason(season, year)) &&
    object(v.decisions) && Object.entries(v.decisions).every(([id, choice]) =>
      text(id) && object(choice) && Object.keys(choice).length === 1 &&
      (choice.askEveryTime === true || text(choice.variationId)));
}

export function exportStaffRulebook(rb: StaffRulebook): string {
  return JSON.stringify(rb, null, 2);
}

export function importStaffRulebook(json: string): StaffRulebook {
  const value: unknown = JSON.parse(json, (key, v) => {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) throw new Error('Invalid staff rulebook key.');
    return v;
  });
  if (!rulebook(value)) throw new Error('Invalid staff rulebook. Check the season, terminology and decisions.');
  return value;
}
