// Draft, versioned examples for installation checks. Only the checks below are
// implemented. The metadata is not an officiating or in-game transmission service.
import { playerEligibility, restrictedNumber } from './eligibility';
import type { GateFinding } from './gateTypes';
import type { PlayDocV4, PlayPlayerV4 } from './playDocumentV4';
import type { NodeVerification } from './ruleNode';

type Range = readonly [number, number];

// ===================== LAYER 1 — JurisdictionProfile =====================
export type JurisdictionId = string; // e.g. 'nfhs-11@2026', 'tx-uil-11@2026', 'pw-8u@2026', 'flag-7v7@nfhs2026'
export interface JurisdictionProfile {
  id: JurisdictionId;
  layer: 'national' | 'state' | 'league';
  extends?: JurisdictionId; // National → State → League; resolve() deep-merges, child wins
  governingBody: 'NFHS' | 'NCAA' | 'UIL' | 'PopWarner' | 'USAFootball' | 'NFLFlag' | 'StateAssoc' | 'League';
  season: string;
  sport: 'tackle' | 'flag';
  playersPerSide: 11 | 9 | 8 | 7 | 6 | 5;
  ageBand?: 'mitey-mite' | '8u' | '9u' | '10u' | '11u' | '12u' | '14u' | 'hs';
  field: { widthYd: number; lengthYd: number; endZoneYd: number;
           hashFromCenterYd: number | null;
           numbersFromSidelineYd?: number; noRunZonesYd?: number[];
           markedAs?: JurisdictionId };
  line: { minOnLine: number; exactlyOnLine?: number; maxBacks?: number };
  eligibility: { model: 'ends-and-backs' | 'all-eligible';
                 numberingEnforced: boolean;
                 ineligibleRanges?: Range[]; qbEligibleUnderCenter?: boolean | 'unsupported';
                 ineligibleDownfieldYd?: number; kickFormationException?: boolean };
  motion: { maxInMotion: number; forwardProhibited: boolean; setSeconds: number;
            motionAllowed: boolean; shiftResetRequired: boolean };
  offenseBans?: { trips?: boolean; qbSneak?: boolean; qbRunPastLos?: boolean };
  defenseBans?: { blitz?: boolean; headUpCenter?: boolean; aGapDefenders?: boolean;
                  minDepthYd?: Partial<Record<'LB' | 'CB' | 'S', number>>; fixedFront?: string;
                  rushLineYd?: number };
  sidelineTech: { coachTablets: 'allowed' | 'booth-only' | 'prohibited';
                  playerVideoZone: 'outside-9yd-marks' | 'locker-room-only' | 'prohibited';
                  helmetRadios: boolean;
                  wearablePlayCall: 'card-only' | 'one-way-digital-from-booth' | 'prohibited';
                  playCards: Array<'wrist' | 'belt'> };
  contact?: { perDayMin?: number; perWeekMin?: number; perPracticeMin?: number; liveDaysPerWeek?: number;
              headOnDrillMaxYd?: number; headOnBeyondHalfSpeedYd?: number; seasonSplit?: string; heatAcclimatizationDays?: number };
  clock: { playClockSec: number; adminPlayClockSec?: number; firstDownStopsClock: boolean; oobRestartsOnSnap: boolean };
  kicking?: { kickoffFrom?: number; touchbackTo?: number; kickoffs: boolean; puntRush: boolean; fieldGoalPoints?: number };
  mercy?: { marginPts: number; earliestQuarter: 1 | 2 | 3 | 4; checkedAt?: 'any' | 'end-of-q2';
            clock: 'running'; reverts: boolean; coachOption: boolean } | null;
  overtime?: { startYardLine: number; timeoutsPerPeriod: number; procedure: 'nfhs-book' | 'state' | 'ncaa' } | null;
  verification: NodeVerification;
}

const legacyId = 'eleven-player@1';
const official = (evidenceId: string, locator: string, independenceGroup: string) =>
  ({ evidenceId, locator, independenceGroup, claimClass: 'official-rule' as const });
