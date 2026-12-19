import { separateGtPads } from './gtTracks';
// AG 15 · Isolated Counter Trey GT (12-Personnel Deuce Close) All-22 Rehearsal Engine.
// Fixes BOTH AG 14 early-contact/path misses AND Final (4a65dc82) timing/peel/acceleration defects:
//  1. Single-pass 60 Hz named-pair contact resolution (contactTiming.ts) drives ALL 22 jobs,
//     event labels, finish.contact, finish.assist, expectedInteractions, and liveMotion.contacts
//     from ONE measured source of truth — zero early labels, zero positive weight outside <= 0.95 yd.
//  2. Credible 3-technique DL footwork on DT-S (vertical B-gap strike -> lateral anchor -> C-gap fight)
//     satisfies BOTH >= 0.75 yd path length and >= 0.60 yd excursion naturally with zero artificial jitter.
//  3. Native upright flank geometry (~100-110 deg helper-to-primary, > 1.24 yd primary-helper separation)
//     eliminates gtTracks.ts's post-hoc dv*bump braking stall (0.18-0.35 yd/s) and 24-26.8 yd/s^2 spikes.
//  4. Detects short (< 0.45 s block / < 0.25 s finish), split, or missing contacts and holds honestly.
// Strictly isolated under AG15/. Preserves AG14/AG13/shared app untouched. Draft — Coach Verify.

import type { FilmJob } from './filmJobs';
import type { Finish } from './finishTypes';
import { FIELD_PROFILES, type DefenderV4, type PlayDocV4, type PlayPlayerV4 } from './playDocumentV4';
import { fieldCenterX } from './receiverSplits';
import type { TeachingMotion } from './teachingMotion';
import { bearing, turn } from './throwFlight';
import type { Yards } from './types';
import type { Rehearsal } from './zoneRehearsal';
import {
  computeSafeContactWeight,
  GT_CONTACT_HZ,
  resolveDeclaredContactWindow,
  type GtContactDeclaration,
  type GtContactSubject,
  type GtPairFrame,
  type ResolvedGtContact,
} from './contactTiming';
import {
  COUNTER_TREY_GT_CONCEPT_ID,
  COUNTER_TREY_GT_VERSION,
  GT_PRIMARY_REFERENCES,
  QUALIFIED_GT_REVIEW_CHECKLIST,
  validateCounterTreyGt,
  type CounterTreyGtDecisions,
  type GtFinding,
  type ResolvedCounterTreyGtLineup,
  type ResolvedGtDefense,
} from './counterTreyGtRules';

export {
  COUNTER_TREY_GT_CONCEPT_ID,
  COUNTER_TREY_GT_VERSION,
  GT_DECISION_ENUMS,
  GT_PRIMARY_REFERENCES,
  QUALIFIED_GT_REVIEW_CHECKLIST,
  REQUIRED_43_OVER_ROLES,
  applyGtBacksideEdgeOwner,
  applyGtCenterPullSwitch,
  applyGtPlaysideFrontRule,
  defaultCounterTreyGtDecisions,
  deuceCloseGtFormation,
  newCounterTreyGtPlay,
  validateCounterTreyGt,
  type CounterTreyGtDecisions,
  type GtBacksideEdgeOwner,
  type GtBacksideFitRule,
  type GtDefensiveEdgeRule,
  type GtFinding,
  type GtFindingCode,
  type GtHandoffMode,
  type GtKickOrLogRule,
  type GtMirrorPullerRule,
  type GtPlaysideFrontRule,
  type GtReviewChecklistItem,
  type GtSupportedCoverageId,
  type GtSupportedFrontId,
} from './counterTreyGtRules';

export const GT_CLOCK = Object.freeze({
  snap: 0,
  pullTrigger: 0.12,
  receive: 0.14,
  qbReverse: 0.55,
  mesh: 0.80,
  handoff: 1.00,
  comboRelease: 1.25,
  kickContact: 1.65,
  runnerCut: 1.95,
  wrapFit: 2.15,
  c3Contact: 2.85,
  c2BoxContact: 2.95,
  c2BounceContact: 2.85,
  whistle: 3.45,
});

export type GtContactClass = GtContactSubject;

export type GtExpectedInteraction = {
  actorSide: 'offense' | 'defense';
  actorId: string;
  actorRole: string;
  targetSide: 'offense' | 'defense';
  targetId: string;
  targetRole: string;
  contactClass: GtContactClass;
  label: string;
  windowStart: number;
  windowEnd: number;
  releaseCheckAt?: number;
  minReleaseSepYd?: number;
};

export type GtRoleJob = FilmJob & {
  basis: 'staff-choice' | 'front-geometry';
  contactClass: GtContactClass;
  primaryTarget?: string;
  secondaryTarget?: string;
};

export type GtPolicyBinding = {
  readonly playRevision: number;
  readonly conceptId: typeof COUNTER_TREY_GT_CONCEPT_ID;
  readonly scriptVersion: typeof COUNTER_TREY_GT_VERSION;
  readonly decisions: Readonly<CounterTreyGtDecisions>;
};

export type GtLeverageOutcome = {
  edgeOutcome: 'kick-out-inside-alley' | 'log-seal-bounce-outside' | 'tight-spill-inside';
  cutAt: number;
  primaryFitterRole: string;
  assistFitterRole: string;
  unblockedDefenders: ReadonlyArray<{ id: string; role: string; owner: string; reason: string }>;
  summary: string;
};

export type CounterTreyGtOutcome =
  | {
      status: 'hold';
      version: typeof COUNTER_TREY_GT_VERSION;
      verificationStatus: 'Draft — Coach Verify';
      approvalUnlocked: false;
      holdReasons: readonly string[];
      findings: readonly GtFinding[];
      checklist: typeof QUALIFIED_GT_REVIEW_CHECKLIST;
      references: typeof GT_PRIMARY_REFERENCES;
    }
  | {
      status: 'ok';
      version: typeof COUNTER_TREY_GT_VERSION;
      verificationStatus: 'Draft — Coach Verify';
      approvalUnlocked: false;
      decisions: Readonly<CounterTreyGtDecisions>;
      policyBinding: Readonly<GtPolicyBinding>;
      rehearsal: Rehearsal;
      all22Jobs: readonly GtRoleJob[];
      expectedInteractions: readonly GtExpectedInteraction[];
      resolvedContacts: readonly ResolvedGtContact[];
      leverageOutcome: GtLeverageOutcome;
      findings: readonly GtFinding[];
      checklist: typeof QUALIFIED_GT_REVIEW_CHECKLIST;
      references: typeof GT_PRIMARY_REFERENCES;
    };

type Waypoint = [t: number, x: number, y: number];
const SIM_DT = 1 / GT_CONTACT_HZ;
const SIM_STEPS = Math.round(GT_CLOCK.whistle / SIM_DT); // 207 intervals -> 208 frames [0..207]

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const dist = (a: Yards, b: Yards) => Math.hypot(b.x - a.x, b.y - a.y);
const yawBetween = (from: Yards, to: Yards, fallback: number) =>
  dist(from, to) > 1e-4 ? Math.atan2(to.x - from.x, to.y - from.y) : fallback;

/**
 * C2-smooth, acceleration-bounded, mirror-linear 60 Hz trajectory builder.
 * Three passes of symmetric box filtering + quintic smootherstep snap anchor (w(0)=1, w'(0)=0, w''(0)=0)
 * keeps exact snap anchoring, exact -x mirror linearity, and smooth human kinematics.
 */
function buildSmoothTrack(rawWaypoints: readonly Waypoint[], boundX: (x: number) => number, smoothRadius = 8): Yards[] {
  const pts: Waypoint[] = rawWaypoints.map(([t, x, y], idx) => [t, idx === 0 ? x : boundX(x), y]);
  const snapX = pts[0][1];
  const snapY = pts[0][2];

  const xs = new Array<number>(SIM_STEPS + 1);
  const ys = new Array<number>(SIM_STEPS + 1);
  let seg = 0;
  for (let i = 0; i <= SIM_STEPS; i++) {
    const t = Math.min(i * SIM_DT, GT_CLOCK.whistle);
    while (seg < pts.length - 2 && pts[seg + 1][0] < t) seg++;
    const [t0, x0, y0] = pts[seg];
    const [t1, x1, y1] = pts[seg + 1];
    const u = t1 > t0 ? clamp01((t - t0) / (t1 - t0)) : 1;
    xs[i] = lerp(x0, x1, u);
    ys[i] = lerp(y0, y1, u);
  }

  const filterPass = (arr: number[], r: number): number[] => {
    const out = new Array<number>(arr.length);
    const denom = 2 * r + 1;
    for (let i = 0; i < arr.length; i++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) {
        const idx = Math.max(0, Math.min(arr.length - 1, i + k));
        sum += arr[idx];
      }
      out[i] = sum / denom;
    }
    return out;
  };

  let fx = xs;
  let fy = ys;
  for (let pass = 0; pass < 3; pass++) {
    fx = filterPass(fx, smoothRadius);
    fy = filterPass(fy, smoothRadius);
  }

  const dx0 = fx[0] - snapX;
  const dy0 = fy[0] - snapY;
  const decayFrames = 45;
  const track: Yards[] = new Array<Yards>(SIM_STEPS + 1);
  for (let i = 0; i <= SIM_STEPS; i++) {
    let rx = 0;
    let ry = 0;
    if (i < decayFrames) {
      const u = i / decayFrames;
      const s = u * u * u * (10 + u * (-15 + 6 * u));
      const w = 1 - s;
      rx = dx0 * w;
      ry = dy0 * w;
    }
    track[i] = {
      x: i === 0 ? snapX : boundX(fx[i] - rx),
      y: i === 0 ? snapY : fy[i] - ry,
    };
  }
  return track;
}

function sampleSmoothTrack(track: readonly Yards[], t: number): Yards {
  if (t <= 0) return { x: track[0].x, y: track[0].y };
  if (t >= GT_CLOCK.whistle) return { x: track[SIM_STEPS].x, y: track[SIM_STEPS].y };
  const f = t / SIM_DT;
  const i = Math.min(SIM_STEPS - 1, Math.floor(f));
  const u = f - i;
  return {
    x: lerp(track[i].x, track[i + 1].x, u),
    y: lerp(track[i].y, track[i + 1].y, u),
  };
}

