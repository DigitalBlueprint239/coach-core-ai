import {families, validPolicies, validPolicy, type FilmKind, type StaffInstallPolicy} from './filmInstall';
import type { TechniqueStyle } from './dlTechniques';
import type { GateFinding } from './gateTypes';
import { JURISDICTIONS, type JurisdictionId } from './jurisdiction';
import { isStaffVariation, reviewedNode, RULE_NODES, type FootballRuleNode } from './ruleNode';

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
  filmPolicies?: Partial<Record<FilmKind, StaffInstallPolicy>>;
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
const normalize = (s: string) => s.trim().normalize('NFKC').replace(/\s+/g, ' ').toLowerCase();

type StaffScope = Pick<StaffRulebook, 'teamId' | 'jurisdictionId'>;
type StaffSeason = StaffRulebook['seasons'][string];
const forbidden = new Set(['__proto__', 'constructor', 'prototype']);
const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim() && !/[\p{Cc}]/u.test(v);
const key = (v: unknown): v is string => text(v) && !forbidden.has(v) && v.trim() === v;

/** A display edit must not invent a hash preference or strength tie-breaker. */
function emptySeason(): StaffSeason {
  return {
    terminology: { offense: {}, defense: {}, 'special-teams': {} }, dlTechniqueLabels: {},
    strength: { order: [], tieBreak2x2: [], warnFrontCoverageMismatch: true },
    callGrammar: { order: [], separator: ' ' },
  };
}

function revise(rb: StaffRulebook, afterVersion = rb.version): StaffRulebook {
  const version = afterVersion + 1;
  if (!Number.isSafeInteger(version) || version >= Number.MAX_SAFE_INTEGER) throw new Error('The rulebook version cannot be advanced.');
  return { ...rb, version, id: 'staff-' + rb.teamId + '@' + version };
}

// Store the actual vocabulary in the existing season dictionary. This setting
// never changes defender coordinates, gap responsibilities or the V4 read.
export function techniqueStyle(rb: StaffRulebook, season: string): TechniqueStyle {
  const labels = Object.hasOwn(rb.seasons, season) ? rb.seasons[season].dlTechniqueLabels : undefined;
  return labels?.['te-inside'] === '6i' && labels['te-outside'] === '7' ? 'sequential' : 'classic';
}

export function setTechniqueStyle(rb: StaffRulebook, season: string, style: TechniqueStyle): StaffRulebook {
  if (!key(season) || (style !== 'classic' && style !== 'sequential')) {
    throw new Error('Select a season and a defensive line numbering system.');
  }
  if (techniqueStyle(rb, season) === style) return rb;
  const year = Object.hasOwn(rb.seasons, season) ? rb.seasons[season] : emptySeason();
  const codes = style === 'classic' ? ['7','6','9'] : ['6i','6','7'];
  const next = { ...year, dlTechniqueLabels: {
    ...year.dlTechniqueLabels, 'te-inside': codes[0], 'te-head': codes[1], 'te-outside': codes[2],
  }};
  return revise({ ...rb, seasons: { ...rb.seasons, [season]: next } });
}

// A word can be reused on another side or in another season, never for two
// different jobs in the same glossary. Check the reverse map as well as display.
function checkGlossary(year: StaffSeason, side: SideOfBall) {
  const seen = new Map<string, string>();
  const canonical = new Set<string>();
  function index(label: string, id: string) {
    const word = normalize(label);
    if (seen.has(word) && seen.get(word) !== id) throw new Error('Ambiguous ' + side + ' term. Choose a distinct name.');
    seen.set(word, id);
  }
  for (const [name, entry] of Object.entries(year.terminology[side])) {
    const id = entry.canonicalId;
    if (canonical.has(normalize(id))) throw new Error('Duplicate canonical term. Combine aliases in one entry.');
    canonical.add(normalize(id));
    for (const label of [name, id, entry.term, ...(entry.aliases ?? [])]) index(label, id);
  }
  if (side === 'offense') {
    for (const [number, id] of Object.entries(year.routeNumbers ?? {})) index(number, id);
  }
}

export function setStaffTerm(rb: StaffRulebook, season: string, side: SideOfBall, canonicalId: string, term: string): StaffRulebook {
  if (!key(season) || !key(canonicalId) || !sides.includes(side) || typeof term !== 'string') {
    throw new Error('Select a season, side and assignment.');
  }
  const label = term.trim();
  if (label && !text(label)) throw new Error('Use a single line for the team term.');
  const year = Object.hasOwn(rb.seasons, season) ? rb.seasons[season] : emptySeason();
  const entries = { ...year.terminology[side] };
  const existing = Object.entries(entries).find(([, e]) => normalize(e.canonicalId) === normalize(canonicalId));
  const name = existing?.[0] ?? canonicalId;
  const prior = existing?.[1];
  if (!prior && Object.hasOwn(entries, name)) throw new Error('The glossary key already names another assignment.');
  if ((!label && !prior) || prior?.term === label) return rb;
  if (!label) delete entries[name];
  else entries[name] = { ...prior, canonicalId: prior?.canonicalId ?? canonicalId, term: label, season, side };
  const next = { ...year, terminology: { ...year.terminology, [side]: entries } };
  checkGlossary(next, side);
  return revise({ ...rb, seasons: { ...rb.seasons, [season]: next } });
}