const draft = (note: string, ...evidence: ReturnType<typeof official>[]): NodeVerification =>
  ({ status: 'draft', note, evidence });
const nfhsCards = official('https://www.nfhs.org/sports/football/rules', '2026 Rule 1-5-3c(9)', 'NFHS');
const nfhsLine = official('https://www.nfhs.org/resources/sports/football-rules-changes-2019', '7-2-5', 'NFHS');
const nfhsNumbers = official('https://www.osaa.org/docs/fbl/2023%20Football%20rule%20changes.pdf', '7-2-5b and 7-5-6a', 'NFHS');
const texas = official('https://www.uiltexas.org/files/athletics/Wearable_Technology_Document.pdf', '2025 wearable guidance', 'UIL');
const popPortal = official('https://www.popwarner.com/Default.aspx?tabid=1579496',
  'Pop Warner Official Rule Book & Admin Manual portal (confirm current season adoption and local league exceptions)', 'PopWarner');
const pop = official('https://dt5602vnjxv0c.cloudfront.net/portals/21799/docs/2026-2027%20official%20rules_%20football.pdf',
  'Pop Warner 2026–27 Official Rules – Football, Part V (11-Man Tackle; verify current Rules 13 & 28 numbering/sideline-tech sections and local league exceptions directly in PDF)', 'PopWarner');
const popPunt = official('https://dt5602vnjxv0c.cloudfront.net/portals/21799/docs/2026-2027%20official%20rules_%20football.pdf',
  'Pop Warner 2026–27 11-Man Tackle, Part V Rule 1 §3 A.2 (8U/9U no punt rush; confirm local league/conference exceptions with official)', 'PopWarner');
const rookie = official('https://assets.usafootball.com/documents/rookietackle/resources/ADM-Rookie-Tackle-7-Player-Rule-Book.pdf',
  'Seven-player offensive and defensive adjustments', 'USAFootball');

// Preserve the old drawing contract. No roster data or numbered jersey was
// required in this profile. It does not stand in for any state's active rules.
const legacy: JurisdictionProfile = {
  id: legacyId, layer: 'national', governingBody: 'League', season: 'legacy',
  sport: 'tackle', playersPerSide: 11,
  field: { widthYd: 53.33, lengthYd: 100, endZoneYd: 10, hashFromCenterYd: 8.89 },
  line: { minOnLine: 7 },
  eligibility: { model: 'ends-and-backs', numberingEnforced: false, qbEligibleUnderCenter: 'unsupported' },
  motion: { maxInMotion: 1, forwardProhibited: true, setSeconds: 1, motionAllowed: true, shiftResetRequired: true },
  sidelineTech: { coachTablets: 'prohibited', playerVideoZone: 'prohibited', helmetRadios: false,
    wearablePlayCall: 'card-only', playCards: ['wrist', 'belt'] },
  clock: { playClockSec: 40, adminPlayClockSec: 25, firstDownStopsClock: true, oobRestartsOnSnap: true },
  verification: draft('Legacy structural checks only. Confirm local rules before teaching.'),
};