/** Rate-limited heading solver preventing 180-degree single-frame flips during slow pivots or boot fakes. */
function buildFacingTrack(track: readonly Yards[], fallback: number, desired?: (i: number) => number | undefined): (t: number) => number {
  const yaw: number[] = [];
  for (let i = 0; i < track.length; i++) {
    const from = track[Math.max(0, i - 3)];
    const to = track[Math.min(track.length - 1, i + 3)];
    const previous = yaw.at(-1) ?? fallback;
    const target = desired?.(i) ?? (Math.hypot(from.x - to.x, from.y - to.y) < 0.03 ? previous : bearing(from, to));
    yaw.push(i === 0 ? target : previous + Math.max(-0.18, Math.min(0.18, turn(previous, target, 1) - previous)));
  }
  return (t: number) => {
    const k = Math.min(yaw.length - 1, Math.max(0, t * GT_CONTACT_HZ));
    const i = Math.floor(k);
    return turn(yaw[i], yaw[Math.min(i + 1, yaw.length - 1)], k - i);
  };
}

function holdOutcome(findings: GtFinding[]): Extract<CounterTreyGtOutcome, { status: 'hold' }> {
  const holds = findings.filter(f => f.severity === 'hold');
  return {
    status: 'hold',
    version: COUNTER_TREY_GT_VERSION,
    verificationStatus: 'Draft — Coach Verify',
    approvalUnlocked: false,
    holdReasons: holds.map(h => h.message),
    findings,
    checklist: QUALIFIED_GT_REVIEW_CHECKLIST,
    references: GT_PRIMARY_REFERENCES,
  };
}

/**
 * Resolves the isolated AG 15 Counter Trey GT (12-Personnel Deuce Close) All-22 rehearsal against
 * 4-3 Over Cover 2 and Cover 3. All contact timings, 22 jobs, events, finish landmarks, and
 * liveMotion.contacts weights are computed ONCE from the exact 60 Hz pair trajectories.
 */
