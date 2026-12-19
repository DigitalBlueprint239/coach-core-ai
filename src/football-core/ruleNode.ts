// Versioned football rules. A seed records only the convention used by a resolver.
// Changing a decision or its meaning requires a new id. No evaluation runs code from a record.
import type { JurisdictionId } from './jurisdiction';
import type { CoverageId, DefenderRole, ReviewRecord } from './types';
import { validReview } from './verification';

export type NodeStatus = 'draft' | 'coach_reviewed' | 'verified' | 'variation' | 'insufficient';
export type EvidenceRef = { evidenceId: string; locator?: string;
  independenceGroup: string; claimClass: 'official-rule' | 'coaching-convention' | 'tactical-opinion' };
export type NodeVerification =
  | { status: 'draft' | 'insufficient'; evidence: EvidenceRef[]; note: string }
  | { status: 'coach_reviewed'; evidence: EvidenceRef[]; reviews: [ReviewRecord, ...ReviewRecord[]] }
  | { status: 'verified'; evidence: EvidenceRef[]; reviews: [ReviewRecord, ReviewRecord, ...ReviewRecord[]] }
  | { status: 'variation'; evidence: EvidenceRef[]; reviews: ReviewRecord[]; positions: string[] };

export type Landmark = 'hash' | 'hash+2' | 'numbers' | 'top-of-numbers' | 'bottom-of-numbers' | 'numbers+2'
                     | 'split-hash-numbers' | 'sideline-buffer' | 'ball' | 'inside-hash-2';
export type LandmarkPoint = { landmark: Landmark; offsetYd?: number; depthYd: number; side: 'field' | 'boundary' | 'strong' | 'weak' };
export interface FootballRuleNode {
  id: string; version: number;
  kind: 'formation' | 'alignment-landmark' | 'route-stem' | 'zone-drop' | 'run-track' | 'blocking-scheme' | 'front'
      | 'coverage' | 'rotation' | 'pressure' | 'fit' | 'protection' | 'read' | 'conflict-defender' | 'series' | 'legality';
  appliesTo: { jurisdictions: JurisdictionId[] | 'any'; levels: Array<'youth' | 'jv' | 'varsity'> };
  dependsOn: string[];
  resolver: string;
  geometry?: { points: LandmarkPoint[]; clampToSidelineBufferYd: number; onImpossible: 'G-geometry' };
  conflictByCoverage?: Partial<Record<CoverageId | 'cover-6' | 'cover-1-robber', { primaryKey: DefenderRole | string; windowDefender?: string; variationIds?: string[] }>>;
  leverageByCoverage?: Partial<Record<CoverageId | 'cover-6', { cb: 'outside' | 'inside' | 'head-up'; nickel?: 'outside' | 'inside'; eyesOn: string; help: string }>>;
  catchPoint?: 'behind-los' | 'beyond-los';
  legalityChecks?: Array<'post-shift-recheck' | 'covered-receiver' | 'one-second-set' | 'motion-not-forward'
                        | 'ineligible-downfield' | 'blitz-gap-integrity' | 'youth-alignment'>;
  gapIntegrity?: { gapsOwned: Record<string, string> };
  series?: { seriesId: string; sharedFirstStepsMs: number; members: string[] };
  decisionPoint?: { id: string; question: string; variations: Array<{ id: string; label: string; verification: NodeVerification }>;
                    defaultVariationId?: string };
  playerQuestion?: { text: string; answer: string; options: string[] };
  verification: NodeVerification;
  tests: string[];
}

/** Default choices need actual review, even if an imported label says otherwise. */
export function reviewedNode(v: NodeVerification) {
  if (v.status !== 'coach_reviewed' && v.status !== 'verified') return false;
  if (!Array.isArray(v.reviews) || !v.reviews.length || !v.reviews.every(validReview)) return false;
  if (v.status === 'coach_reviewed') return true;
  const people = new Set(v.reviews.map(r => r.reviewerId.trim().toLowerCase()));
  const groups = new Set(v.evidence.filter(e => e.evidenceId.trim()).map(e => e.independenceGroup.trim().toLowerCase()).filter(Boolean));
  return people.size >= 2 && groups.size >= 3;
}