type Overlay<T> = T extends readonly unknown[] ? T : T extends object ? { [K in keyof T]?: Overlay<T[K]> } : T;
type Child = Overlay<JurisdictionProfile> & Pick<JurisdictionProfile, 'id' | 'layer' | 'verification'> & { extends: string };
const youth = (ageBand: '8u' | '9u'): Child => ({
  id: 'pw-' + ageBand + '@2026', layer: 'league', extends: 'pw-11@2026', ageBand,
  defenseBans: { headUpCenter: true, blitz: true, minDepthYd: { LB: 3, CB: 5, S: 7 } },
  kicking: { kickoffs: false, puntRush: false },
  verification: draft('Training-level overlay. Pop Warner 2026–27 11-Man Tackle Part V Rule 1 §3 A.2 prohibits punt rush at 8U/9U. Confirm current league adoption.', pop, popPunt),
});
const seeds: (JurisdictionProfile | Child)[] = [
  legacy,
  {
    ...legacy, id: 'nfhs-11@2026', season: '2026', ageBand: 'hs', governingBody: 'NFHS',
    line: { minOnLine: 5, maxBacks: 4 },
    eligibility: { ...legacy.eligibility, numberingEnforced: true, ineligibleRanges: [[50, 79]] },
    sidelineTech: { ...legacy.sidelineTech, coachTablets: 'allowed', playerVideoZone: 'outside-9yd-marks' },
    kicking: { kickoffs: true, puntRush: true },
    verification: draft('Ordinary scrimmage snaps only. Confirm state adoption and kick exceptions.', nfhsCards, nfhsLine, nfhsNumbers),
  },
  {
    ...legacy, id: 'ncaa-11@2026', season: '2026', governingBody: 'NCAA',
    field: { ...legacy.field, hashFromCenterYd: 6.67 }, line: { minOnLine: 5, maxBacks: 4 },
    eligibility: { ...legacy.eligibility, numberingEnforced: true, ineligibleRanges: [[50, 79]] },
    kicking: { kickoffs: true, puntRush: true },
    verification: draft('College geometry and ordinary snap assumptions only. Confirm this season’s edition.'),
  },
  {
    id: 'tx-uil-11@2026', season: '2026', layer: 'state', extends: 'ncaa-11@2026', governingBody: 'UIL', ageBand: 'hs',
    field: { hashFromCenterYd: 8.89, markedAs: 'hs-11@1' },
    sidelineTech: { coachTablets: 'booth-only', playerVideoZone: 'locker-room-only', wearablePlayCall: 'one-way-digital-from-booth' },
    verification: draft('Press box only, one-way calls. 2025 guidance pending current UIL confirmation.', texas),
  },
  {
    id: 'pw-11@2026', layer: 'league', extends: 'nfhs-11@2026', governingBody: 'PopWarner', ageBand: undefined,
    eligibility: { numberingEnforced: false, ineligibleRanges: [] },
    sidelineTech: { coachTablets: 'prohibited', playerVideoZone: 'prohibited', wearablePlayCall: 'prohibited' },
    // Do not inherit NFHS punt rush permission into generic Pop Warner before age band is bound.
    kicking: undefined,
    verification: draft('2026–27 Pop Warner Football Official Rules draft reference. Exact section verification for numbering/sideline tech, age-band kicking limits, state adoptions and local league exceptions remains unverified pending official check.', pop, popPortal),
  },
  youth('8u'), youth('9u'),
  {
    ...legacy, id: 'rookie-tackle-7@2026', layer: 'league', season: '2026', governingBody: 'USAFootball', playersPerSide: 7,
    field: { widthYd: 35 + 1/3, lengthYd: 40, endZoneYd: 10, hashFromCenterYd: null },
    line: { minOnLine: 4, exactlyOnLine: 4 },
    offenseBans: { trips: true, qbSneak: true }, defenseBans: { aGapDefenders: true, headUpCenter: true },
    kicking: { kickoffs: false, puntRush: false },
    verification: draft('Seven-player Rookie Tackle example only. Confirm local adoption and edition.', rookie),
  },
];

// Inputs are authored here. Replace arrays, discriminated verification records
// and explicit nulls atomically. Never let inherited approvals leak to a child.
function merge(base: unknown, child: unknown): unknown {
  if (!base || !child || typeof base !== 'object' || typeof child !== 'object' ||
      Array.isArray(base) || Array.isArray(child)) return child;
  const result: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(child)) {
    if (value === undefined) delete result[key];
    else result[key] = key === 'verification' ? value : merge(result[key], value);
  }
  return result;
}
function frozen<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(frozen);
    Object.freeze(value);
  }
  return value;
}
function registry() {
  const result: Record<string, JurisdictionProfile> = Object.create(null);
  for (const entry of seeds) {
    if (result[entry.id] || (entry.extends && !result[entry.extends])) throw new Error('Invalid profile ancestry for ' + entry.id);
    const profile = (entry.extends ? merge(result[entry.extends], entry) : entry) as JurisdictionProfile;
    result[entry.id] = profile;
  }
  return frozen(result);
}
export const JURISDICTIONS: Readonly<Record<string, JurisdictionProfile>> = registry();

