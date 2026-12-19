// AG 15 · Single-Source-of-Truth 60 Hz Named-Pair Contact Interval Solver.
// Measures actual 60 Hz trajectories ONCE for declared named pairs (never nearest opponent),
// distinguishes assignment, approach, physical-engagement, release, and pursuit, enforces
// strict continuous-duration bounds (>= 0.45 s blocks, >= 0.25 s finishes), detects short,
// split, or missing contacts so the engine holds honestly, and guarantees ZERO positive
// contact weight outside valid physical contact (at both 60 Hz frames and inter-frame times).

import type { Yards } from './types';

export const GT_CONTACT_HZ = 60 as const;
export const GT_MAX_CONTACT_GAP_YD = 0.95 as const;
export const GT_MIN_BLOCK_DURATION_S = 0.45 as const;
export const GT_MIN_FINISH_DURATION_S = 0.25 as const;

export type GtContactPhase =
  | 'assignment'
  | 'approach'
  | 'physical-engagement'
  | 'release'
  | 'pursuit';

export type GtContactSubject =
  | 'engaged-block'
  | 'combo-then-climb'
  | 'intentional-release'
  | 'ball-exchange'
  | 'ball-carrier'
  | 'tackle'
  | 'assist-tackle';

export type GtPairFrame = {
  t: number;
  off: Readonly<Record<string, Yards>>;
  def: Readonly<Record<string, Yards>>;
};

export type GtContactDeclaration = {
  id: string;
  actorSide: 'offense' | 'defense';
  actorId: string;
  actorRole: string;
  targetSide: 'offense' | 'defense';
  targetId: string;
  targetRole: string;
  offenseId: string;
  defenseId: string;
  contactClass: GtContactSubject;
  label: string;
  searchStart: number;
  searchEnd: number;
  /** True when the pair must remain engaged through the search window end (e.g. primary tackle / assist). */
  mustHoldToEnd?: boolean;
  /** Optional explicit release verification time & minimum clearance after disengagement (combo-then-climb). */
  releaseCheckAt?: number;
  minReleaseSepYd?: number;
  /** Optional milestone tag for deterministic event clock binding. */
  milestone?: 'kick' | 'wrap' | 'combo' | 'climb' | 'tackle' | 'assist';
};

export type ResolvedGtContact = {
  id: string;
  actorSide: 'offense' | 'defense';
  actorId: string;
  actorRole: string;
  targetSide: 'offense' | 'defense';
  targetId: string;
  targetRole: string;
  offenseId: string;
  defenseId: string;
  contactClass: GtContactSubject;
  label: string;
  milestone?: GtContactDeclaration['milestone'];
  startFrame: number;
  endFrame: number;
  /** Exact 60 Hz frame-aligned start of physical engagement (seconds). */
  start: number;
  /** Exact 60 Hz frame-aligned end of physical engagement (seconds). */
  end: number;
  /** Continuous duration inside <= 0.95 yd (seconds). */
  duration: number;
  /** Closest separation measured across [startFrame..endFrame] (yards). */
  closestSepYd: number;
  /** Timestamp of closest separation (seconds). */
  closestAt: number;
  /** Separation at endFrame (yards). */
  endSepYd: number;
  /** Optional verified release separation at releaseCheckAt (yards). */
  releaseCheckAt?: number;
  minReleaseSepYd?: number;
  measuredReleaseSepYd?: number;
};

export type ContactWindowRejection = {
  declarationId: string;
  pair: string;
  code:
    | 'contact.invalid-declaration'
    | 'contact.missing-actor-or-nonfinite'
    | 'contact.missing-or-short'
    | 'contact.split-encounter'
    | 'contact.release-failed'
    | 'contact.milestone-order-invalid';
  message: string;
};

const pairGap = (a: Yards, b: Yards): number => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Resolves ONE declared named-pair contact window against sampled 60 Hz frames.
 * - Never infers a block against the nearest opponent; checks ONLY (offenseId, defenseId).
 * - Rejects missing contact, short contact (< 0.45 s block / < 0.25 s finish), split double
 *   encounters (exiting > 0.95 yd and re-entering within one declared window), non-finite
 *   positions, or failed post-combo release clearance.
 */
