// AG 14 · Isolated Counter Trey GT (12-Personnel Deuce Close) rules, strict saved-document sync,
// explicit staff decisions, edit helpers, and qualified human review checklist.
// Strictly isolated under AG14/: preserves AG13 and all main application files untouched,
// never merges GT with GF or GH, never unlocks coach approval, and stays Draft — Coach Verify.

import { alignDefense, isLiveFront, supportsFrontCoverage, type FrontId } from './defense';
import { policyHolds, validPolicy } from './filmInstall';
import { strengthOf } from './formations';
import { LINE_SLOTS, type BlockRule, type LineSlot } from './model';
import {
  createPlayDocV4,
  FIELD_PROFILES,
  formationOf,
  validatePlayDocV4,
  type AssignmentV4,
  type DefenderV4,
  type PlayDocV4,
  type PlayPlayerV4,
} from './playDocumentV4';
import { setBlock } from './playEditsV4';
import { fieldCenterX } from './receiverSplits';
import type { CoverageId, DefenderRole, Formation, OffenseRole, Source } from './types';

export const COUNTER_TREY_GT_VERSION = 'counter-trey-gt@3' as const;
export const COUNTER_TREY_GT_CONCEPT_ID = 'counter-gt@1' as const;

export type GtSupportedFrontId = '43-over';
export type GtSupportedCoverageId = 'cover-2' | 'cover-3';

export type GtKickOrLogRule =
  | 'kick-out-default'
  | 'log-and-bounce-vs-spill'
  | 'fit-spill-tight-inside';

export type GtPlaysideFrontRule =
  | 'psg-and-pst-combo-to-will'
  | 'solo-down-wall';

export type GtBacksideFitRule =
  | 'flag-unblocked-backside-edge'
  | 'center-pull-switch-vs-over';

export type GtDefensiveEdgeRule =
  | 'box-force'
  | 'spill-overlap';

export type GtBacksideEdgeOwner =
  | 'backside-te-seals-edge'
  | 'qb-boot-fake-holds-edge';

export type GtHandoffMode =
  | 'called-handoff'
  | 'read-option-keep';

export type GtMirrorPullerRule =
  | 'fixed-ol-positions'
  | 'traveling-puller-athlete';

export type CounterTreyGtDecisions = {
  /** Kick-out vs log-and-bounce vs tight spill fit at the play-side edge (DE-S). */
  kickOrLog: GtKickOrLogRule;
  /** Play-side interior rule: RG+RT combo on DT-S with RT climbing to WILL, OR RG solo down + RT direct climb to WILL. */
  playsideFront: GtPlaysideFrontRule;
  /** Explicit wrapper identity for Counter Trey GT (always backside tackle BST; never FB/GF or off-line H/GH). */
  insertOwner: 'bst-wraps';
  /** Standard BSG kick + C back-block vs Center-pull switch (must match saved PlayDocV4 block rules 1:1!). */
  backsideFit: GtBacksideFitRule;
  /** Defensive play-side edge technique (Box Force vs Wrong-Arm Spill + Overlap). */
  defensiveEdgeRule: GtDefensiveEdgeRule;
  /** Explicit backside edge accounting on DE-W (attached H seals DE-W vs unblocked boot-hold). */
  backsideEdgeOwner: GtBacksideEdgeOwner;
  /** Keeps called handoff strictly distinct from Counter Read / Bash. */
  handoffMode: GtHandoffMode;
  /** Mirroring convention when flipping Left <-> Right. */
  mirrorPullerRule: GtMirrorPullerRule;
};

export const GT_DECISION_ENUMS: Readonly<Record<keyof CounterTreyGtDecisions, ReadonlySet<string>>> = Object.freeze({
  kickOrLog: new Set<GtKickOrLogRule>(['kick-out-default', 'log-and-bounce-vs-spill', 'fit-spill-tight-inside']),
  playsideFront: new Set<GtPlaysideFrontRule>(['psg-and-pst-combo-to-will', 'solo-down-wall']),
  insertOwner: new Set<'bst-wraps'>(['bst-wraps']),
  backsideFit: new Set<GtBacksideFitRule>(['flag-unblocked-backside-edge', 'center-pull-switch-vs-over']),
  defensiveEdgeRule: new Set<GtDefensiveEdgeRule>(['box-force', 'spill-overlap']),
  backsideEdgeOwner: new Set<GtBacksideEdgeOwner>(['backside-te-seals-edge', 'qb-boot-fake-holds-edge']),
  handoffMode: new Set<GtHandoffMode>(['called-handoff', 'read-option-keep']),
  mirrorPullerRule: new Set<GtMirrorPullerRule>(['fixed-ol-positions', 'traveling-puller-athlete']),
});

export const REQUIRED_43_OVER_ROLES: readonly DefenderRole[] = Object.freeze([
  'DE-S',
  'DT-S',
  'NT',
  'DE-W',
  'SAM',
  'MIKE',
  'WILL',
  'CB-S',
  'CB-W',
  'SS',
  'FS',
]);

const GT_PERIMETER_ROLES: ReadonlySet<OffenseRole> = new Set(['X', 'Z', 'H', 'Y', 'TE', 'F']);
const KEEP_OPTION_PATTERN = /\b(keep|read[- ]?option|zone[- ]?read|bash|rpo|pitch|option)\b/i;

export type GtFindingCode =
  | 'gt.schema-invalid'
  | 'gt.concept-mismatch'
  | 'gt.zone-contract-leak'
  | 'gt.gf-gh-boundary'
  | 'gt.personnel-mismatch'
  | 'gt.formation-invalid'
  | 'gt.front-unsupported'
  | 'gt.coverage-or-rotation-held'
  | 'gt.pressure-held'
  | 'gt.defense-roster-invalid'
  | 'gt.defense-alignment-invalid'
  | 'gt.out-of-bounds'
  | 'gt.missing-decision'
  | 'gt.invalid-decision'
  | 'gt.policy-mismatch'
  | 'gt.read-option-separate-install'
  | 'gt.edge-spill-conflict'
  | 'gt.backside-conflict'
  | 'gt.motion-held'
  | 'gt.assignment-mismatch'
  | 'gt.saved-doc-decision-mismatch'
  | 'gt.contact-short-or-missing'
  | 'gt.contact-split-encounter'
  | 'gt.contact-order-invalid';

export type GtFinding = {
  code: GtFindingCode;
  severity: 'hold' | 'warning';
  basis: 'staff-choice' | 'front-geometry' | 'safety-boundary';
  message: string;
  coachAction: string;
};