export function resolveJurisdiction(id: JurisdictionId): JurisdictionProfile {
  if (!JURISDICTIONS[id]) throw new Error('Unknown jurisdiction profile: ' + id);
  return JURISDICTIONS[id];
}

export type PuntRushPermission =
  | { status: 'allowed'; profileId: string; season: string; format: string }
  | { status: 'prohibited'; profileId: string; season: string; format: string; locator: string; reason: string }
  | { status: 'disabled'; profileId: string; reason: string }
  | { status: 'unverified'; profileId?: string; reason: string }
  | { status: 'unknown-profile'; profileId: string; reason: string };

/**
 * Evaluate competition-level punt-rush permission separately from staff choices.
 * Strictest bound profile wins across both an explicitly bound play profile and
 * a team-level restriction applied to the generic stock path (`eleven-player@1`).
 * Unknown kicking permission always stays held pending verification.
 */
export function puntRushPermission(jurisdictionId?: string, teamJurisdictionId?: string): PuntRushPermission {
  const bound = jurisdictionId ? JURISDICTIONS[jurisdictionId] : undefined;
  const team = teamJurisdictionId ? JURISDICTIONS[teamJurisdictionId] : undefined;
  if (jurisdictionId && !bound) {
    return { status: 'unknown-profile', profileId: jurisdictionId, reason: 'Confirm this competition before rehearsing kicks.' };
  }
  if (teamJurisdictionId && !team) {
    return { status: 'unknown-profile', profileId: teamJurisdictionId, reason: 'Confirm this team competition before rehearsing kicks.' };
  }
  const active = [bound, team].filter((p): p is JurisdictionProfile => !!p);
  const reduced = active.find(p => p.playersPerSide === 7);
  if (reduced) {
    return { status: 'disabled', profileId: reduced.id, reason: 'Special teams disabled. No punt rep for this format.' };
  }
  const banned = active.find(p => p.kicking?.puntRush === false);
  if (banned) {
    const isPopWarner = banned.governingBody === 'PopWarner';
    const season = isPopWarner ? '2026–27' : banned.season;
    const format = banned.playersPerSide + '-man ' + banned.sport + (banned.ageBand ? ' (' + banned.ageBand.toUpperCase() + ')' : '');
    const locator = isPopWarner ? 'Pop Warner 2026–27 11-Man Tackle, Part V Rule 1 §3 A.2' : banned.id + ' kicking policy';
    return {
      status: 'prohibited', profileId: banned.id, season, format, locator,
      reason: locator + ' prohibits punt rush for ' + format + ' [' + banned.id + '].',
    };
  }
  const permitted = active.find(p => p.kicking?.puntRush === true);
  if (permitted) {
    return {
      status: 'allowed', profileId: permitted.id, season: permitted.season,
      format: permitted.playersPerSide + '-man ' + permitted.sport,
    };
  }
  const label = bound?.id ?? team?.id;
  return {
    status: 'unverified', profileId: label,
    reason: 'Competition punt-rush permission is unverified' + (label ? ' for ' + label : '') +
      '. Confirm your official rulebook before rehearsing live rush.',
  };
}

export function jurisdictionForPlay(play: PlayDocV4): JurisdictionProfile {
  return JURISDICTIONS[play.ruleProfileId] ?? frozen({
    ...legacy, id: play.ruleProfileId, verification: {
      status: 'insufficient', note: 'Unknown jurisdiction. Choose a supported profile.', evidence: [],
    },
    sidelineTech: { ...legacy.sidelineTech, wearablePlayCall: 'prohibited', playCards: [] },
  } satisfies JurisdictionProfile);
}