export function resolveDeclaredContactWindow(
  frames: readonly GtPairFrame[],
  decl: GtContactDeclaration,
  hz = GT_CONTACT_HZ,
): { ok: true; contact: ResolvedGtContact } | { ok: false; rejection: ContactWindowRejection } {
  const pair = `${decl.actorRole}>${decl.targetRole}`;
  if (
    !decl.offenseId ||
    !decl.defenseId ||
    decl.offenseId === decl.defenseId ||
    !Number.isFinite(decl.searchStart + decl.searchEnd) ||
    decl.searchStart < 0 ||
    decl.searchEnd <= decl.searchStart ||
    !Number.isInteger(hz) ||
    hz <= 0
  ) {
    return {
      ok: false,
      rejection: {
        declarationId: decl.id,
        pair,
        code: 'contact.invalid-declaration',
        message: `Invalid contact window declaration for ${pair} (${decl.searchStart}..${decl.searchEnd} s).`,
      },
    };
  }

  const isFinish = decl.contactClass === 'tackle' || decl.contactClass === 'assist-tackle';
  const minFrames = Math.ceil((isFinish ? GT_MIN_FINISH_DURATION_S : GT_MIN_BLOCK_DURATION_S) * hz);
  const firstFrame = Math.ceil(decl.searchStart * hz - 1e-6);
  const lastFrame = Math.floor(decl.searchEnd * hz + 1e-6);

  if (firstFrame < 0 || lastFrame >= frames.length || lastFrame < firstFrame) {
    return {
      ok: false,
      rejection: {
        declarationId: decl.id,
        pair,
        code: 'contact.invalid-declaration',
        message: `Search window [${firstFrame}..${lastFrame}] out of 60 Hz frame range [0..${frames.length - 1}] for ${pair}.`,
      },
    };
  }

  const runs: Array<{
    startFrame: number;
    endFrame: number;
    closestSepYd: number;
    closestAt: number;
    endSepYd: number;
  }> = [];

  let active:
    | {
        startFrame: number;
        endFrame: number;
        closestSepYd: number;
        closestAt: number;
        endSepYd: number;
      }
    | undefined;

  for (let i = firstFrame; i <= lastFrame; i++) {
    const f = frames[i];
    const a = f?.off[decl.offenseId];
    const b = f?.def[decl.defenseId];
    if (
      !f ||
      !a ||
      !b ||
      !Number.isFinite(f.t) ||
      Math.abs(f.t - i / hz) > 1e-6 ||
      ![a.x, a.y, b.x, b.y].every(Number.isFinite)
    ) {
      return {
        ok: false,
        rejection: {
          declarationId: decl.id,
          pair,
          code: 'contact.missing-actor-or-nonfinite',
          message: `Missing or non-finite 60 Hz coordinates at frame ${i} for ${pair}.`,
        },
      };
    }

    const g = pairGap(a, b);
    if (g <= GT_MAX_CONTACT_GAP_YD) {
      if (!active) {
        active = { startFrame: i, endFrame: i, closestSepYd: g, closestAt: i / hz, endSepYd: g };
      } else {
        active.endFrame = i;
        active.endSepYd = g;
        if (g < active.closestSepYd) {
          active.closestSepYd = g;
          active.closestAt = i / hz;
        }
      }
    } else if (active) {
      runs.push(active);
      active = undefined;
    }
  }
  if (active) runs.push(active);

  // Filter runs meeting continuous sustained duration (and mustHoldToEnd when required)
  const qualifying = runs.filter(
    r => r.endFrame - r.startFrame >= minFrames && (!decl.mustHoldToEnd || r.endFrame === lastFrame),
  );

  // Strict split-contact detection: reject ANY multi-run encounter inside a single declared window
  // (e.g., lost seal then re-engaged, or ambiguous double encounter).
  if (runs.length > 1) {
    return {
      ok: false,
      rejection: {
        declarationId: decl.id,
        pair,
        code: 'contact.split-encounter',
        message: `Split contact detected for ${pair}: ${runs.length} disjoint runs inside [${decl.searchStart.toFixed(2)}..${decl.searchEnd.toFixed(2)} s] (lost seal / ambiguous double encounter).`,
      },
    };
  }

  if (qualifying.length !== 1) {
    const longest = runs.reduce((best, r) => Math.max(best, (r.endFrame - r.startFrame) / hz), 0);
    const reqS = isFinish ? GT_MIN_FINISH_DURATION_S : GT_MIN_BLOCK_DURATION_S;
    return {
      ok: false,
      rejection: {
        declarationId: decl.id,
        pair,
        code: 'contact.missing-or-short',
        message: `Pair ${pair} failed continuous contact inside [${decl.searchStart.toFixed(2)}..${decl.searchEnd.toFixed(2)} s]: longest=${longest.toFixed(3)} s < ${reqS.toFixed(2)} s required${decl.mustHoldToEnd ? ' through window end' : ''}.`,
      },
    };
  }

  const chosen = qualifying[0];
  let measuredReleaseSepYd: number | undefined;
  if (decl.releaseCheckAt !== undefined) {
    const relFrame = Math.round(decl.releaseCheckAt * hz);
    const rf = frames[relFrame];
    const ra = rf?.off[decl.offenseId];
    const rb = rf?.def[decl.defenseId];
    const minRel = decl.minReleaseSepYd ?? 1.25;
    if (!ra || !rb) {
      return {
        ok: false,
        rejection: {
          declarationId: decl.id,
          pair,
          code: 'contact.missing-actor-or-nonfinite',
          message: `Missing coordinates at release check ${decl.releaseCheckAt.toFixed(2)} s for ${pair}.`,
        },
      };
    }
    measuredReleaseSepYd = pairGap(ra, rb);
    if (decl.releaseCheckAt <= chosen.endFrame / hz || measuredReleaseSepYd < minRel) {
      return {
        ok: false,
        rejection: {
          declarationId: decl.id,
          pair,
          code: 'contact.release-failed',
          message: `Pair ${pair} failed combo release at ${decl.releaseCheckAt.toFixed(2)} s: sep=${measuredReleaseSepYd.toFixed(3)} yd < ${minRel.toFixed(2)} yd.`,
        },
      };
    }
  }

  return {
    ok: true,
    contact: {
      id: decl.id,
      actorSide: decl.actorSide,
      actorId: decl.actorId,
      actorRole: decl.actorRole,
      targetSide: decl.targetSide,
      targetId: decl.targetId,
      targetRole: decl.targetRole,
      offenseId: decl.offenseId,
      defenseId: decl.defenseId,
      contactClass: decl.contactClass,
      label: decl.label,
      milestone: decl.milestone,
      startFrame: chosen.startFrame,
      endFrame: chosen.endFrame,
      start: chosen.startFrame / hz,
      end: chosen.endFrame / hz,
      duration: (chosen.endFrame - chosen.startFrame) / hz,
      closestSepYd: chosen.closestSepYd,
      closestAt: chosen.closestAt,
      endSepYd: chosen.endSepYd,
      ...(decl.releaseCheckAt !== undefined ? { releaseCheckAt: decl.releaseCheckAt } : {}),
      ...(decl.minReleaseSepYd !== undefined ? { minReleaseSepYd: decl.minReleaseSepYd } : {}),
      ...(measuredReleaseSepYd !== undefined ? { measuredReleaseSepYd } : {}),
    },
  };
}