const draft: NodeVerification = { status: 'draft', evidence: [], note: 'Staff example. Draft — Coach Verify.' };

function seed(id: string, kind: FootballRuleNode['kind'], resolver: string, dependsOn: string[] = []): FootballRuleNode {
  return {
    id, kind, resolver, dependsOn, version: 1,
    appliesTo: { jurisdictions: 'any', levels: ['youth', 'jv', 'varsity'] },
    verification: draft, tests: ['T-18'],
  };
}

function decision(id: string, kind: 'blocking-scheme' | 'conflict-defender', question: string, options: [string, string][]): FootballRuleNode {
  return {
    ...seed(id, kind, kind === 'blocking-scheme' ? 'zoneReview' : 'installedRead'),
    decisionPoint: {
      id, question,
      variations: options.map(([variationId, label]) => ({ id: variationId, label, verification: draft })),
    },
  };
}

// Relative roles survive a mirror. The protecting staff's call does not install a QB option.
const nodes: FootballRuleNode[] = [
  seed('defensive-fit@1','fit','allFilmJobs'),
  // The gap calls have their own pull, insertion and fit rules. These
  // draft teaching nodes intentionally inherit no Inside Zone decisions.
  ...['counter-gf@1','power-o@1','lead-iso@1'].map(id=>seed(id,'run-track','gapMotion')),
  seed('inside-zone-give@1', 'read', 'zoneReview', ['inside-zone-blocking@1']),
  seed('inside-zone-blocking@1', 'blocking-scheme', 'zoneReview'),
  decision('inside-zone-edge@1', 'blocking-scheme', 'How do you account for DE-W on this called handoff?', [
    ['unblocked-by-design', 'Leave DE-W unblocked by design'],
  ]),
  decision('inside-zone-strong-dt@1', 'blocking-scheme', 'Once DT-S is secured, who climbs to MIKE?', [
    ['center-to-mike', 'Center to MIKE'], ['playside-guard-to-mike', 'Playside guard to MIKE'],
  ]),
  decision('inside-zone-strong-nt@1', 'blocking-scheme', 'Once NT is secured, who climbs to WILL?', [
    ['backside-tackle-to-will', 'Backside tackle to WILL'], ['backside-guard-to-will', 'Backside guard to WILL'],
  ]),
  decision('slant-flat-cover-2@1', 'conflict-defender', 'Which defender does your QB key against Cover 2?', [
    ['corner', 'Read CB-S and check SAM inside'],
    ['linebacker', 'Linebacker key — hold for a different install'],
  ]),
  {
    ...seed('slant-flat@1', 'read', 'installedRead'),
    conflictByCoverage: {
      'cover-2': { primaryKey: 'CB-S', windowDefender: 'SAM', variationIds: ['corner', 'linebacker'] },
      'cover-3': { primaryKey: 'SS', windowDefender: 'SAM' },
      'cover-4': { primaryKey: 'SAM', windowDefender: 'MIKE' },
    },
  },
  ...['smash', 'curl-flat', 'mesh', 'four-verticals', 'flood', 'stick', 'concept-dagger', 'scissors', 'double-post', 'dragon-over'].map(id => seed(id + '@1', 'read', 'installedRead')),
];

function freezeTree<T extends object>(value: T): Readonly<T> {
  for (const child of Object.values(value)) {
    if (child && typeof child === 'object' && !Object.isFrozen(child)) freezeTree(child);
  }
  return Object.freeze(value);
}

export const RULE_NODES: Readonly<Record<string, FootballRuleNode>> = freezeTree(
  Object.fromEntries(nodes.map(node => [node.id, node])),
);

/** One vocabulary for the play editor, team books and imported choices. No fuzzy version matching. */
export function isStaffVariation(nodeId: string, variationId: unknown): variationId is string {
  return Object.hasOwn(RULE_NODES, nodeId) &&
    !!RULE_NODES[nodeId].decisionPoint?.variations.some(v => v.id === variationId);
}