// Export capabilities only. No transmission, player video sharing or device integration.
export function sidelineOutputs(profile: JurisdictionProfile) {
  const { playCards, wearablePlayCall } = profile.sidelineTech;
  const known = !!JURISDICTIONS[profile.id] && profile.verification.status !== 'insufficient';
  const digital = known && wearablePlayCall === 'one-way-digital-from-booth';
  return {
    wristband: known && playCards.includes('wrist'), beltCard: known && playCards.includes('belt'),
    playerVideoShare: false, digitalWearable: digital ? 'booth only' as const : 'withheld' as const,
    printedOnly: !digital,
  };
}

/** Field dimensions a play was drawn against. Versioned like rule profiles: a change is a new id, never an edit. */
export type FieldProfile = { id: string; name: string; widthYd: number; hashFromCenterYd: number };
export const DEFAULT_FIELD_PROFILE_ID = 'hs-11@1';

function projectField(id: string, name: string, jurisdiction: string): FieldProfile {
  const { widthYd, hashFromCenterYd } = JURISDICTIONS[jurisdiction].field;
  if (hashFromCenterYd === null) throw new Error('A hash-free field cannot be projected as a marked field.');
  return Object.freeze({ id, name, widthYd, hashFromCenterYd });
}
export const FIELD_PROFILES: Readonly<Record<string, FieldProfile>> = Object.freeze({
  [DEFAULT_FIELD_PROFILE_ID]: projectField(DEFAULT_FIELD_PROFILE_ID, 'High school 11-player', 'eleven-player@1'),
  'ncaa-11@1': projectField('ncaa-11@1', 'College 11-player', 'ncaa-11@2026'),
});

// Project a rule profile to an existing drawing contract only if the actual
// markings match. A smaller or unmarked field cannot borrow 11-player geometry.
export function fieldForJurisdiction(profile: JurisdictionProfile): FieldProfile | undefined {
  const field = profile.field;
  return profile.playersPerSide === 11 ? Object.values(FIELD_PROFILES).find(candidate =>
    (!field.markedAs || field.markedAs === candidate.id) &&
    field.widthYd === candidate.widthYd && field.hashFromCenterYd === candidate.hashFromCenterYd) : undefined;
}

// Stored motion describes timing relative to the snap (t = 0). The existing
// player marker is the snap location. Never infer a path or a speed from a label.
export type MotionTiming = {
  startsAt: number; endsAt: number;
  inMotionAtSnap?: boolean; forwardAtSnap?: boolean;
};
export function validMotionTiming(value: unknown): value is MotionTiming {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const t = value as Partial<MotionTiming>;
  return Object.keys(t).every(key => ['startsAt','endsAt','inMotionAtSnap','forwardAtSnap'].includes(key)) &&
    typeof t.startsAt === 'number' && Number.isFinite(t.startsAt) &&
    typeof t.endsAt === 'number' && Number.isFinite(t.endsAt) && t.startsAt < t.endsAt && t.endsAt <= 0 &&
    (t.inMotionAtSnap === undefined || typeof t.inMotionAtSnap === 'boolean') &&
    (!t.inMotionAtSnap || t.endsAt === 0) &&
    (t.forwardAtSnap === undefined || (t.inMotionAtSnap === true && typeof t.forwardAtSnap === 'boolean'));
}

// Optional analyst input. A legacy 'motion' label alone supplies neither
// a destination nor timing, so it cannot be treated as a completed shift.
export type PreSnap = {
  snapAt: number;
  moves: {
    playerId: string; startsAt: number; endsAt: number;
    at: PlayPlayerV4['at']; onLine: boolean;
    // A mover still active at the snap must declare direction at that instant.
    inMotionAtSnap?: boolean; forwardAtSnap?: boolean;
  }[];
};