/**
 * Classifies the exact phase of a declared contact interaction at any timestamp `t`.
 */
export function classifyContactPhase(contact: ResolvedGtContact, t: number, releaseEnd?: number): GtContactPhase {
  if (t <= 0) return 'assignment';
  if (t < contact.start) return 'approach';
  const effectiveEnd = releaseEnd !== undefined ? Math.min(contact.end, releaseEnd) : contact.end;
  if (t <= effectiveEnd) return 'physical-engagement';
  if (contact.releaseCheckAt !== undefined && t <= contact.releaseCheckAt) return 'release';
  return 'pursuit';
}

/**
 * Evaluates live contact weight strictly inside actual physical contact:
 * - Returns 0 whenever `t` is outside `[start, effectiveEnd]` OR instantaneous pair distance > 0.95 yd.
 * - Smoothly ramps in over the first 0.08 s and smoothly ramps out to 0.000 AT `effectiveEnd`
 *   (so releasing an assist defender or ending a block NEVER causes a 1-frame 1.0 -> 0.0 wrist snap!).
 */
export function computeSafeContactWeight(
  contact: ResolvedGtContact,
  t: number,
  offPos: Yards | undefined,
  defPos: Yards | undefined,
  effectiveEnd = contact.end,
  fadeOutS = 0.10,
): number {
  if (!Number.isFinite(t) || !offPos || !defPos) return 0;
  if (t < contact.start - 1e-9 || t > effectiveEnd + 1e-9) return 0;
  // Strictly enforce <= 0.95 yd at BOTH 60 Hz frames AND inter-frame samples!
  if (pairGap(offPos, defPos) > GT_MAX_CONTACT_GAP_YD) return 0;
  // Exact zero at release boundary so hands release smoothly before contact stream closes.
  if (effectiveEnd < contact.end && t >= effectiveEnd - 1e-9) return 0;

  const rampIn = Math.min(1, (t - contact.start + 1 / GT_CONTACT_HZ) / 0.08);
  const rampOut =
    effectiveEnd < contact.end
      ? Math.max(0, Math.min(1, (effectiveEnd - t) / Math.max(0.04, fadeOutS)))
      : Math.min(1, (effectiveEnd - t + 1 / GT_CONTACT_HZ) / 0.08);
  return Math.max(0, Math.min(1, rampIn, rampOut));
}