/** The canonical route number map belongs to offense only. A shared alias must never break a tie. */
export function resolveTerm(rb: StaffRulebook, season: string, side: SideOfBall, term: string): TermEntry | TermGate {
  const search = normalize(term);
  const year = Object.hasOwn(rb.seasons, season) ? rb.seasons[season] : undefined;
  const entries = Object.entries(year?.terminology?.[side] ?? {});
  const matches = new Map<string, TermEntry>();
  for (const [key, e] of entries) {
    if (search && e.side === side && e.season === season &&
        [key, e.canonicalId, e.term, ...(e.aliases ?? [])].some(t => normalize(t) === search)) {
      if (matches.has(e.canonicalId)) return { gate: 'G-variation-undecided', reason: 'ambiguous-term' };
      matches.set(e.canonicalId, e);
    }
  }
  if (side === 'offense' && /^(0|[1-9]\d*)$/.test(search) && Number.isSafeInteger(Number(search))) {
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

/** Explicit staff action. Passing no choice removes the convention. */
export function setStaffDecision(rb: StaffRulebook, nodeId: string, variationId?: string): StaffRulebook {
  if (!RULE_NODES[nodeId]?.decisionPoint || (variationId !== undefined && variationId !== 'ask' &&
      !isStaffVariation(nodeId, variationId))) throw new Error('This decision is no longer supported. Review the call.');
  const prior = rb.decisions[nodeId];
  const decisions = { ...rb.decisions };
  if (variationId === undefined) {
    if (!prior) return rb;
    delete decisions[nodeId];
  } else if (variationId === 'ask') {
    if (prior && 'askEveryTime' in prior) return rb;
    decisions[nodeId] = { askEveryTime: true };
  } else {
    if (prior && 'variationId' in prior && prior.variationId === variationId) return rb;
    decisions[nodeId] = { variationId };
  }
  return revise({ ...rb, decisions });
}

/** Only options bound to this finding may become a team convention. Rule violations
 * and missing assignments without a safe resolution must be fixed in the editor. */
export function answerGate(rb: StaffRulebook, finding: GateFinding, option: string): StaffRulebook {
  if (!finding.nodeId || finding.teamId !== rb.teamId || finding.jurisdictionId !== rb.jurisdictionId) return rb;
  const prior = rb.decisions[finding.nodeId];
  if (prior && 'askEveryTime' in prior) return rb;
  const index = finding.options?.indexOf(option) ?? -1;
  const variationId = finding.optionIds?.[index];
  if (index < 0 || !isStaffVariation(finding.nodeId, variationId)) return rb;
  return setStaffDecision(rb, finding.nodeId, variationId);
}

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const only = (o: Record<string, unknown>, fields: string[]) => Object.keys(o).every(k => fields.includes(k));
const strings = (v: unknown) => Array.isArray(v) && v.every(text);
const dictionary = (v: unknown) => object(v) && Object.entries(v).every(([k, value]) => key(k) && text(value));
const sides: SideOfBall[] = ['offense','defense','special-teams'];
const strengths = new Set(['field','boundary','open','tight-end','passing-strength','back','call','formation-count']);
const order = (v: unknown) => Array.isArray(v) && v.every(k => strengths.has(k));
const parts = new Set(['formation','strength','motion','protection','concept','tag']);

function validSeason(season: string, year: unknown) {
  if (!key(season) || !object(year) || !only(year, ['terminology','routeNumbers','holeNumbering','dlTechniqueLabels',
    'strength','callGrammar','callSheetPresets']) || !object(year.terminology) || !only(year.terminology, sides)) return false;
  const { terminology, routeNumbers, holeNumbering, dlTechniqueLabels, strength, callGrammar, callSheetPresets } = year;
  return sides.every(side => {
    const entries = terminology[side];
    return object(entries) && Object.entries(entries).every(([name, e]) =>
      key(name) && object(e) && only(e, ['canonicalId','term','aliases','playerText','season','side']) &&
      e.season === season && e.side === side && key(e.canonicalId) && text(e.term) &&
      (e.aliases === undefined || strings(e.aliases)) && (e.playerText === undefined || text(e.playerText)));
  }) && (routeNumbers === undefined || (dictionary(routeNumbers) && Object.keys(routeNumbers as object).every(k =>
      /^(0|[1-9]\d*)$/.test(k) && Number.isSafeInteger(Number(k))))) &&
    (holeNumbering === undefined || (object(holeNumbering) && only(holeNumbering, ['scheme','map']) &&
      ['even-right','even-left','wing-t','custom'].some(s => s === holeNumbering.scheme) &&
      (holeNumbering.map === undefined || dictionary(holeNumbering.map)))) &&
    dictionary(dlTechniqueLabels) && object(strength) && only(strength, ['order','tieBreak2x2','warnFrontCoverageMismatch']) &&
    order(strength.order) && order(strength.tieBreak2x2) &&
    typeof strength.warnFrontCoverageMismatch === 'boolean' && object(callGrammar) &&
    only(callGrammar, ['order','separator']) &&
    Array.isArray(callGrammar.order) && callGrammar.order.every(k => parts.has(k)) &&
    (callGrammar.separator === ' ' || callGrammar.separator === '-') &&
    (callSheetPresets === undefined || (Array.isArray(callSheetPresets) && callSheetPresets.every(p =>
      object(p) && only(p, ['id','situations','columns','source']) && text(p.id) && strings(p.situations) &&
      Number.isSafeInteger(p.columns) && Number(p.columns) > 0 &&
      ['wristband','call-sheet','belt-card'].some(s => s === p.source))));
}

function rulebook(v: unknown): v is StaffRulebook {
  return object(v) && only(v, ['id','teamId','version','jurisdictionId','seasons','decisions','provenance','filmPolicies']) &&
    (v.filmPolicies === undefined || validPolicies(v.filmPolicies)) &&
    text(v.teamId) && text(v.jurisdictionId) && Object.hasOwn(JURISDICTIONS, v.jurisdictionId) &&
    Number.isSafeInteger(v.version) && Number(v.version) > 0 && Number(v.version) < Number.MAX_SAFE_INTEGER &&
    v.id === 'staff-' + v.teamId + '@' + v.version &&
    object(v.provenance) && only(v.provenance, ['createdBy','acceptedAiSuggestions']) && text(v.provenance.createdBy) &&
    (v.provenance.acceptedAiSuggestions === undefined || strings(v.provenance.acceptedAiSuggestions)) &&
    object(v.seasons) && Object.entries(v.seasons).every(([season, year]) => validSeason(season, year)) &&
    object(v.decisions) && Object.entries(v.decisions).every(([id, choice]) =>
      !!RULE_NODES[id]?.decisionPoint && object(choice) && Object.keys(choice).length === 1 &&
      (choice.askEveryTime === true || isStaffVariation(id, choice.variationId)));
}

export function exportStaffRulebook(rb: StaffRulebook): string {
  return JSON.stringify(rb, null, 2);
}

export function importStaffRulebook(json: string, scope?: StaffScope): StaffRulebook {
  if (typeof json !== 'string' || json.length > 1_000_000) throw new Error('Choose a rulebook under one million characters.');
  const value: unknown = JSON.parse(json, (key, v) => {
    if (forbidden.has(key)) throw new Error('Invalid staff rulebook key.');
    return v;
  });
  if (!rulebook(value)) throw new Error('Invalid staff rulebook. Check the version, season, terminology and decisions.');
  if (scope && (scope.teamId !== value.teamId || scope.jurisdictionId !== value.jurisdictionId)) {
    throw new Error('This rulebook belongs to another team or competition.');
  }
  for (const year of Object.values(value.seasons)) for (const side of sides) checkGlossary(year, side);
  return value;
}

/** Explicit restore, never a background overwrite. Keep both histories' revision numbers behind the new edit. */
export function restoreStaffRulebook(current: StaffRulebook, json: string): StaffRulebook {
  const restored = importStaffRulebook(json, current);
  return revise(restored, Math.max(current.version, restored.version));
}

export function setFilmPolicy(rb: StaffRulebook, kind: FilmKind, policy?: StaffInstallPolicy) {
  if (!Object.hasOwn(families,kind) || (policy !== undefined && !validPolicy(policy,kind))) {
    throw new Error('This policy does not match the play family.');
  }
  const prior = rb.filmPolicies?.[kind];
  if (!policy && !prior) return rb;
  // Answers may arrive in any order. A change to either language is a real edit.
  if (policy && prior && Object.entries(policy.install_options).every(([id, option]) => {
    const saved = prior.install_options[id];
    return saved?.selected === option.selected && saved.custom_cue_en === option.custom_cue_en &&
      saved.custom_cue_es === option.custom_cue_es;
  })) return rb;
  const filmPolicies = {...rb.filmPolicies};
  if (policy) filmPolicies[kind] = structuredClone(policy);
  else delete filmPolicies[kind];
  return revise({...rb,filmPolicies});
}