export function storedPreSnap(play: PlayDocV4): PreSnap | undefined {
  const moves: PreSnap['moves'] = [];
  for (const a of play.assignments) {
    if (a.kind !== 'motion' || !validMotionTiming(a.timing)) continue;
    const mover = play.players.find(player => player.id === a.playerId);
    if (mover) moves.push({
      ...a.timing, playerId: mover.id, at: { ...mover.at }, onLine: mover.onLine,
      // A saved flag cannot override a forward final segment.
      ...(a.timing.inMotionAtSnap && (a.path?.at(-2)?.y ?? 0) < 0 ? {forwardAtSnap:true} : {}),
    });
  }
  if (moves.length) return { snapAt: 0, moves };
}

const stop = (ruleLocator: string, message: string, playerIds: string[] = [], defenderIds: string[] = []): GateFinding => ({
  gate: 'G-jurisdiction', ruleLocator, message,
  question: 'How will you adjust the call or confirm the applicable competition rules?',
  playerIds, ...(defenderIds.length && { defenderIds }),
  pauses: ['3d', 'player-check', 'print', 'wristband', 'belt-card'],
});

function atSnap(play: PlayDocV4, profile: JurisdictionProfile, findings: GateFinding[], timeline?: PreSnap) {
  const moving = play.assignments.filter(a => a.kind === 'motion').map(a => a.playerId);
  if (timeline !== undefined && (!Array.isArray(timeline?.moves) || !Number.isFinite(timeline.snapAt))) {
    findings.push(stop('post-shift-recheck', 'Check the shift and snap times.', moving));
    return play.players;
  }
  const missing = moving.filter(id => !timeline?.moves.some(m => m?.playerId === id) ||
    moving.indexOf(id) !== moving.lastIndexOf(id));
  if (missing.length) findings.push(stop('post-shift-recheck', 'Confirm the final alignment and timing of the motion.', missing));
  if (!timeline?.moves.length) return play.players;
  const { snapAt, moves } = timeline;
  const known = new Set(play.players.map(p => p.id));
  if (moves.some(m => !m || !known.has(m.playerId) || !Number.isFinite(m.startsAt) ||
      !Number.isFinite(m.endsAt) || m.endsAt <= m.startsAt || m.endsAt > snapAt ||
      typeof m.onLine !== 'boolean' || !Number.isFinite(m.at?.x) || !Number.isFinite(m.at?.y) ||
      (m.inMotionAtSnap !== undefined && typeof m.inMotionAtSnap !== 'boolean') ||
      (m.forwardAtSnap !== undefined && typeof m.forwardAtSnap !== 'boolean') ||
      (m.inMotionAtSnap && m.endsAt !== snapAt))) {
    findings.push(stop('post-shift-recheck', 'Confirm each mover, position and time at the snap.'));
    return play.players;
  }
  const positions = new Map(play.players.map(p => [p.id, p]));
  const active = moves.filter(m => m.inMotionAtSnap);
  const policy = profile.motion;
  if (active.length > (policy.motionAllowed ? policy.maxInMotion : 0) || active.some(m => m.onLine)) {
    findings.push(stop('motion-count', 'Check how many backs are in motion at the snap.', active.map(m => m.playerId)));
  }
  if (policy.forwardProhibited && active.some(m => m.forwardAtSnap !== false)) {
    findings.push(stop('motion-not-forward', 'Confirm motion is not toward the opponent at the snap.', active.map(m => m.playerId)));
  }
  const lastEnd = new Map<string, number>();
  let resetAt = -Infinity;
  for (const m of [...moves].sort((a,b) => a.startsAt - b.startsAt)) {
    if (m.startsAt < (lastEnd.get(m.playerId) ?? -Infinity)) {
      findings.push(stop('post-shift-recheck', 'One player cannot make two moves simultaneously.', [m.playerId]));
    }
    lastEnd.set(m.playerId, m.endsAt);
    if (!m.inMotionAtSnap) resetAt = Math.max(resetAt, m.endsAt);
    positions.set(m.playerId, { ...positions.get(m.playerId)!, at: m.at, onLine: m.onLine });
  }
  const setUntil = Math.min(snapAt, ...active.map(m => m.startsAt));
  if (policy.shiftResetRequired && setUntil - resetAt + 1e-9 < policy.setSeconds) {
    findings.push(stop('one-second-set', 'All players must reset together for ' + policy.setSeconds +
      ' second after a shift before motion or the snap.', [...lastEnd.keys()]));
  }
  return [...positions.values()];
}