export type GtReviewChecklistItem = {
  id: string;
  category: 'personnel' | 'blocking' | 'defense' | 'mesh-clock' | 'rules';
  question: string;
  requiredBeforeApproval: true;
};

export const QUALIFIED_GT_REVIEW_CHECKLIST: readonly GtReviewChecklistItem[] = Object.freeze([
  {
    id: 'GT-CR-01',
    category: 'personnel',
    question: 'Confirm 12-personnel Deuce Close (attached Y play-side, attached H backside, no FB) matches the Counter Trey GT call with zero GF/GH fallback.',
    requiredBeforeApproval: true,
  },
  {
    id: 'GT-CR-02',
    category: 'blocking',
    question: 'Verify RG+RT combo release timing onto WILL, Y inside down-wall on MIKE, BSG/C kick-or-log on DE-S, BST wrap on SAM, and H seal on DE-W.',
    requiredBeforeApproval: true,
  },
  {
    id: 'GT-CR-03',
    category: 'blocking',
    question: 'Verify Center-Pull Switch updates the saved PlayDoc (C=pull-kick, BSG=base) before printing or teaching.',
    requiredBeforeApproval: true,
  },
  {
    id: 'GT-CR-04',
    category: 'defense',
    question: 'Confirm 4-3 Over Cover 2 (cloud CB-S force, two-high SS alley) vs Cover 3 (rolled-down SS box, deep FS cap) fits with a defensive coordinator.',
    requiredBeforeApproval: true,
  },
  {
    id: 'GT-CR-05',
    category: 'mesh-clock',
    question: 'Confirm under-center QB reverse exchange, called handoff timing (no keep read), RB counter jab, and runner cut checkpoint.',
    requiredBeforeApproval: true,
  },
  {
    id: 'GT-CR-06',
    category: 'rules',
    question: 'Confirm NFHS/NCAA/local league 7-on-line formation legality and eligible-receiver alignments with a certified official.',
    requiredBeforeApproval: true,
  },
]);

export const GT_PRIMARY_REFERENCES: readonly Source[] = Object.freeze([
  {
    title: 'ITP Glossary: Counter Trey (GT Counter)',
    publisher: 'The Scouting Academy',
    url: 'https://scoutingacademy.com/itp-glossary-counter-trey/',
    accessed: '2026-12-18',
    kind: 'coaching-education',
  },
  {
    title: 'Understanding Gap Schemes: Power and Counter Blocking Rules',
    publisher: 'USA Football Coaching Education',
    url: 'https://blogs.usafootball.com/blog/590/here',
    accessed: '2026-12-18',
    kind: 'association',
  },
]);

/**
 * Exact 12-personnel Deuce Close formation matching `catalogFormations.ts` (`off-sb-deuce-close`)
 * with hash-aware WR splits (`left`, `middle`, `right` hash) keeping WR & CB safely inside NFHS boundaries.
 */
export function deuceCloseGtFormation(hash: 'left' | 'middle' | 'right' = 'middle'): Formation {
  const leftWrX = hash === 'left' ? -9.0 : hash === 'right' ? -12.0 : -10.0;
  const rightWrX = hash === 'right' ? 9.0 : hash === 'left' ? 12.0 : 10.0;
  return {
    id: 'off-sb-deuce-close',
    name: 'Deuce Close',
    personnel: '12',
    strength: 'right',
    levels: ['jv', 'varsity'],
    verification: {
      status: 'draft',
      sources: [GT_PRIMARY_REFERENCES[0]],
      note: 'Catalog off-sb-deuce-close 12-personnel Counter Trey GT formation (Draft — Coach Verify).',
    },
    players: [
      { role: 'LT', at: { x: -4.0, y: -0.5 }, onLine: true },
      { role: 'LG', at: { x: -2.0, y: -0.5 }, onLine: true },
      { role: 'C', at: { x: 0, y: -0.5 }, onLine: true },
      { role: 'RG', at: { x: 2.0, y: -0.5 }, onLine: true },
      { role: 'RT', at: { x: 4.0, y: -0.5 }, onLine: true },
      { role: 'QB', at: { x: 0, y: -1.7 }, onLine: false },
      { role: 'RB', at: { x: 0, y: -6.5 }, onLine: false },
      { role: 'H', at: { x: -6.0, y: -0.5 }, onLine: true },
      { role: 'Y', at: { x: 6.0, y: -0.5 }, onLine: true },
      { role: 'X', at: { x: leftWrX, y: -1.6 }, onLine: false },
      { role: 'Z', at: { x: rightWrX, y: -1.6 }, onLine: false },
    ],
  };
}

export function defaultCounterTreyGtDecisions(): CounterTreyGtDecisions {
  return {
    kickOrLog: 'kick-out-default',
    playsideFront: 'psg-and-pst-combo-to-will',
    insertOwner: 'bst-wraps',
    backsideFit: 'flag-unblocked-backside-edge',
    defensiveEdgeRule: 'box-force',
    backsideEdgeOwner: 'backside-te-seals-edge',
    handoffMode: 'called-handoff',
    mirrorPullerRule: 'fixed-ol-positions',
  };
}

/**
 * Builds a schema-valid V4 PlayDocV4 for 12-personnel Deuce Close Counter Trey GT (`counter-gt@1`)
 * whose saved blocking rules match the requested staff decisions 1:1.
 */