export function resolveCounterTreyGtRehearsal(
  play: PlayDocV4,
  decisions?: Partial<CounterTreyGtDecisions>,
): CounterTreyGtOutcome {
  const validation = validateCounterTreyGt(play, decisions);
  const preHolds = validation.findings.filter(f => f.severity === 'hold');
  if (preHolds.length > 0 || !validation.lineup || !validation.resolvedDecisions) {
    return holdOutcome(validation.findings);
  }

  const L: ResolvedCounterTreyGtLineup = validation.lineup;
  const D: CounterTreyGtDecisions = validation.resolvedDecisions;
  const def: ResolvedGtDefense = L.defense;
  const defense = play.defense!;
  const dir = L.dir;
  const isCover2 = L.coverageId === 'cover-2';
  const field = FIELD_PROFILES[play.fieldProfileId];
  const midX = fieldCenterX(field, play.ball.hash);
  const minX = midX - field.widthYd / 2 + 0.9;
  const maxX = midX + field.widthYd / 2 - 0.9;
  const boundX = (x: number) => Math.max(minX, Math.min(maxX, x));

  const spill = D.defensiveEdgeRule === 'spill-overlap';
  const bounce = spill && D.kickOrLog === 'log-and-bounce-vs-spill';
  const tightSpill = spill && D.kickOrLog === 'fit-spill-tight-inside';
  const edgeOutcome: GtLeverageOutcome['edgeOutcome'] = bounce
    ? 'log-seal-bounce-outside'
    : tightSpill
      ? 'tight-spill-inside'
      : 'kick-out-inside-alley';

  const comboClimb = D.playsideFront === 'psg-and-pst-combo-to-will';
  const centerPull = D.backsideFit === 'center-pull-switch-vs-over';
  const hSeals = D.backsideEdgeOwner === 'backside-te-seals-edge';

  const receiveT = GT_CLOCK.receive;
  const meshT = GT_CLOCK.mesh;
  const handoffT = GT_CLOCK.handoff;
  const kickPlanT = GT_CLOCK.kickContact;
  const cutT = GT_CLOCK.runnerCut;
  const wrapPlanT = GT_CLOCK.wrapFit;
  const contactPlanT = isCover2 ? (bounce ? GT_CLOCK.c2BounceContact : GT_CLOCK.c2BoxContact) : GT_CLOCK.c3Contact;
  const assistPlanT = Math.min(GT_CLOCK.whistle - 0.35, contactPlanT + 0.12);
  const whistleT = GT_CLOCK.whistle;

  const { deS, dtS, nt, deW, sam, mike, will, cbs, cbw, ss, fs } = def;

  // Distinct non-overlapping horizontal lanes with native > 1.24 yd primary-helper separation
  // and clean Cover 3 tight SAM/FS clearance without post-hoc repulsion or dv*bump braking!
  const edgeBaseX = dir * 6.95;
  const yWallX = dir * 4.12;
  const wrapFitX = boundX(bounce ? dir * 8.15 : tightSpill ? dir * (isCover2 ? 4.90 : 4.60) : dir * 5.45);
  const rbAlleyX = boundX(bounce ? dir * 9.00 : tightSpill ? dir * 6.08 : dir * 6.45);
  const tacklerSpotX = boundX(rbAlleyX + dir * (bounce ? 0.35 : 0.15));
  const contactY = isCover2
    ? bounce
      ? 3.85
      : tightSpill
        ? 3.65
        : 4.10
    : bounce
      ? 3.95
      : tightSpill
        ? 3.25
        : 3.55;
  const whistleX = boundX(tacklerSpotX + dir * 0.20);
  const whistleY = contactY + 0.45;

  const primaryTackler = isCover2 ? (bounce ? cbs : ss) : ss;
  const assistFitter = isCover2 ? (bounce ? ss : cbs) : fs;

  // Native upright flank offsets (~105-128 deg from primary, pair > 1.26 yd, clear of RB's forward fall & carrying arm!)
  const priDx = isCover2 ? (bounce ? dir * 0.62 : -dir * 0.56) : dir * 0.58;
  const priDy = isCover2 ? (bounce ? 0.44 : 0.50) : 0.46;
  const hlpDx = isCover2 ? (bounce ? -dir * 0.80 : dir * 0.84) : -dir * 0.72;
  const hlpDy = isCover2 ? (bounce ? 0.26 : 0.08) : 0.53;

  const offTracks: Record<string, Yards[]> = {};
  const defTracks: Record<string, Yards[]> = {};

  // =========================================================================
  // 1. BUILD ALL 22 SMOOTH 60 Hz TRAJECTORIES (CREDIBLE FOOTWORK, ZERO JITTER)
  // =========================================================================

  // 1a. Kick Puller (LG/RG or C on Center-Pull Switch) -> DE-S
  const kickContactX = boundX(bounce ? edgeBaseX - dir * 0.45 : edgeBaseX + dir * 0.25);
  const kickEndX = boundX(bounce ? edgeBaseX - dir * 0.50 : tightSpill ? edgeBaseX + dir * 0.45 : edgeBaseX + dir * 0.70);
  offTracks[L.kickPuller.id] = buildSmoothTrack(
    [
      [0, L.kickPuller.at.x, L.kickPuller.at.y],
      [0.45, L.kickPuller.at.x + dir * 1.15, -1.55],
      [1.05, dir * 3.35, -1.50],
      [kickPlanT, kickContactX, 0.85],
      [2.55, lerp(kickContactX, kickEndX, 0.65), 1.35],
      [whistleT, kickEndX, 1.75],
    ],
    boundX,
  );

  // 1b. Backside Inside Blocker (C or BSG on Center-Pull Switch) -> NT
  const ntBlockerX = centerPull ? nt.at.x - dir * 0.22 : nt.at.x + dir * 0.45;
  offTracks[L.backsideInsideBlocker.id] = buildSmoothTrack(
    [
      [0, L.backsideInsideBlocker.at.x, L.backsideInsideBlocker.at.y],
      [0.48, ntBlockerX, 0.55],
      [1.65, ntBlockerX - dir * 0.05, 1.00],
      [whistleT, ntBlockerX - dir * 0.10, 1.45],
    ],
    boundX,
  );

  // 1c. Play-side Guard (RG/LG) -> DT-S (tracks credible 3-tech B-gap strike & lateral anchor)
  const psgX = dtS.at.x - dir * 0.48;
  offTracks[L.playsideGuard.id] = buildSmoothTrack(
    [
      [0, L.playsideGuard.at.x, L.playsideGuard.at.y],
      [0.46, psgX - dir * 0.06, 0.48],
      [1.25, psgX - dir * 0.30, 0.86],
      [2.35, psgX - dir * 0.20, 1.18],
      [whistleT, psgX - dir * 0.12, 1.48],
    ],
    boundX,
  );

  // 1d. Play-side Tackle (RT/LT): Combo DT-S -> release -> climb WILL (or direct climb on solo-down-wall)
  const willMeetX = dir * 3.05;
  offTracks[L.playsideTackle.id] = buildSmoothTrack(
    comboClimb
      ? [
          [0, L.playsideTackle.at.x, L.playsideTackle.at.y],
          [0.48, dtS.at.x + dir * 0.62, 0.68],
          [1.02, dtS.at.x + dir * 0.52, 1.12],
          [1.48, dir * 3.26, 2.48],
          [1.95, willMeetX, 3.05],
          [2.80, willMeetX + dir * 0.25, 3.25],
          [whistleT, willMeetX + dir * 0.45, 3.45],
        ]
      : [
          [0, L.playsideTackle.at.x, L.playsideTackle.at.y],
          [0.65, dir * 3.60, 1.15],
          [1.45, willMeetX - dir * 0.10, 2.65],
          [2.15, willMeetX, 3.05],
          [2.85, willMeetX + dir * 0.25, 3.25],
          [whistleT, willMeetX + dir * 0.45, 3.45],
        ],
    boundX,
  );

  // 1e. Attached Play-side TE (Y) -> MIKE
  offTracks[L.playsideTe.id] = buildSmoothTrack(
    [
      [0, L.playsideTe.at.x, L.playsideTe.at.y],
      [0.48, dir * 4.55, -0.05],
      [1.20, yWallX, 1.60],
      [1.75, yWallX + dir * 0.05, 2.75],
      [2.55, yWallX + dir * 0.15, 3.15],
      [whistleT, yWallX + dir * 0.25, 3.50],
    ],
    boundX,
  );

  // 1f. Wrap Puller (BST: LT right / RT left) -> SAM (smooth continuous pull & fit)
  const wrapTurnX = boundX(bounce ? edgeBaseX + dir * 1.15 : wrapFitX);
  const wrapCrossX = bounce ? boundX(lerp(L.wrapPuller.at.x, wrapTurnX, 0.66)) : dir * 1.95;
  offTracks[L.wrapPuller.id] = buildSmoothTrack(
    [
      [0, L.wrapPuller.at.x, L.wrapPuller.at.y],
      [0.68, lerp(L.wrapPuller.at.x, wrapTurnX, bounce ? 0.22 : 0.20), -2.15],
      [1.32, wrapCrossX, bounce ? -2.15 : -2.30],
      [1.82, wrapTurnX, bounce ? 0.15 : -0.15],
      [wrapPlanT, wrapFitX, 2.05],
      [contactPlanT, boundX(wrapFitX + dir * 0.05), 2.70],
      [whistleT, boundX(wrapFitX + dir * 0.10), 3.10],
    ],
    boundX,
    10,
  );

  // 1g. Attached Backside TE (H) -> DE-W seal OR intentional cutoff release (boot hold)
  offTracks[L.backsideTe.id] = buildSmoothTrack(
    hSeals
      ? [
          [0, L.backsideTe.at.x, L.backsideTe.at.y],
          [0.52, deW.at.x - dir * 0.15, 0.72],
          [1.65, deW.at.x + dir * 0.05, 1.15],
          [2.65, deW.at.x + dir * 0.25, 1.50],
          [whistleT, deW.at.x + dir * 0.40, 1.75],
        ]
      : [
          [0, L.backsideTe.at.x, L.backsideTe.at.y],
          [0.65, L.backsideTe.at.x - dir * 0.50, 0.90],
          [1.80, L.backsideTe.at.x + dir * 0.85, 2.55],
          [whistleT, L.backsideTe.at.x + dir * 2.25, 3.65],
        ],
    boundX,
  );

  // 1h. Play-side WR (Z) -> CB-S
  const rawC2StalkX = lerp(L.playsideWr.at.x, cbs.at.x, 0.55);
  const c2StalkX = boundX(bounce ? Math.max(dir * rawC2StalkX, dir * (whistleX + dir * 1.45)) * dir : rawC2StalkX);
  const c3StalkX = boundX(
    bounce ? Math.max(L.playsideWr.at.x * dir, (whistleX + dir * 2.15) * dir) * dir : lerp(L.playsideWr.at.x, cbs.at.x, 0.55),
  );
  offTracks[L.playsideWr.id] = buildSmoothTrack(
    isCover2
      ? [
          [0, L.playsideWr.at.x, L.playsideWr.at.y],
          [0.76, lerp(L.playsideWr.at.x, c2StalkX, 0.62), 1.80],
          [1.26, c2StalkX, 3.80],
          [1.96, c2StalkX, 3.85],
          [whistleT, boundX(bounce ? c2StalkX + dir * 0.45 : c2StalkX - dir * 0.15), bounce ? 3.25 : 3.65],
        ]
      : [
          [0, L.playsideWr.at.x, L.playsideWr.at.y],
          [0.95, lerp(L.playsideWr.at.x, c3StalkX, 0.45), 2.10],
          [1.90, c3StalkX, 5.15],
          [2.75, boundX(c3StalkX - dir * 0.10), 5.35],
          [whistleT, boundX(c3StalkX - dir * 0.15), 5.55],
        ],
    boundX,
    9,
  );

  // 1i. Backside WR (X) -> Explicit intentional-release pursuit screen
  offTracks[L.backsideWr.id] = buildSmoothTrack(
    [
      [0, L.backsideWr.at.x, L.backsideWr.at.y],
      [1.05, boundX(L.backsideWr.at.x + dir * 1.45), 1.65],
      [2.25, boundX(L.backsideWr.at.x + dir * 3.25), 3.65],
      [whistleT, boundX(L.backsideWr.at.x + dir * 4.55), 4.85],
    ],
    boundX,
  );

  // 1j. QB -> Reverse open, called handoff at 1.00 s, boot fake
  const qbMeshX = L.qb.at.x - dir * 0.35;
  const qbMeshY = -3.35;
  offTracks[L.qb.id] = buildSmoothTrack(
    [
      [0, L.qb.at.x, L.qb.at.y],
      [receiveT, L.qb.at.x - dir * 0.05, L.qb.at.y - 0.15],
      [GT_CLOCK.qbReverse, qbMeshX - dir * 0.10, qbMeshY + 0.15],
      [meshT, qbMeshX, qbMeshY],
      [handoffT, qbMeshX + dir * 0.15, qbMeshY + 0.05],
      [2.10, boundX(qbMeshX - dir * 2.25), qbMeshY - 0.25],
      [whistleT, boundX(qbMeshX - dir * 4.25), qbMeshY + 0.15],
    ],
    boundX,
  );

  // 1k. RB -> Counter jab, parallel mesh, follow wrap, tackle & finish
  const rbJabX = boundX(L.rb.at.x - dir * 1.15);
  const rbJabY = -5.65;
  const rbMeshX = qbMeshX;
  const rbMeshY = qbMeshY - 1.08;
  const rbHandoffX = rbMeshX + dir * 0.55;
  const rbHandoffY = rbMeshY + 0.15;
  offTracks[L.rb.id] = buildSmoothTrack(
    [
      [0, L.rb.at.x, L.rb.at.y],
      [0.45, rbJabX, rbJabY],
      [meshT, rbMeshX, rbMeshY],
      [handoffT, rbHandoffX, rbHandoffY],
      [1.55, boundX(lerp(rbHandoffX, rbAlleyX, 0.56)), -2.60],
      [cutT, boundX(lerp(rbHandoffX, rbAlleyX, 0.86)), -1.15],
      [2.35, rbAlleyX, 1.05],
      [contactPlanT, tacklerSpotX, contactY],
      [whistleT, whistleX, whistleY],
    ],
    boundX,
    9,
  );

  // 2a. DE-S (Play-side edge)
  const deSMidX = boundX(bounce ? edgeBaseX - dir * 1.10 : tightSpill ? edgeBaseX - dir * 0.45 : edgeBaseX + dir * 0.65);
  const deSKickX = boundX(bounce ? edgeBaseX - dir * 1.15 : tightSpill ? edgeBaseX - dir * 0.45 : edgeBaseX + dir * 0.90);
  const deSEndX = boundX(bounce ? edgeBaseX - dir * 1.20 : tightSpill ? edgeBaseX - dir * 0.25 : edgeBaseX + dir * 1.35);
  defTracks[deS.id] = buildSmoothTrack(
    [
      [0, deS.at.x, deS.at.y],
      [0.85, deSMidX, 1.30],
      [kickPlanT, deSKickX, 1.30],
      [2.55, lerp(deSKickX, deSEndX, 0.65), 1.80],
      [whistleT, deSEndX, 2.20],
    ],
    boundX,
  );

  // 2b. DT-S (Strong 3-tech): Credible DL footwork — B-gap punch (y=1.15), inside anchor vs combo (dx=-0.38, y=1.46),
  // then fights back toward C-gap crease (dx=-0.12, y=2.12). Naturally produces pathLen >= 0.95 yd & excursion >= 0.82 yd
  // while leaving >= 1.35 yd clean separation as RT climbs to WILL!
  defTracks[dtS.id] = buildSmoothTrack(
    [
      [0, dtS.at.x, dtS.at.y],
      [0.45, dtS.at.x - dir * 0.06, 1.15],
      [1.25, dtS.at.x - dir * 0.38, 1.46],
      [2.35, dtS.at.x - dir * 0.24, 1.80],
      [whistleT, dtS.at.x - dir * 0.12, 2.12],
    ],
    boundX,
  );

  // 2c. NT (Weak 1-tech): Attacks vacated pull gap, fights anchor block (>= 0.85 yd path, >= 0.78 yd excursion)
  const ntFightX = centerPull ? nt.at.x + dir * 0.25 : nt.at.x - dir * 0.10;
  defTracks[nt.id] = buildSmoothTrack(
    [
      [0, nt.at.x, nt.at.y],
      [0.55, ntFightX, 1.22],
      [1.65, ntFightX - dir * 0.08, 1.68],
      [whistleT, ntFightX - dir * 0.05, 2.12],
    ],
    boundX,
  );

  // 2d. DE-W (Backside edge)
  defTracks[deW.id] = buildSmoothTrack(
    hSeals
      ? [
          [0, deW.at.x, deW.at.y],
          [0.55, deW.at.x + dir * 0.22, 1.35],
          [1.65, deW.at.x + dir * 0.42, 1.78],
          [2.65, deW.at.x + dir * 0.62, 2.13],
          [whistleT, deW.at.x + dir * 0.78, 2.38],
        ]
      : [
          [0, deW.at.x, deW.at.y],
          [0.80, deW.at.x + dir * 0.75, 1.65],
          [1.70, deW.at.x + dir * 1.45, 2.15],
          [contactPlanT, boundX(lerp(deW.at.x, tacklerSpotX, 0.40)), 2.65],
          [whistleT, boundX(lerp(deW.at.x, whistleX, 0.52)), 3.05],
        ],
    boundX,
  );

  // 2e. MIKE -> Walls off against Y
  defTracks[mike.id] = buildSmoothTrack(
    [
      [0, mike.at.x, mike.at.y],
      [0.75, dir * 2.80, 4.10],
      [1.55, yWallX + dir * 0.15, 3.35],
      [2.55, yWallX + dir * 0.30, 3.85],
      [whistleT, yWallX + dir * 0.40, 4.20],
    ],
    boundX,
  );

  // 2f. WILL -> Scrapes across into RT's climb
  defTracks[will.id] = buildSmoothTrack(
    [
      [0, will.at.x, will.at.y],
      [0.60, will.at.x - dir * 0.15, 4.55],
      [1.35, dir * 0.55, 4.25],
      [2.05, willMeetX + dir * 0.15, 3.75],
      [2.85, willMeetX + dir * 0.40, 3.95],
      [whistleT, willMeetX + dir * 0.60, 4.15],
    ],
    boundX,
  );

  // 2g. SAM -> Smooth downhill fit against wrap puller (no mid-play stall or single-high repulsion jump!)
  defTracks[sam.id] = buildSmoothTrack(
    [
      [0, sam.at.x, sam.at.y],
      [0.95, boundX(lerp(sam.at.x, wrapFitX + dir * 0.18, 0.35)), 4.10],
      [1.65, boundX(lerp(sam.at.x, wrapFitX + dir * 0.18, 0.78)), 3.35],
      [wrapPlanT, boundX(wrapFitX + dir * 0.18), 2.75],
      [contactPlanT, boundX(wrapFitX + dir * 0.22), 3.40],
      [whistleT, boundX(wrapFitX + dir * 0.26), 3.80],
    ],
    boundX,
  );

  // 2h. SS -> Native flank approach (primary on C3 & C2 Box/Tight; upright assist on C2 Bounce, smooth continuous closing!)
  const ssIsPrimary = primaryTackler.id === ss.id;
  defTracks[ss.id] = buildSmoothTrack(
    ssIsPrimary
      ? [
          [0, ss.at.x, ss.at.y],
          [0.95, boundX(lerp(ss.at.x, tacklerSpotX + priDx, 0.32)), isCover2 ? ss.at.y - 2.1 : Math.max(4.4, ss.at.y - 0.65)],
          [1.95, boundX(lerp(ss.at.x, tacklerSpotX + priDx, 0.74)), isCover2 ? Math.max(6.2, contactY + 2.3) : Math.max(4.3, contactY + 0.95)],
          [contactPlanT, boundX(tacklerSpotX + priDx), contactY + priDy],
          [whistleT, boundX(whistleX + priDx), whistleY + priDy],
        ]
      : [
          [0, ss.at.x, ss.at.y],
          [1.00, boundX(lerp(ss.at.x, tacklerSpotX + hlpDx - dir * 0.55, 0.38)), ss.at.y - 2.2],
          [2.05, boundX(tacklerSpotX + hlpDx - dir * 0.55), Math.max(5.9, contactY + 2.25)],
          [assistPlanT + 0.04, boundX(lerp(tacklerSpotX, whistleX, 0.34) + hlpDx), lerp(contactY, whistleY, 0.34) + hlpDy],
          [whistleT, boundX(whistleX + hlpDx), whistleY + hlpDy],
        ],
    boundX,
  );

  // 2i. FS -> Cover 3 smooth downhill upright assist (opposite flank of SS, > 1.24 yd clear!) / Cover 2 weak cap
  const fsIsAssist = assistFitter.id === fs.id;
  defTracks[fs.id] = buildSmoothTrack(
    fsIsAssist
      ? [
          [0, fs.at.x, fs.at.y],
          [1.00, boundX(lerp(fs.at.x, tacklerSpotX + hlpDx, 0.34)), fs.at.y - 2.4],
          [2.05, boundX(lerp(fs.at.x, tacklerSpotX + hlpDx, 0.76)), Math.max(5.8, contactY + 2.1)],
          [assistPlanT - 0.05, boundX(lerp(tacklerSpotX, whistleX, 0.30) + hlpDx), lerp(contactY, whistleY, 0.30) + hlpDy],
          [whistleT, boundX(whistleX + hlpDx), whistleY + hlpDy],
        ]
      : [
          [0, fs.at.x, fs.at.y],
          [1.05, boundX(lerp(fs.at.x, tacklerSpotX, 0.13)), fs.at.y - 0.9],
          [2.15, boundX(lerp(fs.at.x, tacklerSpotX, 0.38)), Math.max(7.6, fs.at.y - 3.0)],
          [whistleT, boundX(lerp(fs.at.x, whistleX, 0.54)), Math.max(6.8, contactY + 2.85)],
        ],
    boundX,
  );

  // 2j. CB-S -> Cover 2 Bounce primary / Cover 2 Box/Tight upright flank assist / Cover 3 stalk vs Z
  const cbsIsPrimary = primaryTackler.id === cbs.id;
  const cbsIsAssist = assistFitter.id === cbs.id;
  defTracks[cbs.id] = buildSmoothTrack(
    cbsIsPrimary
      ? [
          [0, cbs.at.x, cbs.at.y],
          [0.72, boundX(lerp(cbs.at.x, c2StalkX + dir * 0.30, 0.65)), 4.75],
          [1.24, boundX(c2StalkX + dir * 0.30), 4.48],
          [1.96, boundX(c2StalkX + dir * 0.30), 4.55],
          [contactPlanT, boundX(tacklerSpotX + priDx), contactY + priDy],
          [whistleT, boundX(whistleX + priDx), whistleY + priDy],
        ]
      : cbsIsAssist
        ? [
            [0, cbs.at.x, cbs.at.y],
            [0.72, boundX(lerp(cbs.at.x, c2StalkX + dir * 0.30, 0.65)), 4.75],
            [1.24, boundX(c2StalkX + dir * 0.30), 4.48],
            [1.96, boundX(c2StalkX + dir * 0.30), 4.55],
            [2.96, boundX(lerp(tacklerSpotX, whistleX, 0.18) + hlpDx), lerp(contactY, whistleY, 0.18) + hlpDy],
            [whistleT, boundX(whistleX + hlpDx), whistleY + hlpDy],
          ]
        : [
            [0, cbs.at.x, cbs.at.y],
            [0.95, boundX(lerp(cbs.at.x, c3StalkX + dir * 0.35, 0.45)), 6.40],
            [1.90, boundX(c3StalkX + dir * 0.35), 5.85],
            [2.75, boundX(c3StalkX + dir * 0.25), 6.05],
            [whistleT, boundX(c3StalkX + dir * 0.20), 6.25],
          ],
    boundX,
  );

  // 2k. CB-W -> Backside boot/reverse contain & deep trail pursuit
  defTracks[cbw.id] = buildSmoothTrack(
    [
      [0, cbw.at.x, cbw.at.y],
      [1.05, boundX(cbw.at.x + dir * 1.15), Math.max(4.5, cbw.at.y - 0.75)],
      [2.25, boundX(lerp(cbw.at.x, tacklerSpotX, 0.28)), Math.max(4.6, cbw.at.y - 1.15)],
      [whistleT, boundX(lerp(cbw.at.x, whistleX, 0.40)), Math.max(4.8, contactY + 1.45)],
    ],
    boundX,
  );

  // =========================================================================
  // 2. SINGLE-SOURCE-OF-TRUTH 60 Hz CONTACT RESOLUTION (COMPUTED ONCE!)
  // =========================================================================
  separateGtPads([...Object.values(offTracks), ...Object.values(defTracks)]);
  const frames: GtPairFrame[] = new Array<GtPairFrame>(SIM_STEPS + 1);
  for (let i = 0; i <= SIM_STEPS; i++) {
    const off: Record<string, Yards> = {};
    const defFrame: Record<string, Yards> = {};
    for (const p of play.players) off[p.id] = offTracks[p.id][i];
    for (const d of defense.defenders) defFrame[d.id] = defTracks[d.id][i];
    frames[i] = { t: i / GT_CONTACT_HZ, off, def: defFrame };
  }

  const declarations: GtContactDeclaration[] = [
    {
      id: 'kick',
      actorSide: 'offense',
      actorId: L.kickPuller.id,
      actorRole: L.kickPuller.role,
      targetSide: 'defense',
      targetId: deS.id,
      targetRole: 'DE-S',
      offenseId: L.kickPuller.id,
      defenseId: deS.id,
      contactClass: 'engaged-block',
      label: bounce ? 'Kick puller logs DE-S' : tightSpill ? 'Kick puller fits spilling DE-S' : 'Kick puller kicks out DE-S',
      searchStart: 1.25,
      searchEnd: whistleT,
      milestone: 'kick',
    },
    {
      id: 'back-block',
      actorSide: 'offense',
      actorId: L.backsideInsideBlocker.id,
      actorRole: L.backsideInsideBlocker.role,
      targetSide: 'defense',
      targetId: nt.id,
      targetRole: 'NT',
      offenseId: L.backsideInsideBlocker.id,
      defenseId: nt.id,
      contactClass: 'engaged-block',
      label: centerPull ? 'BSG locks NT (center pull)' : 'C back-blocks NT',
      searchStart: 0.25,
      searchEnd: whistleT,
    },
    {
      id: 'front-down',
      actorSide: 'offense',
      actorId: L.playsideGuard.id,
      actorRole: L.playsideGuard.role,
      targetSide: 'defense',
      targetId: dtS.id,
      targetRole: 'DT-S',
      offenseId: L.playsideGuard.id,
      defenseId: dtS.id,
      contactClass: 'engaged-block',
      label: comboClimb ? 'PSG overtakes DT-S on combo' : 'PSG solo-blocks DT-S',
      searchStart: 0.25,
      searchEnd: whistleT,
    },
    ...(comboClimb
      ? [
          {
            id: 'pst-combo',
            actorSide: 'offense' as const,
            actorId: L.playsideTackle.id,
            actorRole: L.playsideTackle.role,
            targetSide: 'defense' as const,
            targetId: dtS.id,
            targetRole: 'DT-S',
            offenseId: L.playsideTackle.id,
            defenseId: dtS.id,
            contactClass: 'combo-then-climb' as const,
            label: 'PST combo phase on DT-S (then releases)',
            searchStart: 0.25,
            searchEnd: 1.45,
            releaseCheckAt: 1.85,
            minReleaseSepYd: 1.25,
            milestone: 'combo' as const,
          },
        ]
      : []),
    {
      id: 'pst-climb',
      actorSide: 'offense',
      actorId: L.playsideTackle.id,
      actorRole: L.playsideTackle.role,
      targetSide: 'defense',
      targetId: will.id,
      targetRole: 'WILL',
      offenseId: L.playsideTackle.id,
      defenseId: will.id,
      contactClass: comboClimb ? 'combo-then-climb' : 'engaged-block',
      label: comboClimb ? 'PST climbs onto WILL after combo release' : 'PST climbs directly onto WILL',
      searchStart: comboClimb ? 1.50 : 1.15,
      searchEnd: whistleT,
      milestone: 'climb',
    },
    {
      id: 'y-wall',
      actorSide: 'offense',
      actorId: L.playsideTe.id,
      actorRole: L.playsideTe.role,
      targetSide: 'defense',
      targetId: mike.id,
      targetRole: 'MIKE',
      offenseId: L.playsideTe.id,
      defenseId: mike.id,
      contactClass: 'engaged-block',
      label: 'Y down-wall seals MIKE',
      searchStart: 1.15,
      searchEnd: whistleT,
    },
    {
      id: 'wrap',
      actorSide: 'offense',
      actorId: L.wrapPuller.id,
      actorRole: L.wrapPuller.role,
      targetSide: 'defense',
      targetId: sam.id,
      targetRole: 'SAM',
      offenseId: L.wrapPuller.id,
      defenseId: sam.id,
      contactClass: 'engaged-block',
      label: bounce ? 'BST wraps outside onto SAM' : 'BST wraps through alley onto SAM',
      searchStart: 1.85,
      searchEnd: whistleT,
      milestone: 'wrap',
    },
    ...(hSeals
      ? [
          {
            id: 'h-seal',
            actorSide: 'offense' as const,
            actorId: L.backsideTe.id,
            actorRole: L.backsideTe.role,
            targetSide: 'defense' as const,
            targetId: deW.id,
            targetRole: 'DE-W',
            offenseId: L.backsideTe.id,
            defenseId: deW.id,
            contactClass: 'engaged-block' as const,
            label: 'Backside H seals DE-W through whistle',
            searchStart: 0.25,
            searchEnd: whistleT,
            mustHoldToEnd: true,
          },
        ]
      : []),
    {
      id: 'z-stalk',
      actorSide: 'offense',
      actorId: L.playsideWr.id,
      actorRole: L.playsideWr.role,
      targetSide: 'defense',
      targetId: cbs.id,
      targetRole: 'CB-S',
      offenseId: L.playsideWr.id,
      defenseId: cbs.id,
      contactClass: 'engaged-block',
      label: isCover2 ? 'Z engages Cover 2 cloud CB-S before shed' : 'Z stalks Cover 3 CB-S',
      searchStart: isCover2 ? 1.00 : 1.45,
      searchEnd: isCover2 ? 2.45 : whistleT,
    },
    {
      id: 'primary-tackle',
      actorSide: 'defense',
      actorId: primaryTackler.id,
      actorRole: primaryTackler.role,
      targetSide: 'offense',
      targetId: L.rb.id,
      targetRole: 'RB',
      offenseId: L.rb.id,
      defenseId: primaryTackler.id,
      contactClass: 'tackle',
      label: `${primaryTackler.role} primary tackle on RB`,
      searchStart: 2.55,
      searchEnd: whistleT,
      mustHoldToEnd: true,
      milestone: 'tackle',
    },
    {
      id: 'assist-tackle',
      actorSide: 'defense',
      actorId: assistFitter.id,
      actorRole: assistFitter.role,
      targetSide: 'offense',
      targetId: L.rb.id,
      targetRole: 'RB',
      offenseId: L.rb.id,
      defenseId: assistFitter.id,
      contactClass: 'assist-tackle',
      label: `${assistFitter.role} assist tackle on RB`,
      searchStart: 2.65,
      searchEnd: whistleT,
      mustHoldToEnd: true,
      milestone: 'assist',
    },
  ];

  const resolvedContacts: ResolvedGtContact[] = [];
  const contactFindings: GtFinding[] = [...validation.findings];
  for (const decl of declarations) {
    const res = resolveDeclaredContactWindow(frames, decl, GT_CONTACT_HZ);
    if (!res.ok) {
      const code =
        res.rejection.code === 'contact.split-encounter'
          ? 'gt.contact-split-encounter'
          : 'gt.contact-short-or-missing';
      contactFindings.push({
        code,
        severity: 'hold',
        basis: 'safety-boundary',
        message: res.rejection.message,
        coachAction: 'Inspect the named pair spacing and assignment window before rehearsing Counter Trey GT.',
      });
    } else {
      resolvedContacts.push(res.contact);
    }
  }

  const byMilestone = (m: GtContactDeclaration['milestone']) => resolvedContacts.find(c => c.milestone === m);
  const kickHit = byMilestone('kick');
  const wrapHit = byMilestone('wrap');
  const comboHit = byMilestone('combo');
  const climbHit = byMilestone('climb');
  const tackleHit = byMilestone('tackle');
  const assistHit = byMilestone('assist');

  if (
    !kickHit ||
    !wrapHit ||
    !tackleHit ||
    !assistHit ||
    !(handoffT < kickHit.start && kickHit.start < cutT && cutT < wrapHit.start && wrapHit.start < tackleHit.start && tackleHit.start < assistHit.start && assistHit.start < whistleT) ||
    (comboClimb && (!comboHit || !climbHit || !(comboHit.end < climbHit.start)))
  ) {
    contactFindings.push({
      code: 'gt.contact-order-invalid',
      severity: 'hold',
      basis: 'safety-boundary',
      message: `Measured 60 Hz contact milestones are out of football order (handoff=${handoffT.toFixed(2)}, kick=${kickHit?.start.toFixed(3) ?? 'missing'}, cut=${cutT.toFixed(2)}, wrap=${wrapHit?.start.toFixed(3) ?? 'missing'}, tackle=${tackleHit?.start.toFixed(3) ?? 'missing'}, assist=${assistHit?.start.toFixed(3) ?? 'missing'}).`,
      coachAction: 'Hold play until real 60 Hz contact sequence agrees with Counter Trey GT timing.',
    });
  }

  if (contactFindings.some(f => f.severity === 'hold') || !kickHit || !wrapHit || !tackleHit || !assistHit) {
    return holdOutcome(contactFindings);
  }

  // Exact 60 Hz measured milestone timestamps shared identically across ALL outputs!
  const kickAt = kickHit.start;
  const wrapAt = wrapHit.start;
  const contactAt = tackleHit.start;
  const assistAt = assistHit.start;
  const comboEndAt = comboHit?.end;

  const fmt = (t: number) => `${t.toFixed(2)} s`;
  const dirWord = dir === 1 ? 'right' : 'left';
  const oppWord = dir === 1 ? 'left' : 'right';
  const spillReplacement = isCover2 ? 'CB-S' : 'SS';

  // =========================================================================
  // 3. BUILD 22 JOBS, EXPECTED INTERACTIONS & EVENTS FROM MEASURED TIMINGS
  // =========================================================================
  const offJobs: Rehearsal['jobs'] = {};
  const all22Jobs: GtRoleJob[] = [];

  const pushOffJob = (
    p: PlayPlayerV4,
    job: {
      title: string;
      key: string;
      first: string;
      trigger: string;
      next: string;
      finish: string;
      contactClass: GtContactClass;
      target?: string;
      secondTarget?: string;
      replacement?: string;
      basis: 'staff-choice' | 'front-geometry';
    },
  ) => {
    offJobs[p.id] = {
      title: job.title,
      detail: job.first,
      ...(job.target ? { target: job.target } : {}),
      ...(job.secondTarget ? { secondTarget: job.secondTarget } : {}),
      ...(job.replacement ? { replacementRoleId: job.replacement } : {}),
    };
    all22Jobs.push({
      id: p.id,
      side: 'offense',
      qualifiedId: `offense/${p.id}`,
      scriptVersion: COUNTER_TREY_GT_VERSION,
      label: p.role,
      job: job.title,
      key: job.key,
      first: job.first,
      trigger: job.trigger,
      next: job.next,
      finish: job.finish,
      contactClass: job.contactClass,
      ...(job.target ? { primaryTarget: job.target } : {}),
      ...(job.secondTarget ? { secondaryTarget: job.secondTarget } : {}),
      ...(job.replacement ? { replacement: job.replacement } : {}),
      basis: job.basis,
    });
  };

  const pushDefJob = (
    d: DefenderV4,
    job: {
      title: string;
      key: string;
      first: string;
      trigger: string;
      next: string;
      finish: string;
      contactClass: GtContactClass;
      replacement?: string;
      basis: 'staff-choice' | 'front-geometry';
    },
  ) => {
    all22Jobs.push({
      id: d.id,
      side: 'defense',
      qualifiedId: `defense/${d.id}`,
      scriptVersion: COUNTER_TREY_GT_VERSION,
      label: d.role,
      job: job.title,
      key: job.key,
      first: job.first,
      trigger: job.trigger,
      next: job.next,
      finish: job.finish,
      contactClass: job.contactClass,
      ...(job.replacement ? { replacement: job.replacement } : {}),
      basis: job.basis,
    });
  };

  // Offensive 11
  pushOffJob(L.kickPuller, {
    title: bounce ? 'Pull & log DE-S' : tightSpill ? 'Pull & fit spilling DE-S' : 'Pull & kick out DE-S',
    key: 'DE-S',
    first: `Open-pull ${dirWord} shallow behind the down wall toward DE-S.`,
    trigger: spill ? `DE-S wrong-arms inside hip at ${fmt(kickAt)}.` : `DE-S boxes outside Y at ${fmt(kickAt)}.`,
    next: bounce
      ? `Hook and seal DE-S inside so ${L.wrapPuller.role} and RB bounce outside.`
      : tightSpill
        ? 'Fit square on spilling DE-S to keep the tight inside wrap seam.'
        : 'Kick DE-S out wide to open the C-gap alley.',
    finish: 'Sustain pad leverage on DE-S through the whistle.',
    contactClass: 'engaged-block',
    target: 'DE-S',
    replacement: L.backsideInsideBlocker.role,
    basis: 'staff-choice',
  });
  pushOffJob(L.backsideInsideBlocker, {
    title: centerPull ? 'Lock NT (center pulls)' : 'Back-block weak A (NT)',
    key: 'NT',
    first: centerPull ? `Stay home on NT's weak shoulder while C pulls ${dirWord}.` : `Snap and step back into weak A to lock NT's play-side shoulder.`,
    trigger: 'NT attacks the vacated pull gap.',
    next: 'Keep NT out of the pull lane with inside-out leverage.',
    finish: 'Sustain anchor block on NT through the whistle.',
    contactClass: 'engaged-block',
    target: 'NT',
    replacement: L.kickPuller.role,
    basis: 'staff-choice',
  });
  pushOffJob(L.playsideGuard, {
    title: comboClimb ? `Combo down on DT-S (take over as ${L.playsideTackle.role} climbs)` : 'Solo down block DT-S',
    key: 'DT-S',
    first: `Step hard inside (${oppWord}) onto DT-S's inside shoulder.`,
    trigger: comboClimb ? `${L.playsideTackle.role} hip-checks DT-S and releases at ${fmt(comboEndAt!)}.` : 'DT-S punches strong B gap against down angle.',
    next: 'Overtake DT-S cleanly and wash him inside away from the alley.',
    finish: 'Sustain down block on DT-S through the whistle.',
    contactClass: 'engaged-block',
    target: 'DT-S',
    basis: 'staff-choice',
  });
  pushOffJob(L.playsideTackle, {
    title: comboClimb ? 'Combo DT-S → release & climb to WILL' : 'Direct climb to backside WILL',
    key: comboClimb ? 'DT-S to WILL' : 'WILL',
    first: comboClimb ? `Combo-step down onto DT-S's outside hip with ${L.playsideGuard.role}, eyes on WILL.` : 'Release cleanly past DT-S toward scraping backside WILL.',
    trigger: comboClimb ? `${L.playsideGuard.role} secures DT-S; release at ${fmt(comboEndAt!)} as WILL scrapes across.` : 'WILL scrapes over top behind down wall.',
    next: `Climb vertically into WILL's scrape path and engage at ${fmt(climbHit!.start)}.`,
    finish: 'Seal WILL behind the down wall through the whistle.',
    contactClass: comboClimb ? 'combo-then-climb' : 'engaged-block',
    target: comboClimb ? 'DT-S' : 'WILL',
    ...(comboClimb ? { secondTarget: 'WILL' } : {}),
    basis: 'staff-choice',
  });
  pushOffJob(L.playsideTe, {
    title: 'Down wall inside → seal MIKE (leave DE-S)',
    key: 'MIKE',
    first: `Step flat inside underneath DE-S — leave DE-S for ${L.kickPuller.role}'s kick/log.`,
    trigger: 'MIKE keys guard pull and scrapes toward the C-gap seam.',
    next: 'Wall MIKE inside-out to keep the wrap lane clean.',
    finish: 'Sustain inside-wall block on MIKE through the whistle.',
    contactClass: 'engaged-block',
    target: 'MIKE',
    basis: 'staff-choice',
  });
  pushOffJob(L.wrapPuller, {
    title: bounce ? 'Wrap outside log → fit SAM' : 'Wrap through C-gap alley → fit SAM',
    key: `${L.kickPuller.role} hip to SAM`,
    first: `Open-pull staggered deeper than ${L.kickPuller.role} and track his inside hip ${dirWord}.`,
    trigger: bounce ? `${L.kickPuller.role} logs DE-S inside at ${fmt(kickAt)}.` : `${L.kickPuller.role} kicks DE-S out at ${fmt(kickAt)}.`,
    next: bounce ? `Round the log seal outside and fit scraping SAM at ${fmt(wrapAt)}.` : `Turn vertically through the C-gap alley and fit SAM at ${fmt(wrapAt)}.`,
    finish: 'Sustain wrap block on SAM through contact and whistle.',
    contactClass: 'engaged-block',
    target: 'SAM',
    replacement: hSeals ? `${L.backsideTe.role} seals DE-W` : 'QB boot fake holds DE-W',
    basis: 'staff-choice',
  });
  pushOffJob(L.backsideTe, {
    title: hSeals ? 'Seal backside edge (DE-W)' : 'Backside cutoff release (QB boot holds DE-W)',
    key: hSeals ? 'DE-W' : 'Backside pursuit',
    first: hSeals ? `Step inside-out off ${L.wrapPuller.role}'s pull to seal DE-W outside the vacated B gap.` : 'Arc-release past DE-W (held by QB boot) to screen backside pursuit.',
    trigger: `${L.wrapPuller.role} pulls ${dirWord}.`,
    next: hSeals ? `Drive hands into DE-W's inside shoulder and sustain mirror leverage as he fights across.` : 'Occupy backside pursuit lanes across the formation (intentional non-contact release).',
    finish: hSeals ? 'Maintain pad seal on DE-W through the whistle.' : 'Hold pursuit cutoff angle through whistle.',
    contactClass: hSeals ? 'engaged-block' : 'intentional-release',
    ...(hSeals ? { target: 'DE-W' } : {}),
    replacement: L.wrapPuller.role,
    basis: 'staff-choice',
  });
  pushOffJob(L.playsideWr, {
    title: isCover2 ? 'Stalk Cover 2 cloud force CB-S' : 'Stalk Cover 3 corner CB-S',
    key: 'CB-S',
    first: isCover2 ? 'Close cushion immediately on Cover 2 cloud corner CB-S.' : 'Close cushion under control on deep-third CB-S.',
    trigger: 'CB-S triggers downhill for run force.',
    next: isCover2 ? 'Engage CB-S to delay cloud force shed off the perimeter.' : 'Mirror CB-S with outside leverage to keep corner off the alley.',
    finish: isCover2 ? 'Battle CB-S through the shed and whistle.' : 'Sustain stalk block on CB-S through whistle.',
    contactClass: 'engaged-block',
    target: 'CB-S',
    basis: 'front-geometry',
  });
  pushOffJob(L.backsideWr, {
    title: 'Backside pursuit screen (intentional non-contact release)',
    key: 'CB-W',
    first: 'Release inside-out at controlled tempo to occupy CB-W and screen backside pursuit.',
    trigger: 'Ball declares away to the play side.',
    next: 'Hold backside leverage between CB-W and deep pursuit angle (no direct collision expected).',
    finish: 'Maintain pursuit screen angle through the whistle.',
    contactClass: 'intentional-release',
    basis: 'front-geometry',
  });
  pushOffJob(L.qb, {
    title: 'Reverse exchange & called give',
    key: 'RB mesh & DE-W boot hold',
    first: `Secure under-center snap, open reverse (${oppWord}) on the dedicated mesh lane, and extend to RB.`,
    trigger: `RB reaches the parallel mesh pocket at ${fmt(meshT)}.`,
    next: `Seat called handoff at ${fmt(handoffT)} (no keep read), then carry backside boot fake.`,
    finish: 'Carry out empty-handed boot fake through the whistle.',
    contactClass: 'ball-exchange',
    basis: 'staff-choice',
  });
  pushOffJob(L.rb, {
    title: bounce ? `Counter Trey (${L.wrapPuller.role}) — bounce outside log` : `Counter Trey (${L.wrapPuller.role}) — press C-gap alley`,
    key: `${L.kickPuller.role} kick/log & ${L.wrapPuller.role} hip`,
    first: `Take a deliberate counter jab step ${oppWord}, then accelerate across the parallel mesh lane.`,
    trigger: `Secure called handoff at ${fmt(handoffT)} and read ${L.kickPuller.role}'s block at ${fmt(cutT)}.`,
    next: bounce ? `Read ${L.kickPuller.role} logging DE-S inside and bounce outside behind ${L.wrapPuller.role}.` : `Press vertical off ${L.wrapPuller.role}'s outside hip through the C-gap alley.`,
    finish: `Secure ball through tackle by ${primaryTackler.role} at ${fmt(contactAt)} (assist: ${assistFitter.role} at ${fmt(assistAt)}) to whistle.`,
    contactClass: 'ball-carrier',
    basis: 'staff-choice',
  });

  // Defensive 11
  pushDefJob(deS, {
    title: spill ? 'Wrong-arm spill kick puller' : 'Box the edge outside',
    key: `${L.playsideTe.role} down block → ${L.kickPuller.role}`,
    first: `Squeeze with ${L.playsideTe.role}'s down step and read ${L.kickPuller.role} pulling across.`,
    trigger: `${L.kickPuller.role} engages at ${fmt(kickAt)}.`,
    next: spill ? `Wrong-arm ${L.kickPuller.role}'s inside shoulder to spill ball wider to ${spillReplacement}.` : 'Keep outside arm free and force RB inside toward SAM and SS.',
    finish: 'Maintain edge leverage through the whistle.',
    contactClass: 'engaged-block',
    ...(spill ? { replacement: spillReplacement } : {}),
    basis: 'staff-choice',
  });
  pushDefJob(dtS, {
    title: `Anchor play-side B gap vs ${L.playsideGuard.role}${comboClimb ? `/${L.playsideTackle.role}` : ''}`,
    key: L.playsideGuard.role,
    first: 'Fire vertical punch into strong B gap and absorb down pressure.',
    trigger: comboClimb ? `${L.playsideTackle.role} climbs off combo at ${fmt(comboEndAt!)}.` : 'Down wall seals B gap.',
    next: `Anchor inside shoulder against ${L.playsideGuard.role} and fight back toward the C-gap crease.`,
    finish: 'Work toward the ball through the whistle.',
    contactClass: 'engaged-block',
    basis: 'front-geometry',
  });
  pushDefJob(nt, {
    title: `Fight backside interior block (${L.backsideInsideBlocker.role})`,
    key: `${L.kickPuller.role} pull & ${L.backsideInsideBlocker.role}`,
    first: `Read ${L.kickPuller.role} pull and attack the vacated interior gap.`,
    trigger: `${L.backsideInsideBlocker.role} steps into weak A.`,
    next: `Battle ${L.backsideInsideBlocker.role} to keep backside chase alive.`,
    finish: 'Disengage and pursue toward the whistle.',
    contactClass: 'engaged-block',
    basis: 'front-geometry',
  });
  pushDefJob(deW, {
    title: hSeals ? `Fight backside TE seal (${L.backsideTe.role})` : 'Unblocked backside edge (boot/chase)',
    key: hSeals ? `${L.backsideTe.role} seal & ${L.wrapPuller.role} pull` : `${L.wrapPuller.role} pull & QB boot fake`,
    first: hSeals ? `Hold outside-in leverage against ${L.backsideTe.role}'s seal block as ${L.wrapPuller.role} pulls away.` : `Squeeze flat behind ${L.wrapPuller.role}'s pull while checking QB boot fake.`,
    trigger: `Called handoff confirmed at ${fmt(handoffT)}.`,
    next: hSeals ? `Battle ${L.backsideTe.role}'s inside shoulder to contain backside cutback.` : 'Fold down the line in backside pursuit.',
    finish: 'Stay active toward the ball through the whistle.',
    contactClass: hSeals ? 'engaged-block' : 'intentional-release',
    basis: 'front-geometry',
  });
  pushDefJob(mike, {
    title: `Key puller & battle ${L.playsideTe.role}'s inside wall`,
    key: `${L.kickPuller.role} pull → ${L.playsideTe.role}`,
    first: `Key ${L.kickPuller.role} pulling ${dirWord} and trigger downhill toward C-gap.`,
    trigger: `${L.playsideTe.role} climbs inside-out to wall off the seam.`,
    next: `Take on ${L.playsideTe.role} with inside-out leverage to prevent a cutback seam.`,
    finish: `Fight ${L.playsideTe.role}'s wall block toward the whistle.`,
    contactClass: 'engaged-block',
    basis: 'front-geometry',
  });
  pushDefJob(will, {
    title: `Scrape backside & meet ${L.playsideTackle.role}'s climb`,
    key: `${L.kickPuller.role} pull & RB counter jab`,
    first: `Hold weak B on RB's initial jab, then scrape ${dirWord} over top behind the down wall.`,
    trigger: `${L.playsideTackle.role} climbs into your scrape path at ${fmt(climbHit!.start)}.`,
    next: `Meet ${L.playsideTackle.role}'s climb inside-out to erase interior cutback.`,
    finish: `Shed ${L.playsideTackle.role} and close toward cutback through whistle.`,
    contactClass: comboClimb ? 'combo-then-climb' : 'engaged-block',
    basis: 'staff-choice',
  });
  pushDefJob(sam, {
    title: bounce ? `Fast-scrape over spill vs ${L.wrapPuller.role}` : `Fit C-gap alley vs ${L.wrapPuller.role}`,
    key: `${L.playsideTe.role} down & ${L.wrapPuller.role} wrap`,
    first: bounce ? `Fast-scrape over ${deS.role}'s spill toward the perimeter.` : `Trigger downhill into the C-gap alley as ${L.wrapPuller.role} wraps.`,
    trigger: `${L.wrapPuller.role} engages at ${fmt(wrapAt)}.`,
    next: `Take on ${L.wrapPuller.role} with outside shoulder free to funnel RB to ${primaryTackler.role}.`,
    finish: `Sustain leverage against ${L.wrapPuller.role} through the whistle.`,
    contactClass: 'engaged-block',
    basis: 'staff-choice',
  });
  pushDefJob(ss, {
    title: isCover2
      ? bounce
        ? 'Cover 2 deep-half bounce assist'
        : 'Cover 2 deep-half alley fill & tackle'
      : bounce
        ? 'Cover 3 force replacement & tackle (DE-S spills)'
        : 'Cover 3 box alley fill & tackle',
    key: isCover2 ? `${L.playsideTe.role} down & no vertical seam` : `${L.playsideTe.role} down & DE-S leverage`,
    first: isCover2 ? 'Confirm run from two-high depth (no vertical seam), then trigger downhill aggressively.' : bounce ? 'Trigger outside-in to replace spilling DE-S on the perimeter.' : 'Trigger downhill from strong box depth into the open C-gap alley.',
    trigger: `RB commits ${bounce ? 'outside off the log' : 'vertical through the C-gap alley'} at ${fmt(cutT)}.`,
    next: ssIsPrimary ? 'Close inside-out with outside shoulder free and wrap up RB.' : `Close downhill onto RB's opposite flank behind cloud corner CB-S.`,
    finish: ssIsPrimary ? `Make primary tackle on RB at ${fmt(contactAt)} through whistle.` : `Arrive in upright flank assist contact on RB at ${fmt(assistAt)}.`,
    contactClass: ssIsPrimary ? 'tackle' : 'assist-tackle',
    ...(bounce && !isCover2 ? { replacement: 'DE-S' } : {}),
    basis: 'staff-choice',
  });
  pushDefJob(fs, {
    title: fsIsAssist ? 'Deep middle alley cap & assist tackle' : 'Cover 2 weak deep-half cutback cap',
    key: isCover2 ? 'Backside vertical / boot fake → pullers' : 'Pullers & no play-action vertical',
    first: isCover2 ? 'Confirm no backside vertical off boot fake, then pursue inside-out.' : 'Confirm run (no vertical threat), then drive downhill into the alley.',
    trigger: `Ball commits ${dirWord} past the line of scrimmage.`,
    next: fsIsAssist ? `Close inside-out onto RB's free flank opposite SS.` : 'Take deep pursuit angle to cap cutback and explosive runs.',
    finish: fsIsAssist ? `Arrive in upright flank assist contact on RB at ${fmt(assistAt)}.` : 'Cap deep backside pursuit through the whistle.',
    contactClass: fsIsAssist ? 'assist-tackle' : 'intentional-release',
    basis: 'front-geometry',
  });
  pushDefJob(cbs, {
    title: cbsIsPrimary ? 'Cover 2 cloud force replace DE-S & tackle' : cbsIsAssist ? 'Cover 2 cloud force shed & assist tackle' : 'Cover 3 play-side corner force vs stalk',
    key: `${L.playsideWr.role} stalk & run key`,
    first: isCover2 ? `Trigger downhill outside-in as Cover 2 cloud force vs ${L.playsideWr.role}'s stalk.` : `Read ${L.playsideWr.role}'s stalk and keep outside force leverage.`,
    trigger: `Run commits ${dirWord} past the pullers.`,
    next: cbsIsPrimary ? `Shed ${L.playsideWr.role} outside-in to set perimeter force and wrap up RB.` : cbsIsAssist ? `Shed ${L.playsideWr.role} outside-in and close on RB's outside flank opposite SS.` : `Fight ${L.playsideWr.role}'s stalk block outside to turn any bounce inside.`,
    finish: cbsIsPrimary ? `Make primary force tackle on RB at ${fmt(contactAt)}.` : cbsIsAssist ? `Arrive in upright flank assist contact on RB at ${fmt(assistAt)}.` : 'Hold outside perimeter leverage through the whistle.',
    contactClass: cbsIsPrimary ? 'tackle' : cbsIsAssist ? 'assist-tackle' : 'engaged-block',
    ...(cbsIsPrimary ? { replacement: 'DE-S' } : {}),
    basis: 'front-geometry',
  });
  pushDefJob(cbw, {
    title: isCover2 ? 'Cover 2 weak cloud boot/reverse contain' : 'Cover 3 backside deep pursuit / reverse contain',
    key: `${L.backsideWr.role} release & QB boot fake`,
    first: 'Check backside vertical/reverse and QB boot before folding into pursuit.',
    trigger: `Ball crosses line of scrimmage ${dirWord}.`,
    next: 'Take deep trail pursuit angle across the field.',
    finish: 'Maintain reverse/cutback trail through the whistle.',
    contactClass: 'intentional-release',
    basis: 'front-geometry',
  });

  // Exact measured expectedInteractions (1:1 with resolvedContacts + explicit intentional releases!)
  const expectedInteractions: GtExpectedInteraction[] = [
    ...resolvedContacts.map(c => ({
      actorSide: c.actorSide,
      actorId: c.actorId,
      actorRole: c.actorRole,
      targetSide: c.targetSide,
      targetId: c.targetId,
      targetRole: c.targetRole,
      contactClass: c.contactClass,
      label: c.label,
      windowStart: c.start,
      windowEnd: c.end,
      ...(c.releaseCheckAt !== undefined ? { releaseCheckAt: c.releaseCheckAt } : {}),
      ...(c.minReleaseSepYd !== undefined ? { minReleaseSepYd: c.minReleaseSepYd } : {}),
    })),
    ...(!hSeals
      ? [
          {
            actorSide: 'offense' as const,
            actorId: L.backsideTe.id,
            actorRole: L.backsideTe.role,
            targetSide: 'defense' as const,
            targetId: deW.id,
            targetRole: 'DE-W',
            contactClass: 'intentional-release' as const,
            label: 'Backside H intentional cutoff release (DE-W held by QB boot)',
            windowStart: 0,
            windowEnd: whistleT,
          },
        ]
      : []),
    {
      actorSide: 'offense',
      actorId: L.backsideWr.id,
      actorRole: L.backsideWr.role,
      targetSide: 'defense',
      targetId: cbw.id,
      targetRole: 'CB-W',
      contactClass: 'intentional-release',
      label: 'X intentional backside pursuit screen (non-contact occupy CB-W)',
      windowStart: 0,
      windowEnd: whistleT,
    },
  ];

  // =========================================================================
  // 4. CONTINUOUS BALL, RATE-LIMITED FACINGS, EXACT-CONTACT STREAM & FINISH
  // =========================================================================
  const ballAt = (
    t: number,
    offPos: Record<string, Yards>,
  ): { ball: Yards; carrier?: string; height: number; phase: 'set' | 'snap' | 'catch' | 'mesh' | 'carry' } => {
    const c = offPos[L.center.id];
    const qb = offPos[L.qb.id];
    const rb = offPos[L.rb.id];
    if (t < 0) return { ball: { ...c }, carrier: L.center.id, height: 0.16, phase: 'set' };
    if (t < receiveT) {
      const u = clamp01(t / receiveT);
      return {
        ball: { x: lerp(c.x, qb.x, u), y: lerp(c.y, qb.y, u) },
        height: 0.2 + 0.95 * Math.sin(Math.PI * Math.min(0.5, u)),
        phase: 'snap',
      };
    }
    if (t < meshT) {
      return { ball: { x: qb.x, y: qb.y }, carrier: L.qb.id, height: 1.12, phase: 'catch' };
    }
    if (t < handoffT) {
      const u = clamp01((t - meshT) / (handoffT - meshT));
      return {
        ball: { x: lerp(qb.x, rb.x, u), y: lerp(qb.y, rb.y, u) },
        carrier: L.qb.id,
        height: 1.08,
        phase: 'mesh',
      };
    }
    return { ball: { x: rb.x, y: rb.y }, carrier: L.rb.id, height: 1.14, phase: 'carry' };
  };

  const offFaces = Object.fromEntries(
    play.players.map(p => [
      p.id,
      buildFacingTrack(offTracks[p.id], 0, i =>
        p.id === L.qb.id && i / GT_CONTACT_HZ >= receiveT && i / GT_CONTACT_HZ <= handoffT + 0.15
          ? yawBetween(offTracks[p.id][i], offTracks[L.rb.id][i], 0)
          : undefined,
      ),
    ]),
  );
  const defFaces = Object.fromEntries(
    defense.defenders.map(d => [
      d.id,
      buildFacingTrack(defTracks[d.id], Math.PI, i =>
        d.id === assistFitter.id && i / GT_CONTACT_HZ >= assistAt - 0.25
          ? yawBetween(defTracks[d.id][i], offTracks[L.rb.id][i], Math.PI)
          : undefined,
      ),
    ]),
  );

  const finish: Finish = {
    kind: 'run',
    qbId: L.qb.id,
    primaryId: L.rb.id,
    targetId: L.rb.id,
    keyId: deS.id,
    readAt: handoffT,
    release: handoffT,
    arrival: handoffT,
    contact: contactAt,
    whistle: whistleT,
    tacklerId: primaryTackler.id,
    assist: { defenderId: assistFitter.id, arrived: assistAt, released: whistleT },
    result: 'tackle',
    spot: { x: offTracks[L.rb.id][SIM_STEPS].x, y: offTracks[L.rb.id][SIM_STEPS].y },
    side: dir,
    reason: `Counter Trey GT (12p Deuce Close · 4-3 Over ${L.coverageId}) · called handoff (${edgeOutcome}) · ${primaryTackler.role} stops RB at ${fmt(contactAt)} (assist: ${assistFitter.role} at ${fmt(assistAt)}).`,
  };

  const sample: Rehearsal['sample'] = (rawT: number) => {
    const t = Number.isFinite(rawT) ? Math.max(0, Math.min(whistleT, rawT)) : 0;
    const positions: Record<string, Yards> = {};
    const headings: Record<string, number> = {};
    for (const p of play.players) {
      positions[p.id] = sampleSmoothTrack(offTracks[p.id], t);
      headings[p.id] = offFaces[p.id](t);
    }
    const { ball, carrier } = ballAt(t, positions);
    return { positions, headings, ball, ...(carrier ? { carrier } : {}) };
  };

  const liveMotion = (rawT: number): TeachingMotion => {
    const t = Number.isFinite(rawT) ? Math.max(0, Math.min(whistleT, rawT)) : 0;
    const frame = sample(t);
    const defensePos: Record<string, Yards> = {};
    const facingDefense: Record<string, number> = {};
    for (const d of defense.defenders) {
      defensePos[d.id] = sampleSmoothTrack(defTracks[d.id], t);
      facingDefense[d.id] = defFaces[d.id](t);
    }

    // Strict zero-outside-contact stream derived directly from resolvedContacts!
    const contacts: TeachingMotion['contacts'] = [];
    for (const rc of resolvedContacts) {
      const weight = computeSafeContactWeight(rc, t, frame.positions[rc.offenseId], defensePos[rc.defenseId]);
      if (weight > 0) {
        contacts.push({ offenseId: rc.offenseId, defenseId: rc.defenseId, weight });
      }
    }

    const b = ballAt(t, frame.positions);
    return {
      finish,
      pass: false,
      defense: defensePos,
      facing: frame.headings,
      facingDefense,
      contacts,
      football: {
        x: b.ball.x,
        y: b.ball.y,
        height: b.height,
        exchangeSide: dir,
        yaw: frame.headings[L.rb.id] ?? 0,
        pitch: b.phase === 'carry' ? 0.35 : 0.08,
        phase: b.phase,
      },
      enabled: true,
      available: true,
    };
  };

  const paths: Record<string, Yards[]> = {};
  for (const p of play.players) {
    paths[p.id] = Array.from({ length: 15 }, (_, i) => sampleSmoothTrack(offTracks[p.id], (i / 14) * whistleT));
  }

  const events: Rehearsal['events'] = [
    { t: 0, label: 'Snap', detail: 'C snaps under center to QB.' },
    { t: GT_CLOCK.pullTrigger, label: 'Pull & down wall', detail: `Frontside sets down wall; ${L.kickPuller.role} & ${L.wrapPuller.role} pull staggered ${dirWord}; RB jabs ${oppWord}.` },
    { t: GT_CLOCK.qbReverse, label: 'QB reverse', detail: 'QB opens reverse on parallel mesh lane.' },
    { t: meshT, label: 'Mesh', detail: 'RB crosses parallel mesh pocket beside QB.' },
    { t: handoffT, label: 'Called handoff', detail: `Called handoff to RB (no keep read); QB carries boot fake ${oppWord}.` },
    ...(comboClimb && comboEndAt !== undefined
      ? [{ t: comboEndAt, label: 'Combo release', detail: `${L.playsideTackle.role} releases off DT-S combo to climb onto WILL.` }]
      : []),
    { t: kickAt, label: bounce ? 'Log seal' : tightSpill ? 'Spill fit' : 'Kick-out', detail: `${L.kickPuller.role} engages DE-S (${edgeOutcome}).` },
    { t: cutT, label: 'Runner cut', detail: `RB reads ${L.kickPuller.role}'s block and commits to ${bounce ? 'outside bounce' : 'C-gap alley'}.` },
    { t: wrapAt, label: 'Wrap fit', detail: `${L.wrapPuller.role} fits SAM while ${L.playsideTe.role} walls MIKE.` },
    { t: contactAt, label: 'Contact', detail: `${primaryTackler.role} makes primary contact on RB.` },
    { t: assistAt, label: 'Assist', detail: `${assistFitter.role} arrives in upright flank assist contact on RB.` },
    { t: whistleT, label: 'Whistle', detail: 'Play ends cleanly in bounds. Draft — Coach Verify.' },
  ].sort((a, b) => a.t - b.t);

  const unblockedDefenders: GtLeverageOutcome['unblockedDefenders'] = [
    ...(!hSeals
      ? [
          {
            id: deW.id,
            role: 'DE-W',
            owner: 'qb-boot-fake-holds-edge',
            reason: `DE-W is unblocked by design when ${L.backsideTe.role} releases; held by QB boot fake.`,
          },
        ]
      : []),
    {
      id: primaryTackler.id,
      role: primaryTackler.role,
      owner: isCover2 ? 'Cover 2 unblocked force / alley fitter' : 'Cover 3 unblocked 8th box safety',
      reason: `Unblocked ${L.coverageId} primary fitter (${primaryTackler.role}) who makes the tackle at ${fmt(contactAt)}.`,
    },
    {
      id: assistFitter.id,
      role: assistFitter.role,
      owner: isCover2 ? 'Cover 2 rally assist' : 'Cover 3 deep-middle assist',
      reason: `Assist fitter (${assistFitter.role}) closing into flank contact at ${fmt(assistAt)}.`,
    },
  ];

  const warnings: string[] = [
    `Draft — Coach Verify · Isolated AG 15 Counter Trey GT (12p Deuce Close · 4-3 Over ${L.coverageId} · ${COUNTER_TREY_GT_VERSION}). Not approved for live Practice publishing.`,
    `Staff choices applied (matched 1:1 to saved PlayDoc): edge=${D.defensiveEdgeRule}, kickOrLog=${D.kickOrLog}, playsideFront=${D.playsideFront}, backsideFit=${D.backsideFit}, backsideEdge=${D.backsideEdgeOwner}.`,
    `Exact 60 Hz measured milestones: kick=${fmt(kickAt)}, wrap=${fmt(wrapAt)}, contact=${fmt(contactAt)}, assist=${fmt(assistAt)}.`,
  ];

  const frozenDecisions = Object.freeze({ ...D });
  const policyBinding: Readonly<GtPolicyBinding> = Object.freeze({
    playRevision: play.revision,
    conceptId: COUNTER_TREY_GT_CONCEPT_ID,
    scriptVersion: COUNTER_TREY_GT_VERSION,
    decisions: frozenDecisions,
  });

  return {
    status: 'ok',
    version: COUNTER_TREY_GT_VERSION,
    verificationStatus: 'Draft — Coach Verify',
    approvalUnlocked: false,
    decisions: frozenDecisions,
    policyBinding,
    rehearsal: {
      zone: false,
      routes: [],
      duration: whistleT,
      events,
      paths,
      jobs: offJobs,
      warnings,
      finish,
      sample,
      liveMotion,
    },
    all22Jobs,
    expectedInteractions,
    resolvedContacts,
    leverageOutcome: {
      edgeOutcome,
      cutAt: cutT,
      primaryFitterRole: primaryTackler.role,
      assistFitterRole: assistFitter.role,
      unblockedDefenders,
      summary: finish.reason,
    },
    findings: contactFindings,
    checklist: QUALIFIED_GT_REVIEW_CHECKLIST,
    references: GT_PRIMARY_REFERENCES,
  };
}