function checkAlignment(players: PlayPlayerV4[], play: PlayDocV4, profile: JurisdictionProfile, findings: GateFinding[]) {
  const { line, eligibility } = profile;
  const onLine = players.filter(p => p.onLine);
  const backs = players.filter(p => !p.onLine);
  if (players.length > profile.playersPerSide || (profile.id === legacyId && players.length !== profile.playersPerSide)) {
    findings.push(stop('player-count', 'Check the number of players for this format.', players.map(p => p.id)));
  }
  if (onLine.length < line.minOnLine || (line.exactlyOnLine !== undefined && onLine.length !== line.exactlyOnLine)) {
    findings.push(stop('on-line-count', 'Check how many players are on the line at the snap.', onLine.map(p => p.id)));
  }
  if (line.maxBacks !== undefined && backs.length > line.maxBacks) {
    findings.push(stop('max-backs', 'No more than ' + line.maxBacks + ' backs may be off the line.', backs.map(p => p.id)));
  }
  if (eligibility.numberingEnforced && onLine.filter(p => restrictedNumber(p.jerseyNumber, eligibility)).length < 5) {
    findings.push(stop('line-numbering', 'Confirm five linemen numbered 50–79 for an ordinary scrimmage snap.',
      onLine.map(p => p.id)));
  }
  const missingNumbers: PlayPlayerV4[] = [];
  for (const route of play.assignments) {
    if (route.kind !== 'route') continue;
    const receiver = players.find(p => p.id === route.playerId);
    const status = receiver && playerEligibility(receiver, players, eligibility);
    if (receiver && status === 'unsupported' && eligibility.numberingEnforced && receiver.jerseyNumber === undefined) {
      missingNumbers.push(receiver);
    } else if (!receiver || status === 'unsupported') {
      findings.push(stop('eligibility-unknown', 'Confirm the receiver’s number and position at the snap.', [route.playerId]));
    } else if (status === 'ineligible') {
      findings.push(restrictedNumber(receiver.jerseyNumber, eligibility)
        ? stop('receiver-number', receiver.role + ' wears #' + receiver.jerseyNumber + ', an ineligible receiver number in this profile.', [receiver.id])
        : stop('covered-receiver', receiver.role + ' is covered on the line at the snap.', [receiver.id]));
    }
  }
  if (missingNumbers.length) {
    findings.push(stop('eligibility-unknown', 'Enter jersey numbers for ' +
      missingNumbers.map(p => p.role).join(', ') + ' to check eligibility.', missingNumbers.map(p => p.id)));
  }
}

function checkField(players: PlayPlayerV4[], play: PlayDocV4, profile: JurisdictionProfile, findings: GateFinding[]) {
  // Stored drawings retain their own markings. A reduced-format field has
  // its own sidelines and may not have hash marks at all.
  const field = profile.playersPerSide === 11 ? FIELD_PROFILES[play.fieldProfileId] : profile.field;
  if (!field || !Object.hasOwn(FIELD_PROFILES, play.fieldProfileId) || (play.ball.hash !== 'middle' && field.hashFromCenterYd === null)) {
    findings.push(stop('field-profile', 'Confirm the field markings and ball spot for this format.'));
    return;
  }
  if (profile.id !== legacyId && profile.playersPerSide === 11 &&
      fieldForJurisdiction(profile)?.id !== play.fieldProfileId) {
    findings.push(stop('field-profile', 'The saved hash marks do not match the selected rules. Reapply this profile to refit the drawing.'));
  }
  const offset = (field.hashFromCenterYd ?? 0) * (play.ball.hash === 'left' ? -1 : play.ball.hash === 'right' ? 1 : 0);
  const outside = (x: number) => Math.abs(x + offset) >= field.widthYd / 2;
  const ids = new Set(players.filter(p => outside(p.at.x)).map(p => p.id));
  for (const route of play.assignments) {
    if (route.kind !== 'route') continue;
    const player = players.find(p => p.id === route.playerId);
    if (player && route.points.some(pt => outside(player.at.x + pt.x))) ids.add(player.id);
  }
  const defenders = play.defense?.defenders.filter(d => outside(d.at.x)).map(d => d.id) ?? [];
  if (ids.size || defenders.length) {
    findings.push(stop('sideline-buffer', 'Check the sideline buffer on the ' + play.ball.hash +
      ' hash. Move affected players or routes inside the field.', [...ids], defenders));
  }
}