export function newCounterTreyGtPlay(
  teamId: string,
  options?: {
    frontId?: FrontId;
    coverageId?: CoverageId;
    hash?: 'left' | 'middle' | 'right';
    name?: string;
    decisions?: Partial<CounterTreyGtDecisions>;
  },
): PlayDocV4 {
  const hash = options?.hash ?? 'middle';
  const frontId: FrontId = options?.frontId ?? '43-over';
  const coverageId: CoverageId = options?.coverageId ?? 'cover-3';
  const dec: CounterTreyGtDecisions = { ...defaultCounterTreyGtDecisions(), ...options?.decisions };
  const formation = deuceCloseGtFormation(hash);
  const play = createPlayDocV4(teamId, formation, options?.name ?? 'Counter Trey GT · Deuce Close (12p)');

  const byRole = (role: OffenseRole) => play.players.find(p => p.role === role)!;
  const assignments: AssignmentV4[] = [];
  const addBlock = (role: OffenseRole, rule: BlockRule) => {
    const p = play.players.find(pl => pl.role === role);
    if (p) assignments.push({ kind: 'block', playerId: p.id, rule });
  };

  // Saved blocking rules match staff decisions 1:1!
  const psRule: BlockRule = dec.playsideFront === 'psg-and-pst-combo-to-will' ? 'combo' : 'down';
  addBlock('RG', psRule);
  addBlock('RT', psRule);
  addBlock('Y', 'down'); // Y steps inside underneath DE-S to wall off MIKE
  if (dec.backsideFit === 'center-pull-switch-vs-over') {
    addBlock('C', 'pull-kick');
    addBlock('LG', 'base');
  } else {
    addBlock('C', 'base');
    addBlock('LG', 'pull-kick');
  }
  addBlock('LT', 'pull-lead'); // BST wraps through C-gap alley to SAM
  if (dec.backsideEdgeOwner === 'backside-te-seals-edge') {
    addBlock('H', 'base'); // attached backside TE seals DE-W
  } else {
    addBlock('H', 'down'); // backside cutoff release while QB boot holds DE-W
  }
  addBlock('X', 'base'); // Occupy the backside corner without seeking contact.
  addBlock('Z', 'base'); // play-side WR stalks CB-S

  assignments.push(
    {
      kind: 'read',
      playerId: byRole('QB').id,
      key: 'Counter reverse exchange',
      rule: 'Open opposite the counter jab, seat the called handoff to RB, then carry a backside boot fake.',
    },
    {
      kind: 'run-track',
      playerId: byRole('RB').id,
      track: { aimingPoint: 'C-gap', side: 'strong', read: 'follow-puller' },
    },
  );

  const field = FIELD_PROFILES[play.fieldProfileId];
  const aligned = alignDefense(coverageId, formationOf({ ...play, ball: { hash } }), field, hash, frontId);
  const defenders: DefenderV4[] = aligned.map((d, i) => ({
    id: `d${i + 1}`,
    role: d.role,
    at: { ...d.at },
    deep: d.deep,
  }));

  return {
    ...play,
    ball: { hash },
    assignments,
    concept: { id: COUNTER_TREY_GT_CONCEPT_ID, family: 'run' },
    defense: {
      frontId,
      coverageId,
      alignedBy: hash === 'middle' ? 'cc-align@2' : 'cc-align@3',
      defenders,
    },
    tags: [],
    notes: 'Staff rehearsal only.',
  };
}

/**
 * Pure document edit helper: updates saved PlayDocV4 assignments on a Counter Trey GT play to
 * switch kick-pulling from BSG to Center (C=pull-kick, BSG=base) and increments revision so the
 * saved document, printed jobs, and 60 Hz rehearsal agree 1:1.
 */
export function applyGtCenterPullSwitch(play: PlayDocV4, enabled: boolean): PlayDocV4 {
  const dir = play.formation.strength === 'right' ? 1 : -1;
  const bsgRole: OffenseRole = dir === 1 ? 'LG' : 'RG';
  const c = play.players.find(p => p.role === 'C');
  const bsg = play.players.find(p => p.role === bsgRole);
  if (!c || !bsg) return play;
  let next = setBlock(play, c.id, enabled ? 'pull-kick' : 'base');
  next = setBlock(next, bsg.id, enabled ? 'base' : 'pull-kick');
  return { ...next, revision: play.revision + 1 };
}

/**
 * Pure document edit helper: updates saved PlayDocV4 play-side OL assignments to match
 * `psg-and-pst-combo-to-will` (RG/RT = 'combo') vs `solo-down-wall` (RG/RT = 'down').
 */
export function applyGtPlaysideFrontRule(play: PlayDocV4, rule: GtPlaysideFrontRule): PlayDocV4 {
  const dir = play.formation.strength === 'right' ? 1 : -1;
  const psg = play.players.find(p => p.role === (dir === 1 ? 'RG' : 'LG'));
  const pst = play.players.find(p => p.role === (dir === 1 ? 'RT' : 'LT'));
  if (!psg || !pst) return play;
  const blockRule: BlockRule = rule === 'psg-and-pst-combo-to-will' ? 'combo' : 'down';
  let next = setBlock(play, psg.id, blockRule);
  next = setBlock(next, pst.id, blockRule);
  return { ...next, revision: play.revision + 1 };
}

/**
 * Pure document edit helper: updates saved PlayDocV4 backside TE `H` block rule to match
 * `backside-te-seals-edge` (H='base') vs `qb-boot-fake-holds-edge` (H='down' cutoff release).
 */
export function applyGtBacksideEdgeOwner(play: PlayDocV4, owner: GtBacksideEdgeOwner): PlayDocV4 {
  const dir = play.formation.strength === 'right' ? 1 : -1;
  const bst = play.players.find(p => p.role === (dir === 1 ? 'LT' : 'RT'));
  const backsideTe = bst
    ? play.players.find(p => {
        const split = -dir * (p.at.x - bst.at.x);
        return (p.role === 'H' || p.role === 'Y' || p.role === 'TE') && p.onLine && split >= 1.0 && split <= 3.5;
      })
    : undefined;
  if (!backsideTe) return play;
  const next = setBlock(play, backsideTe.id, owner === 'backside-te-seals-edge' ? 'base' : 'down');
  return { ...next, revision: play.revision + 1 };
}

export type ResolvedGtDefense = {
  deS: DefenderV4;
  dtS: DefenderV4;
  nt: DefenderV4;
  deW: DefenderV4;
  sam: DefenderV4;
  mike: DefenderV4;
  will: DefenderV4;
  cbs: DefenderV4;
  cbw: DefenderV4;
  ss: DefenderV4;
  fs: DefenderV4;
};

export type ResolvedCounterTreyGtLineup = {
  dir: 1 | -1;
  frontId: GtSupportedFrontId;
  coverageId: GtSupportedCoverageId;
  line: Record<LineSlot, PlayPlayerV4>;
  qb: PlayPlayerV4;
  rb: PlayPlayerV4;
  playsideTe: PlayPlayerV4;
  backsideTe: PlayPlayerV4;
  playsideWr: PlayPlayerV4;
  backsideWr: PlayPlayerV4;
  kickPuller: PlayPlayerV4;
  wrapPuller: PlayPlayerV4;
  playsideGuard: PlayPlayerV4;
  playsideTackle: PlayPlayerV4;
  backsideGuard: PlayPlayerV4;
  backsideTackle: PlayPlayerV4;
  backsideInsideBlocker: PlayPlayerV4;
  center: PlayPlayerV4;
  underCenter: boolean;
  defense: ResolvedGtDefense;
};

/**
 * Validates V4 structure, exact Counter Trey GT concept (`counter-gt@1`), 12-personnel Deuce Close
 * identity (no GF/GH merge), exact 4-3 Over Cover 2 / Cover 3 roster & alignment, field bounds,
 * explicit staff decisions, AND strict 1:1 agreement between saved PlayDocV4 assignments and staff choices.
 */
export function validateCounterTreyGt(
  play: PlayDocV4,
  decisions?: Partial<CounterTreyGtDecisions>,
): { findings: GtFinding[]; lineup?: ResolvedCounterTreyGtLineup; resolvedDecisions?: CounterTreyGtDecisions } {
  const findings: GtFinding[] = [];
  const hold = (
    code: GtFindingCode,
    basis: GtFinding['basis'],
    message: string,
    coachAction: string,
  ) => findings.push({ code, severity: 'hold', basis, message, coachAction });

  // 0. V4 structural check (strip installPolicy solely for base V4 validation until Codex wires counter-gt@1 in policyKind)
  const baseDocForV4 =
    play && typeof play === 'object' && 'installPolicy' in play
      ? (() => {
          const copy = { ...play };
          delete copy.installPolicy;
          return copy;
        })()
      : play;
  const v4Errors = validatePlayDocV4(baseDocForV4);
  if (v4Errors.length > 0) {
    hold(
      'gt.schema-invalid',
      'safety-boundary',
      `Play document failed V4 validation: ${v4Errors.join(' ')}`,
      'Repair the V4 document before rehearsing Counter Trey GT.',
    );
    return { findings };
  }

  // 1. Strict concept boundary (never accept Inside Zone, GF, GH, pass concepts, or missing concept!)
  if (play.concept?.id === 'inside-zone@1') {
    hold(
      'gt.zone-contract-leak',
      'safety-boundary',
      'Cannot run Counter Trey GT on an Inside Zone concept play.',
      'Use an explicit Counter Trey GT (`counter-gt@1`) play document.',
    );
  } else if (play.concept?.id === 'counter-gf@1' || play.concept?.id === 'counter-gh@1') {
    hold(
      'gt.gf-gh-boundary',
      'safety-boundary',
      `Cannot merge ${play.concept.id} into Counter Trey GT. GF (21p FB), GT (BST wrap), and GH (off-line sniffer H) are strictly separate installs.`,
      'Use a dedicated Counter Trey GT (`counter-gt@1`) 12-personnel Deuce Close play.',
    );
  } else if (play.concept?.family !== 'run' || play.concept?.id !== COUNTER_TREY_GT_CONCEPT_ID) {
    hold(
      'gt.concept-mismatch',
      'safety-boundary',
      `Counter Trey GT requires exact versioned concept "${COUNTER_TREY_GT_CONCEPT_ID}" (family: run); found "${play.concept?.id ?? 'none'}".`,
      'Use a saved Counter Trey GT play document.',
    );
  }

  const hasZoneBlock = play.assignments.some(
    a => a.kind === 'block' && (a.rule === 'zone-playside' || a.rule === 'zone-backside'),
  );
  const runTracks = play.assignments.filter((a): a is Extract<AssignmentV4, { kind: 'run-track' }> => a.kind === 'run-track');
  if (
    hasZoneBlock ||
    runTracks.some(rt => rt.track.aimingPoint === 'guard-outside-hip' || rt.track.read === 'press-and-cut')
  ) {
    hold(
      'gt.zone-contract-leak',
      'safety-boundary',
      'Detected Zone blocking rules or Zone RB track on Counter Trey GT.',
      'Restore Counter gap-scheme blocks and follow-puller C-gap track.',
    );
  }

  // 2. Offensive roster, 12-personnel Deuce Close identity (NO GF/FB or GH/off-line-sniffer merge!)
  if (
    play.players.length !== 11 ||
    new Set(play.players.map(p => p.id)).size !== 11 ||
    new Set(play.players.map(p => p.role)).size !== 11 ||
    play.unresolved.length > 0
  ) {
    hold(
      'gt.formation-invalid',
      'front-geometry',
      'Counter Trey GT requires 11 unique offensive players with zero unresolved assignments.',
      'Restore 11 unique offensive players and clear unresolved items.',
    );
    return { findings };
  }

  const roleSet = new Set(play.players.map(p => p.role));
  if (roleSet.has('FB') || play.formation.personnel === '21') {
    hold(
      'gt.gf-gh-boundary',
      'front-geometry',
      '21-personnel / Fullback (FB) formations belong to Counter GF, never Counter Trey GT.',
      'Switch to 12-personnel Deuce Close for Counter Trey GT.',
    );
  }
  if (play.formation.personnel !== '12') {
    hold(
      'gt.personnel-mismatch',
      'front-geometry',
      `Counter Trey GT (catalog Deuce Close) requires 12 personnel; found ${play.formation.personnel} personnel.`,
      'Use 12-personnel Deuce Close (2 attached TEs, 2 WRs, 1 RB).',
    );
  }
  const unexpectedOff = play.players.filter(
    p => !LINE_SLOTS.includes(p.role as LineSlot) && p.role !== 'QB' && p.role !== 'RB' && !GT_PERIMETER_ROLES.has(p.role),
  );
  if (unexpectedOff.length > 0) {
    hold(
      'gt.personnel-mismatch',
      'front-geometry',
      `Unexpected offensive role(s) for Counter Trey GT: ${unexpectedOff.map(p => p.role).join(', ')}.`,
      'Use standard 12-personnel Deuce Close roles (LT, LG, C, RG, RT, QB, RB, Y, H, X, Z).',
    );
  }

  if (strengthOf(formationOf(play)) !== play.formation.strength) {
    hold(
      'gt.formation-invalid',
      'front-geometry',
      `Receiver alignment changed formation strength to ${strengthOf(formationOf(play))}, conflicting with declared strength (${play.formation.strength}).`,
      'Keep receiver strength aligned with play direction or flip the play cleanly.',
    );
  }

  const line = {} as Record<LineSlot, PlayPlayerV4>;
  for (const slot of LINE_SLOTS) {
    const p = play.players.find(pl => pl.role === slot);
    if (!p || !p.onLine || p.at.y < -1 || p.at.y > 0) {
      hold(
        'gt.formation-invalid',
        'front-geometry',
        `Missing or off-line offensive lineman ${slot}.`,
        'Set LT, LG, C, RG, RT on the line of scrimmage.',
      );
      return { findings };
    }
    line[slot] = p;
  }
  if (Math.abs(line.C.at.x) > 0.5) {
    hold('gt.formation-invalid', 'front-geometry', `Center C (${line.C.at.x.toFixed(2)} yd) must align over the ball.`, 'Restore C at x = 0.');
  }
  for (let i = 1; i < LINE_SLOTS.length; i++) {
    const gap = line[LINE_SLOTS[i]].at.x - line[LINE_SLOTS[i - 1]].at.x;
    if (gap < 1.2) {
      hold(
        'gt.formation-invalid',
        'front-geometry',
        `OL order/spacing broken between ${LINE_SLOTS[i - 1]} and ${LINE_SLOTS[i]} (${gap.toFixed(2)} yd < 1.2 yd).`,
        'Restore left-to-right OL order LT–LG–C–RG–RT.',
      );
      return { findings };
    }
  }
  const onLineCount = play.players.filter(p => p.onLine).length;
  if (onLineCount < 7) {
    hold(
      'gt.formation-invalid',
      'safety-boundary',
      `Illegal formation: only ${onLineCount} players on the line of scrimmage (minimum 7 required).`,
      'Place at least 7 players on the line of scrimmage.',
    );
  }

  const qb = play.players.find(p => p.role === 'QB');
  const rb = play.players.find(p => p.role === 'RB');
  if (!qb || !rb || qb.onLine || rb.onLine || rb.at.y > -4.0 || rb.at.y < -8.0 || Math.abs(rb.at.x) > 3.5) {
    hold(
      'gt.personnel-mismatch',
      'front-geometry',
      'Counter Trey GT (Deuce Close) requires QB and singleback RB cleanly aligned in the backfield.',
      'Align QB behind C and RB at singleback depth (-4.0 to -8.0 yd).',
    );
    return { findings };
  }
  if (Math.abs(qb.at.x - line.C.at.x) > 0.75 || qb.at.y > -1.2 || qb.at.y < -3.0) {
    hold(
      'gt.formation-invalid',
      'front-geometry',
      `Deuce Close Counter Trey GT requires under-center QB alignment (depth -1.2 to -3.0 yd, |x| <= 0.75 yd); found (${qb.at.x.toFixed(2)}, ${qb.at.y.toFixed(2)}).`,
      'Align QB under center behind C.',
    );
  }
  const qbRbDist = Math.hypot(rb.at.x - qb.at.x, rb.at.y - qb.at.y);
  if (qbRbDist < 2.5) {
    hold(
      'gt.formation-invalid',
      'front-geometry',
      `QB and RB start too close (${qbRbDist.toFixed(2)} yd < 2.50 yd for under-center Counter mesh).`,
      'Separate QB and singleback RB cleanly before rehearsing.',
    );
  }
  for (let i = 0; i < play.players.length; i++) {
    for (let j = i + 1; j < play.players.length; j++) {
      const pa = play.players[i];
      const pb = play.players[j];
      const sep = Math.hypot(pb.at.x - pa.at.x, pb.at.y - pa.at.y);
      if (sep < 1.0) {
        hold(
          'gt.formation-invalid',
          'front-geometry',
          `Offensive players ${pa.role} and ${pb.role} overlap at snap (${sep.toFixed(2)} yd < 1.00 yd).`,
          'Separate overlapping offensive players.',
        );
      }
    }
  }

  const dir: 1 | -1 = play.formation.strength === 'right' ? 1 : -1;
  const playsideTackle = dir === 1 ? line.RT : line.LT;
  const playsideGuard = dir === 1 ? line.RG : line.LG;
  const backsideGuard = dir === 1 ? line.LG : line.RG;
  const backsideTackle = dir === 1 ? line.LT : line.RT;

  const playsideTe = play.players.find(p => {
    const split = dir * (p.at.x - playsideTackle.at.x);
    return (p.role === 'Y' || p.role === 'TE') && p.onLine && split >= 1.0 && split <= 3.5;
  });
  const backsideTe = play.players.find(p => {
    const split = -dir * (p.at.x - backsideTackle.at.x);
    return (
      p.id !== playsideTe?.id &&
      (p.role === 'H' || p.role === 'Y' || p.role === 'TE') &&
      p.onLine &&
      split >= 1.0 &&
      split <= 3.5
    );
  });
  if (!playsideTe) {
    hold(
      'gt.personnel-mismatch',
      'front-geometry',
      `Counter Trey GT requires an attached play-side TE (Y/TE on-line, 1.0–3.5 yd outside ${playsideTackle.role}).`,
      'Align attached Y/TE on the play-side line of scrimmage.',
    );
  }
  if (!backsideTe) {
    const offLineH = play.players.find(p => p.role === 'H' && !p.onLine);
    hold(
      offLineH ? 'gt.gf-gh-boundary' : 'gt.personnel-mismatch',
      'front-geometry',
      offLineH
        ? 'Off-line H-back / sniffer belongs to Counter GH, not 12-personnel Deuce Close Counter Trey GT.'
        : `12-personnel Deuce Close Counter Trey GT requires an attached backside TE (H/Y/TE on-line, 1.0–3.5 yd outside ${backsideTackle.role}).`,
      'Align H on the backside line of scrimmage (attached TE) for 12-personnel Deuce Close GT.',
    );
  }

  const remainingWrs = play.players.filter(
    p =>
      !LINE_SLOTS.includes(p.role as LineSlot) &&
      p.id !== qb.id &&
      p.id !== rb.id &&
      p.id !== playsideTe?.id &&
      p.id !== backsideTe?.id,
  );
  const playsideWr = remainingWrs.find(p => p.at.x * dir > 0);
  const backsideWr = remainingWrs.find(p => p.at.x * dir < 0);
  if (!playsideWr || !backsideWr || remainingWrs.length !== 2) {
    hold(
      'gt.formation-invalid',
      'front-geometry',
      'Deuce Close Counter Trey GT requires one play-side WR (Z) and one backside WR (X) split outside the tight ends.',
      'Align X on the weak side and Z on the play side.',
    );
  }

  // 3. Validate 4-3 Over Cover 2 / Cover 3 defense BEFORE any lookup (never crash on malformed fronts!)
  const defense = play.defense;
  const frontId = defense?.frontId;
  const coverageId = defense?.coverageId;
  if (!defense || !isLiveFront(frontId) || !coverageId || !supportsFrontCoverage(frontId, coverageId)) {
    hold(
      'gt.front-unsupported',
      'front-geometry',
      'Counter Trey GT requires a valid live defensive front and coverage.',
      'Select 4-3 Over with Cover 2 or Cover 3.',
    );
    return { findings };
  }
  if (frontId !== '43-over') {
    hold(
      'gt.front-unsupported',
      'front-geometry',
      `AG 14 Counter Trey GT is verified against 4-3 Over only; ${frontId} requires front-specific combo/wrap rules held separately.`,
      'Select 4-3 Over (Cover 2 or Cover 3) for this Counter Trey GT install.',
    );
    return { findings };
  }
  if (coverageId !== 'cover-2' && coverageId !== 'cover-3') {
    hold(
      'gt.coverage-or-rotation-held',
      'safety-boundary',
      `Counter Trey GT on 4-3 Over supports Cover 2 and Cover 3 only; ${coverageId} requires a separate coverage-specific fit.`,
      'Select Cover 2 or Cover 3 on 4-3 Over.',
    );
    return { findings };
  }
  if (defense.rotation !== undefined) {
    hold(
      'gt.coverage-or-rotation-held',
      'safety-boundary',
      `Post-snap defensive rotation (${defense.rotation}) is held until rotation-specific GT fits are verified.`,
      'Clear post-snap defensive rotation.',
    );
  }
  if (defense.packageId || (defense.pressureIds && defense.pressureIds.length > 0)) {
    hold(
      'gt.pressure-held',
      'safety-boundary',
      'Defensive blitz/stunt packages require explicit pressure pull rules not yet modeled for Counter Trey GT.',
      'Clear defensive pressure/stunt packages.',
    );
  }

  const actualRoles = defense.defenders.map(d => d.role);
  const actualRoleSet = new Set(actualRoles);
  const missingDef = REQUIRED_43_OVER_ROLES.filter(r => !actualRoleSet.has(r));
  const extraDef = actualRoles.filter(r => !REQUIRED_43_OVER_ROLES.includes(r));
  if (
    defense.defenders.length !== 11 ||
    new Set(defense.defenders.map(d => d.id)).size !== 11 ||
    actualRoleSet.size !== 11 ||
    missingDef.length > 0 ||
    extraDef.length > 0
  ) {
    hold(
      'gt.defense-roster-invalid',
      'front-geometry',
      `Malformed 4-3 Over roster: missing [${missingDef.join(', ') || 'none'}], unexpected [${extraDef.join(', ') || 'none'}].`,
      `Restore exact 11 4-3 Over roles (${REQUIRED_43_OVER_ROLES.join(', ')}).`,
    );
    return { findings };
  }

  const defByRole = (role: DefenderRole) => defense.defenders.find(d => d.role === role);
  const deS = defByRole('DE-S');
  const dtS = defByRole('DT-S');
  const nt = defByRole('NT');
  const deW = defByRole('DE-W');
  const sam = defByRole('SAM');
  const mike = defByRole('MIKE');
  const will = defByRole('WILL');
  const cbs = defByRole('CB-S');
  const cbw = defByRole('CB-W');
  const ss = defByRole('SS');
  const fs = defByRole('FS');
  if (!deS || !dtS || !nt || !deW || !sam || !mike || !will || !cbs || !cbw || !ss || !fs) {
    hold('gt.defense-roster-invalid', 'front-geometry', 'Unable to bind all 11 4-3 Over defenders.', 'Restore 4-3 Over.');
    return { findings };
  }

  const checkDef = (cond: boolean, role: string, msg: string) => {
    if (!cond) {
      hold('gt.defense-alignment-invalid', 'front-geometry', `4-3 Over ${coverageId} ${role}: ${msg}`, `Realign ${role} cleanly.`);
    }
  };
  for (const d of defense.defenders) {
    checkDef(d.at.y >= 0.4, d.role, `y=${d.at.y.toFixed(2)} yd is on/behind LOS.`);
  }
  for (let i = 0; i < defense.defenders.length; i++) {
    for (let j = i + 1; j < defense.defenders.length; j++) {
      const a = defense.defenders[i];
      const b = defense.defenders[j];
      const sep = Math.hypot(b.at.x - a.at.x, b.at.y - a.at.y);
      if (sep < 0.85) {
        hold('gt.defense-alignment-invalid', 'front-geometry', `Defenders ${a.role} and ${b.role} overlap at snap (${sep.toFixed(2)} yd).`, 'Separate overlapping defenders.');
      }
    }
  }
  for (const dl of [deS, dtS, nt, deW]) {
    checkDef(dl.at.y >= 0.5 && dl.at.y <= 2.6, dl.role, `down lineman y=${dl.at.y.toFixed(2)} yd outside [0.5, 2.6].`);
  }
  checkDef(dir * deS.at.x >= 3.5 && dir * deS.at.x <= 8.5, 'DE-S', 'must align on play-side edge.');
  checkDef(dir * dtS.at.x >= 1.5 && dir * dtS.at.x <= 4.5, 'DT-S', 'must align as strong 3-tech interior.');
  checkDef(Math.abs(nt.at.x) <= 2.2, 'NT', 'must align in interior A-gap.');
  checkDef(dir * deW.at.x <= -3.5 && dir * deW.at.x >= -8.5, 'DE-W', 'must align on backside edge.');
  checkDef(mike.at.y >= 2.8 && mike.at.y <= 6.2 && dir * mike.at.x >= -0.75 && dir * mike.at.x <= 4.5, 'MIKE', 'stale or out-of-box MIKE.');
  checkDef(will.at.y >= 2.8 && will.at.y <= 6.2 && dir * will.at.x <= 0.5 && dir * will.at.x >= -6.5, 'WILL', 'stale or out-of-box WILL.');
  checkDef(sam.at.y >= 2.8 && sam.at.y <= 6.8 && dir * sam.at.x >= 3.5 && dir * sam.at.x <= 9.5, 'SAM', 'must align as play-side overhang.');
  checkDef(fs.at.y >= 9.0, 'FS', 'must align deep (y >= 9.0 yd).');
  if (coverageId === 'cover-2') {
    checkDef(ss.at.y >= 9.0, 'SS', 'Cover 2 SS must align two-high deep (y >= 9.0 yd).');
    checkDef(cbs.at.y >= 3.0 && cbs.at.y <= 8.5, 'CB-S', 'Cover 2 CB-S must align at cloud depth (3.0–8.5 yd).');
  } else {
    checkDef(ss.at.y >= 3.5 && ss.at.y <= 9.5 && dir * ss.at.x >= 2.5, 'SS', 'Cover 3 SS must align strong box/alley (y 3.5–9.5 yd, play-side).');
  }
  checkDef(dir * cbs.at.x >= 7.0 && cbs.at.y >= 2.0, 'CB-S', 'must align outside on play side.');
  checkDef(dir * cbw.at.x <= -7.0 && cbw.at.y >= 2.0, 'CB-W', 'must align outside on weak side.');

  // 4. Field boundary check across hashes
  const field = FIELD_PROFILES[play.fieldProfileId];
  if (!field) {
    hold('gt.formation-invalid', 'front-geometry', 'Unknown field profile.', 'Select nfhs-11@2026 or ncaa-11@2026.');
    return { findings };
  }
  const midX = fieldCenterX(field, play.ball.hash);
  const halfW = field.widthYd / 2;
  for (const p of play.players) {
    if (Math.abs(p.at.x - midX) >= halfW - 0.5) {
      hold('gt.out-of-bounds', 'front-geometry', `Player ${p.role} (${p.at.x.toFixed(1)} yd) is out of bounds on ${play.ball.hash} hash.`, 'Compress boundary WR split.');
    }
  }
  for (const d of defense.defenders) {
    if (Math.abs(d.at.x - midX) >= halfW - 0.25) {
      hold('gt.out-of-bounds', 'front-geometry', `Defender ${d.role} (${d.at.x.toFixed(1)} yd) is out of bounds on ${play.ball.hash} hash.`, 'Compress boundary alignment.');
    }
  }

  // 5. Explicit staff decisions runtime enum validation + installPolicy sync
  const requiredKeys: Array<keyof CounterTreyGtDecisions> = [
    'kickOrLog',
    'playsideFront',
    'insertOwner',
    'backsideFit',
    'defensiveEdgeRule',
    'backsideEdgeOwner',
    'handoffMode',
    'mirrorPullerRule',
  ];
  for (const key of requiredKeys) {
    const val = decisions?.[key];
    if (!val) {
      hold('gt.missing-decision', 'staff-choice', `Explicit staff decision required: ${key}.`, `Set ${key} explicitly.`);
    } else if (typeof val !== 'string' || !GT_DECISION_ENUMS[key].has(val)) {
      hold(
        'gt.invalid-decision',
        'staff-choice',
        `Unsupported value "${String(val)}" for "${key}". Allowed: ${[...GT_DECISION_ENUMS[key]].join(', ')}.`,
        `Choose a supported ${key} option.`,
      );
    }
  }
  if (!decisions || requiredKeys.some(k => typeof decisions[k] !== 'string' || !GT_DECISION_ENUMS[k].has(decisions[k]!))) {
    return { findings };
  }
  const d = decisions as CounterTreyGtDecisions;

  if (play.installPolicy !== undefined) {
    if (play.installPolicy.kind !== 'counter' || !validPolicy(play.installPolicy, 'counter')) {
      hold('gt.policy-mismatch', 'staff-choice', `Saved installPolicy (${play.installPolicy.kind}) is invalid for Counter.`, 'Attach a valid Counter installPolicy.');
    } else {
      const pHolds = policyHolds(play.installPolicy);
      if (pHolds.length > 0) {
        hold('gt.policy-mismatch', 'staff-choice', `Unresolved installPolicy choices: ${pHolds.map(h => h.rule.key).join(', ')}.`, 'Resolve installPolicy choices.');
      } else {
        const opts = play.installPolicy.install_options;
        const pEdge = opts.def_single_high_run_fit?.selected;
        const pSpillAns = opts.gap_edge_spill_response?.selected;
        const pBack = opts.backside_gap_protection_rule?.selected;
        const pMirror = opts.mirror_puller_convention?.selected;
        if (
          (pEdge === 'uniform_box_force' && d.defensiveEdgeRule !== 'box-force') ||
          ((pEdge === 'uniform_spill_overlap' || pEdge === 'split_counter_spill_vs_lead_lever') && d.defensiveEdgeRule !== 'spill-overlap')
        ) {
          hold('gt.policy-mismatch', 'staff-choice', `Saved installPolicy run fit (${pEdge}) disagrees with defensiveEdgeRule (${d.defensiveEdgeRule}).`, 'Sync installPolicy.');
        }
        if (
          d.defensiveEdgeRule === 'spill-overlap' &&
          ((pSpillAns === 'log_and_bounce' && d.kickOrLog !== 'log-and-bounce-vs-spill') ||
            (pSpillAns === 'stay_tight_inside' && d.kickOrLog !== 'fit-spill-tight-inside'))
        ) {
          hold('gt.policy-mismatch', 'staff-choice', `Saved installPolicy spill response (${pSpillAns}) disagrees with kickOrLog (${d.kickOrLog}).`, 'Sync installPolicy.');
        }
        if (
          (pBack === 'center_pull_switch_vs_over' && d.backsideFit !== 'center-pull-switch-vs-over') ||
          (pBack !== 'center_pull_switch_vs_over' && d.backsideFit === 'center-pull-switch-vs-over')
        ) {
          hold('gt.policy-mismatch', 'staff-choice', `Saved installPolicy backside rule (${pBack}) disagrees with backsideFit (${d.backsideFit}).`, 'Sync installPolicy.');
        }
        if (
          (pMirror === 'fixed_ol_positions' && d.mirrorPullerRule !== 'fixed-ol-positions') ||
          (pMirror === 'traveling_puller_athlete' && d.mirrorPullerRule !== 'traveling-puller-athlete')
        ) {
          hold('gt.policy-mismatch', 'staff-choice', `Saved installPolicy mirror convention (${pMirror}) disagrees with mirrorPullerRule (${d.mirrorPullerRule}).`, 'Sync installPolicy.');
        }
      }
    }
  }

  if (d.handoffMode === 'read-option-keep') {
    hold('gt.read-option-separate-install', 'staff-choice', 'Counter Trey GT models a called handoff only. Counter Read / Bash requires a separate install.', 'Set handoffMode to called-handoff.');
  }
  if (d.defensiveEdgeRule === 'spill-overlap' && d.kickOrLog === 'kick-out-default') {
    hold('gt.edge-spill-conflict', 'staff-choice', 'DE-S is spilling the kick puller; kick-out-default is unresolved against spill.', 'Choose log-and-bounce-vs-spill or fit-spill-tight-inside.');
  }

  // 6. STRICT 1:1 SAVED PLAYDOC <-> STAFF DECISIONS ASSIGNMENT SYNC (Fixes AG13 Center-Pull & Combo Mismatches!)
  if (play.assignments.some(a => a.kind === 'motion')) {
    hold('gt.motion-held', 'safety-boundary', 'Pre-snap motion on Counter Trey GT is held until the shared negative-time clock is wired.', 'Clear motion edits.');
  }
  if (play.assignments.some(a => a.kind === 'route' || a.kind === 'protect')) {
    hold('gt.assignment-mismatch', 'safety-boundary', 'Pass route or protection assignments conflict with Counter Trey GT run call.', 'Clear pass edits.');
  }

  const byPlayer = new Map<string, AssignmentV4[]>();
  for (const a of play.assignments) {
    const list = byPlayer.get(a.playerId) ?? [];
    list.push(a);
    byPlayer.set(a.playerId, list);
  }
  for (const [pid, list] of byPlayer.entries()) {
    if (list.length > 1) {
      const role = play.players.find(p => p.id === pid)?.role ?? pid;
      hold('gt.assignment-mismatch', 'safety-boundary', `Player ${role} (${pid}) has ${list.length} conflicting assignments.`, `Leave one assignment on ${role}.`);
    }
  }

  const rbTrack = (byPlayer.get(rb.id) ?? []).find((a): a is Extract<AssignmentV4, { kind: 'run-track' }> => a.kind === 'run-track');
  if (runTracks.length !== 1 || !rbTrack || rbTrack.track.aimingPoint !== 'C-gap' || rbTrack.track.side !== 'strong' || rbTrack.track.read !== 'follow-puller') {
    hold('gt.assignment-mismatch', 'staff-choice', 'Counter Trey GT requires one RB run-track aimed at strong C-gap with read "follow-puller".', 'Restore RB track.');
  }

  const reads = play.assignments.filter((a): a is Extract<AssignmentV4, { kind: 'read' }> => a.kind === 'read');
  const qbRead = (byPlayer.get(qb.id) ?? []).find((a): a is Extract<AssignmentV4, { kind: 'read' }> => a.kind === 'read');
  if (reads.length !== 1 || !qbRead || !qbRead.key.trim() || !qbRead.rule.trim()) {
    hold('gt.assignment-mismatch', 'staff-choice', 'Counter Trey GT requires one QB called-handoff exchange assignment.', 'Restore QB exchange.');
  } else if (KEEP_OPTION_PATTERN.test(qbRead.key) || KEEP_OPTION_PATTERN.test(qbRead.rule)) {
    hold('gt.read-option-separate-install', 'staff-choice', `QB assignment ("${qbRead.key}") implies a keep/read option.`, 'Restore called-handoff QB exchange.');
  }

  const blockRuleOf = (p: PlayPlayerV4): BlockRule | undefined => {
    const a = (byPlayer.get(p.id) ?? []).find((item): item is Extract<AssignmentV4, { kind: 'block' }> => item.kind === 'block');
    return a?.rule;
  };
  const requireExactBlock = (p: PlayPlayerV4, expected: BlockRule, code: GtFindingCode, desc: string) => {
    const actual = blockRuleOf(p);
    if (actual !== expected) {
      hold(
        code,
        'staff-choice',
        `Saved block rule on ${p.role} is "${actual ?? 'missing'}", disagreeing with ${desc} (requires "${expected}").`,
        `Update ${p.role}'s saved blocking rule to "${expected}" so PlayDoc, job card, and 60 Hz movement match 1:1.`,
      );
    }
  };

  // Play-side front rule 1:1 sync: combo-to-will requires RG='combo' & RT='combo'; solo-down-wall requires RG='down' & RT='down'!
  const expectedPsRule: BlockRule = d.playsideFront === 'psg-and-pst-combo-to-will' ? 'combo' : 'down';
  requireExactBlock(playsideGuard, expectedPsRule, 'gt.saved-doc-decision-mismatch', `playsideFront=${d.playsideFront}`);
  requireExactBlock(playsideTackle, expectedPsRule, 'gt.saved-doc-decision-mismatch', `playsideFront=${d.playsideFront}`);

  if (playsideTe) {
    requireExactBlock(playsideTe, 'down', 'gt.assignment-mismatch', 'play-side TE down wall to MIKE');
  }

  // Center-Pull Switch 1:1 sync (NEVER silently pull C while saved PlayDoc still says LG=pull-kick & C=base!)
  const centerPull = d.backsideFit === 'center-pull-switch-vs-over';
  if (centerPull) {
    requireExactBlock(line.C, 'pull-kick', 'gt.saved-doc-decision-mismatch', 'backsideFit=center-pull-switch-vs-over (C kicks DE-S)');
    requireExactBlock(backsideGuard, 'base', 'gt.saved-doc-decision-mismatch', 'backsideFit=center-pull-switch-vs-over (BSG locks NT)');
  } else {
    requireExactBlock(backsideGuard, 'pull-kick', 'gt.saved-doc-decision-mismatch', 'standard BSG kick puller');
    requireExactBlock(line.C, 'base', 'gt.saved-doc-decision-mismatch', 'standard C back-block on NT');
  }

  // Wrapper (BST) always pull-lead on GT!
  requireExactBlock(backsideTackle, 'pull-lead', 'gt.assignment-mismatch', 'GT backside tackle wrap to SAM');

  // Backside TE H 1:1 sync: backside-te-seals-edge requires H='base'; qb-boot-fake-holds-edge requires H='down' (cutoff release)
  if (backsideTe) {
    const expectedH: BlockRule = d.backsideEdgeOwner === 'backside-te-seals-edge' ? 'base' : 'down';
    requireExactBlock(backsideTe, expectedH, 'gt.saved-doc-decision-mismatch', `backsideEdgeOwner=${d.backsideEdgeOwner}`);
  }

  // Play-side WR Z stalk block
  if (backsideWr)requireExactBlock(backsideWr,'base','gt.assignment-mismatch','backside screen of CB-W');
  if (playsideWr) {
    requireExactBlock(playsideWr, 'base', 'gt.assignment-mismatch', 'play-side WR stalk on CB-S');
  }

  if (findings.some(f => f.severity === 'hold') || !playsideTe || !backsideTe || !playsideWr || !backsideWr) {
    return { findings };
  }

  const kickPuller = centerPull ? line.C : backsideGuard;
  const backsideInsideBlocker = centerPull ? backsideGuard : line.C;

  return {
    findings,
    resolvedDecisions: d,
    lineup: {
      dir,
      frontId: '43-over',
      coverageId,
      line,
      qb,
      rb,
      playsideTe,
      backsideTe,
      playsideWr,
      backsideWr,
      kickPuller,
      wrapPuller: backsideTackle,
      playsideGuard,
      playsideTackle,
      backsideGuard,
      backsideTackle,
      backsideInsideBlocker,
      center: line.C,
      underCenter: true,
      defense: { deS, dtS, nt, deW, sam, mike, will, cbs, cbw, ss, fs },
    },
  };
}