function checkYouth(players: PlayPlayerV4[], play: PlayDocV4, profile: JurisdictionProfile, findings: GateFinding[]) {
  const { offenseBans, defenseBans } = profile;
  if (!offenseBans && !defenseBans) return;
  const center = players.find(p => p.role === 'C');
  const left = players.find(p => p.role === 'LG');
  const right = players.find(p => p.role === 'RG');
  if (!center || !left || !right || !(left.at.x < center.at.x && center.at.x < right.at.x)) {
    findings.push(stop('youth-alignment', 'Identify the center and both guards for this youth format.'));
    return;
  }
  if (offenseBans?.trips) {
    for (const wide of [players.filter(p => p.at.x < left.at.x), players.filter(p => p.at.x > right.at.x)]) {
      if (wide.length >= 3) findings.push(stop('trips', 'Three players are outside the same guard.', wide.map(p => p.id)));
    }
  }
  if (offenseBans?.qbSneak && [play.install?.id, play.concept?.id].some(id => id?.split('@')[0] === 'qb-sneak')) {
    findings.push(stop('qb-sneak', 'Choose a permitted alternative to the quarterback sneak.', players.filter(p => p.role === 'QB').map(p => p.id)));
  }
  if (defenseBans?.blitz && play.defense?.pressureIds?.length) {
    findings.push(stop('blitz', 'Confirm the rush and remove the blitz.', [], play.defense.pressureIds));
  }
  for (const defender of play.defense?.defenders ?? []) {
    const { x, y } = defender.at;
    if (['NT','DT-S','DT-W','NG-S','NG-W','DE-S','DE-W'].includes(defender.role)) {
      if (defenseBans?.headUpCenter && x === center.at.x) {
        findings.push(stop('head-up-center', 'Move the down lineman off the center.', [center.id], [defender.id]));
      } else if (defenseBans?.aGapDefenders && x > left.at.x && x < right.at.x) {
        findings.push(stop('a-gap', 'Move the down lineman outside the center–guard gap.', [center.id], [defender.id]));
      }
    } else {
      const group = defender.role.startsWith('CB') ? 'CB' : ['SS','FS','NICKEL'].includes(defender.role) ? 'S' : 'LB';
      const min = defenseBans?.minDepthYd?.[group];
      if (min !== undefined && y < min) {
        findings.push(stop('minimum-depth', defender.role + ' must align at least ' + min + ' yards deep.', [], [defender.id]));
      }
    }
  }
}

export function jurisdictionFindings(play: PlayDocV4, profile: JurisdictionProfile, timeline?: PreSnap): GateFinding[] {
  if (!JURISDICTIONS[profile.id] || profile.verification.status === 'insufficient') {
    return [stop('unknown-profile', 'Select a supported jurisdiction before teaching.')];
  }
  const findings: GateFinding[] = [];
  const players = atSnap(play, profile, findings, timeline ?? storedPreSnap(play));
  checkAlignment(players, play, profile, findings);
  checkField(players, play, profile, findings);
  checkYouth(players, play, profile, findings);
  return findings;
}
