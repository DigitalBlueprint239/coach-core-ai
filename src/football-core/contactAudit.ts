// AG 15 · Strict 60 Hz + Inter-Frame Contact, Path, Excursion, Kinematics & Event-Onset Auditor.
// Enforces EVERY unrelaxed limit from AG 14 + Codex's ag14-audit/check.cjs:
//  - minTeammateSepYd >= 0.65 yd, minDefenderSepYd >= 0.55 yd, minPadSepYd >= 0.50 yd, minQbRbSepYd >= 0.95 yd
//  - maxContactDistYd <= 0.95 yd, minBlockDurationS >= 0.45 s continuous, minTackleDurationS >= 0.25 s continuous
//  - minPathLenYd >= 0.75 yd AND minMaxExcursionYd >= 0.60 yd separately (catches static/jittered linemen)
//  - maxSpeedYdPerS <= 10.8 yd/s, maxAccelYdPerS2 <= 22.0 yd/s^2, maxBallStepYd <= 0.50 yd
//  - EXACT event-onset checks (kick, wrap, tackle, assist) at <= 0.95 yd on their exact timestamps
//  - ZERO positive contact weight outside valid contact (at both 60 Hz AND inter-frame half-step samples!)

import { FIELD_PROFILES, type PlayDocV4 } from './playDocumentV4';
import { fieldCenterX } from './receiverSplits';
import type { Yards } from './types';
import { GT_CONTACT_HZ, GT_MAX_CONTACT_GAP_YD } from './contactTiming';
import type { CounterTreyGtOutcome, GtContactClass } from './counterTreyGtRehearsal';
import type { Rehearsal } from './zoneRehearsal';

export type GtAuditThresholds = {
  minPadSepYd: number;
  maxContactDistYd: number;
  minBlockDurationS: number;
  minTackleDurationS: number;
  minTeammateSepYd: number;
  minQbRbSepYd: number;
  minDefenderSepYd: number;
  maxSpeedYdPerS: number;
  maxAccelYdPerS2: number;
  maxBallStepYd: number;
  minPathLenYd: number;
  minMaxExcursionYd: number;
};

/** Strict, unrelaxed thresholds matching BOTH AG 14 and Codex's ag14-audit/check.cjs. */
export const STRICT_GT15_THRESHOLDS: Readonly<GtAuditThresholds> = Object.freeze({
  minPadSepYd: 0.50,
  maxContactDistYd: GT_MAX_CONTACT_GAP_YD,
  minBlockDurationS: 0.45,
  minTackleDurationS: 0.25,
  minTeammateSepYd: 0.65,
  minQbRbSepYd: 0.95,
  minDefenderSepYd: 0.55,
  maxSpeedYdPerS: 10.8,
  maxAccelYdPerS2: 22.0,
  maxBallStepYd: 0.50,
  minPathLenYd: 0.75,
  minMaxExcursionYd: 0.60,
});

export type PerBlockerContactRow = {
  actorRole: string;
  actorId: string;
  targetRole: string;
  targetId: string;
  contactClass: GtContactClass;
  label: string;
  window: string;
  onsetSepYd: number;
  closestTimeS: number;
  closestSepYd: number;
  maxWindowSepYd: number;
  endWindowSepYd: number;
  longestContinuousS: number;
  releaseSepYd?: number;
  result:
    | 'PASS'
    | 'INTENTIONAL_RELEASE'
    | 'FAIL_EARLY_ONSET'
    | 'FAIL_LOST_CONTACT'
    | 'FAIL_SHORT_DURATION'
    | 'FAIL_CLIP'
    | 'FAIL_NO_RELEASE';
  detail: string;
};

export type PairExtremum = { dist: number; t: number; a: string; b: string };

export type Gt15AuditSummary = {
  pass: boolean;
  failures: string[];
  duplicateOffenseTargets: string[];
  contactTable: PerBlockerContactRow[];
  worstOffOff: PairExtremum;
  worstDefDef: PairExtremum;
  worstOffDef: PairExtremum;
  worstPullerSep: PairExtremum;
  worstQbRbSep: PairExtremum;
  maxSpeed: { v: number; role: string; t: number };
  maxAccel: { a: number; role: string; t: number };
  maxBallStep: number;
  minSidelineMargin: { margin: number; role: string; t: number };
  minPathLen: { d: number; role: string };
  minMaxExcursion: { d: number; role: string; pathLen: number };
  interframeBadWeights: number;
};

export function auditCounterTreyGt15At60Hz(
  play: PlayDocV4,
  outcome: Extract<CounterTreyGtOutcome, { status: 'ok' }>,
  thresholds: Readonly<GtAuditThresholds> = STRICT_GT15_THRESHOLDS,
  overrideRehearsal?: Rehearsal,
): Gt15AuditSummary {
  const hz = GT_CONTACT_HZ;
  const dt = 1 / hz;
  const reh = overrideRehearsal ?? outcome.rehearsal;
  const steps = Math.round(reh.duration * hz);
  const field = FIELD_PROFILES[play.fieldProfileId];
  const midX = fieldCenterX(field, play.ball.hash);
  const halfW = field.widthYd / 2;

  const offFrames: Array<Record<string, Yards>> = [];
  const defFrames: Array<Record<string, Yards>> = [];
  const ballFrames: Yards[] = [];
  const contactFrames: Array<Array<{ offenseId: string; defenseId: string; weight: number }>> = [];

  for (let s = 0; s <= steps; s++) {
    const t = Math.min(s * dt, reh.duration);
    const frame = reh.sample(t);
    const mot = reh.liveMotion!(t);
    offFrames.push(frame.positions);
    defFrames.push(mot.defense);
    ballFrames.push(frame.ball ?? frame.positions[play.players.find(p => p.role === 'RB')!.id]);
    contactFrames.push(mot.contacts);
  }

  const distAt = (s: number, offId: string, defId: string) => {
    const a = offFrames[s][offId];
    const b = defFrames[s][defId];
    return Math.hypot(b.x - a.x, b.y - a.y);
  };

  const failures: string[] = [];

  // 1. Duplicate primary target check
  const targetOwners = new Map<string, string[]>();
  for (const job of outcome.all22Jobs) {
    if (job.side !== 'offense' || !job.primaryTarget) continue;
    if (job.contactClass === 'combo-then-climb') continue;
    const list = targetOwners.get(job.primaryTarget) ?? [];
    list.push(job.label);
    targetOwners.set(job.primaryTarget, list);
  }
  const duplicateOffenseTargets: string[] = [];
  for (const [tgt, owners] of targetOwners.entries()) {
    if (owners.length > 1) {
      duplicateOffenseTargets.push(`${tgt} claimed by ${owners.join(' & ')}`);
      failures.push(`Duplicate offense target: ${tgt} claimed by ${owners.join(' & ')}`);
    }
  }

  // 2. Per-blocker contact table & exact window onset/continuity/release checks
  const contactTable: PerBlockerContactRow[] = [];
  const finish = reh.finish!;

  for (const ix of outcome.expectedInteractions) {
    const offId = ix.actorSide === 'offense' ? ix.actorId : ix.targetId;
    const defId = ix.actorSide === 'defense' ? ix.actorId : ix.targetId;
    const effectiveEnd =
      ix.contactClass === 'assist-tackle' && finish.assist ? Math.min(ix.windowEnd, finish.assist.released) : ix.windowEnd;
    const sStart = Math.max(0, Math.min(steps, Math.round(ix.windowStart * hz)));
    const sEnd = Math.max(sStart, Math.min(steps, Math.round(effectiveEnd * hz)));

    let closestSep = Infinity;
    let closestTime = ix.windowStart;
    let maxWindowSep = 0;
    let curRun = 0;
    let longestRun = 0;

    for (let s = sStart; s <= sEnd; s++) {
      const d = distAt(s, offId, defId);
      if (d < closestSep) {
        closestSep = d;
        closestTime = s * dt;
      }
      if (d > maxWindowSep) maxWindowSep = d;
      if (d <= thresholds.maxContactDistYd) {
        curRun++;
        if (curRun > longestRun) longestRun = curRun;
      } else {
        curRun = 0;
      }
    }

    const onsetSep = distAt(sStart, offId, defId);
    const endWindowSep = distAt(sEnd, offId, defId);
    const longestContinuousS = Math.max(0, (longestRun - 1) * dt);

    let releaseSepYd: number | undefined;
    if (ix.releaseCheckAt !== undefined) {
      const sRel = Math.max(0, Math.min(steps, Math.round(ix.releaseCheckAt * hz)));
      releaseSepYd = distAt(sRel, offId, defId);
    }

    let result: PerBlockerContactRow['result'] = 'PASS';
    let detail = 'Exact onset, sustained continuous contact & clean pad separation.';

    if (ix.contactClass === 'intentional-release') {
      result = 'INTENTIONAL_RELEASE';
      detail = 'Explicit non-contact release/occupy assignment.';
    } else {
      const isFinish = ix.contactClass === 'tackle' || ix.contactClass === 'assist-tackle';
      const minDur = isFinish ? thresholds.minTackleDurationS : thresholds.minBlockDurationS;
      if (closestSep < thresholds.minPadSepYd) {
        result = 'FAIL_CLIP';
        detail = `Body pass-through: closest ${closestSep.toFixed(3)} yd < ${thresholds.minPadSepYd} yd.`;
        failures.push(`${ix.actorRole}->${ix.targetRole} (${ix.label}): ${result} — ${detail}`);
      } else if (onsetSep > thresholds.maxContactDistYd) {
        result = 'FAIL_EARLY_ONSET';
        detail = `Early onset label: sep at windowStart (${ix.windowStart.toFixed(3)} s) is ${onsetSep.toFixed(3)} yd > ${thresholds.maxContactDistYd} yd.`;
        failures.push(`${ix.actorRole}->${ix.targetRole} (${ix.label}): ${result} — ${detail}`);
      } else if (maxWindowSep > thresholds.maxContactDistYd) {
        result = 'FAIL_LOST_CONTACT';
        detail = `Lost contact inside declared window: max sep ${maxWindowSep.toFixed(3)} yd > ${thresholds.maxContactDistYd} yd.`;
        failures.push(`${ix.actorRole}->${ix.targetRole} (${ix.label}): ${result} — ${detail}`);
      } else if (longestContinuousS + 1e-9 < minDur) {
        result = 'FAIL_SHORT_DURATION';
        detail = `Continuous contact too brief: ${longestContinuousS.toFixed(3)} s < ${minDur.toFixed(2)} s required.`;
        failures.push(`${ix.actorRole}->${ix.targetRole} (${ix.label}): ${result} — ${detail}`);
      } else if (ix.releaseCheckAt !== undefined && releaseSepYd !== undefined && releaseSepYd < (ix.minReleaseSepYd ?? 1.25)) {
        result = 'FAIL_NO_RELEASE';
        detail = `Failed release by ${ix.releaseCheckAt.toFixed(2)} s: sep ${releaseSepYd.toFixed(3)} yd < ${(ix.minReleaseSepYd ?? 1.25).toFixed(2)} yd.`;
        failures.push(`${ix.actorRole}->${ix.targetRole} (${ix.label}): ${result} — ${detail}`);
      }
    }

    contactTable.push({
      actorRole: ix.actorRole,
      actorId: ix.actorId,
      targetRole: ix.targetRole,
      targetId: ix.targetId,
      contactClass: ix.contactClass,
      label: ix.label,
      window: `[${ix.windowStart.toFixed(3)}..${effectiveEnd.toFixed(3)}s]`,
      onsetSepYd: +onsetSep.toFixed(3),
      closestTimeS: +closestTime.toFixed(3),
      closestSepYd: +closestSep.toFixed(3),
      maxWindowSepYd: +maxWindowSep.toFixed(3),
      endWindowSepYd: +endWindowSep.toFixed(3),
      longestContinuousS: +longestContinuousS.toFixed(3),
      ...(releaseSepYd !== undefined ? { releaseSepYd: +releaseSepYd.toFixed(3) } : {}),
      result,
      detail,
    });
  }

  // 3. Exact 60 Hz AND inter-frame (half-step) zero-weight-outside-contact verification
  let interframeBadWeights = 0;
  for (let s = 0; s <= steps; s++) {
    for (const c of contactFrames[s]) {
      if (!(Number.isFinite(c.weight) && c.weight > 0 && c.weight <= 1)) {
        failures.push(`Invalid contact weight ${c.weight} at frame ${s}.`);
      }
      const g = distAt(s, c.offenseId, c.defenseId);
      if (g > thresholds.maxContactDistYd) {
        failures.push(`Out-of-contact positive weight at ${(s * dt).toFixed(3)} s: gap ${g.toFixed(3)} yd > ${thresholds.maxContactDistYd} yd.`);
      }
    }
    if (s < steps) {
      const tHalf = (s + 0.5) * dt;
      const sf = reh.sample(tHalf);
      const mf = reh.liveMotion!(tHalf);
      for (const c of mf.contacts) {
        const a = sf.positions[c.offenseId];
        const b = mf.defense[c.defenseId];
        const g = Math.hypot(b.x - a.x, b.y - a.y);
        if (g > thresholds.maxContactDistYd) {
          interframeBadWeights++;
        }
      }
    }
  }
  if (interframeBadWeights > 0) {
    failures.push(`Inter-frame positive contact weight outside <= ${thresholds.maxContactDistYd} yd detected on ${interframeBadWeights} half-step samples.`);
  }

  // 4. Global 60 Hz separation, speed, acceleration, path length, excursion, boundary & ball continuity
  const qb = play.players.find(p => p.role === 'QB')!;
  const rb = play.players.find(p => p.role === 'RB')!;
  const dir = play.formation.strength === 'left' ? -1 : 1;
  const centerPull = outcome.decisions.backsideFit === 'center-pull-switch-vs-over';
  const kickRole = centerPull ? 'C' : dir === 1 ? 'LG' : 'RG';
  const wrapRole = dir === 1 ? 'LT' : 'RT';
  const kickP = play.players.find(p => p.role === kickRole)!;
  const wrapP = play.players.find(p => p.role === wrapRole)!;

  let worstOffOff: PairExtremum = { dist: Infinity, t: 0, a: '', b: '' };
  let worstDefDef: PairExtremum = { dist: Infinity, t: 0, a: '', b: '' };
  let worstOffDef: PairExtremum = { dist: Infinity, t: 0, a: '', b: '' };
  let worstPullerSep: PairExtremum = { dist: Infinity, t: 0, a: kickRole, b: wrapRole };
  let worstQbRbSep: PairExtremum = { dist: Infinity, t: 0, a: 'QB', b: 'RB' };
  let maxSpeed = { v: 0, role: '', t: 0 };
  let maxAccel = { a: 0, role: '', t: 0 };
  let maxBallStep = 0;
  let minSidelineMargin = { margin: Infinity, role: '', t: 0 };

  const prevVel: Record<string, { vx: number; vy: number }> = {};
  const pathLen: Record<string, number> = {};
  const maxExc: Record<string, number> = {};
  for (const p of play.players) {
    pathLen['O:' + p.id] = 0;
    maxExc['O:' + p.id] = 0;
  }
  for (const d of play.defense!.defenders) {
    pathLen['D:' + d.id] = 0;
    maxExc['D:' + d.id] = 0;
  }

  for (let s = 0; s <= steps; s++) {
    const t = s * dt;
    const off = offFrames[s];
    const def = defFrames[s];

    if (s > 0) {
      const bStep = Math.hypot(ballFrames[s].x - ballFrames[s - 1].x, ballFrames[s].y - ballFrames[s - 1].y);
      if (bStep > maxBallStep) maxBallStep = bStep;
    }

    const qd = Math.hypot(off[rb.id].x - off[qb.id].x, off[rb.id].y - off[qb.id].y);
    if (qd < worstQbRbSep.dist) worstQbRbSep = { dist: qd, t, a: 'QB', b: 'RB' };

    const pd = Math.hypot(off[wrapP.id].x - off[kickP.id].x, off[wrapP.id].y - off[kickP.id].y);
    if (pd < worstPullerSep.dist) worstPullerSep = { dist: pd, t, a: kickRole, b: wrapRole };

    for (let i = 0; i < play.players.length; i++) {
      const pa = play.players[i];
      const a = off[pa.id];
      const margin = halfW - Math.abs(a.x - midX);
      if (margin < minSidelineMargin.margin) minSidelineMargin = { margin, role: `O:${pa.role}`, t };
      if (s > 0) {
        const prev = offFrames[s - 1][pa.id];
        const vx = (a.x - prev.x) / dt;
        const vy = (a.y - prev.y) / dt;
        const v = Math.hypot(vx, vy);
        if (v > maxSpeed.v) maxSpeed = { v, role: `O:${pa.role}`, t };
        if (s > 1) {
          const acc = Math.hypot(vx - prevVel['O:' + pa.id].vx, vy - prevVel['O:' + pa.id].vy) / dt;
          if (acc > maxAccel.a) maxAccel = { a: acc, role: `O:${pa.role}`, t: (s - 1) * dt };
        }
        prevVel['O:' + pa.id] = { vx, vy };
        pathLen['O:' + pa.id] += Math.hypot(a.x - prev.x, a.y - prev.y);
        maxExc['O:' + pa.id] = Math.max(maxExc['O:' + pa.id], Math.hypot(a.x - offFrames[0][pa.id].x, a.y - offFrames[0][pa.id].y));
      }
      for (let j = i + 1; j < play.players.length; j++) {
        const pb = play.players[j];
        const d = Math.hypot(off[pb.id].x - a.x, off[pb.id].y - a.y);
        if (d < worstOffOff.dist) worstOffOff = { dist: d, t, a: pa.role, b: pb.role };
      }
      for (const db of play.defense!.defenders) {
        const d = Math.hypot(def[db.id].x - a.x, def[db.id].y - a.y);
        if (d < worstOffDef.dist) worstOffDef = { dist: d, t, a: pa.role, b: db.role };
      }
    }

    for (let i = 0; i < play.defense!.defenders.length; i++) {
      const da = play.defense!.defenders[i];
      const a = def[da.id];
      const margin = halfW - Math.abs(a.x - midX);
      if (margin < minSidelineMargin.margin) minSidelineMargin = { margin, role: `D:${da.role}`, t };
      if (s > 0) {
        const prev = defFrames[s - 1][da.id];
        const vx = (a.x - prev.x) / dt;
        const vy = (a.y - prev.y) / dt;
        const v = Math.hypot(vx, vy);
        if (v > maxSpeed.v) maxSpeed = { v, role: `D:${da.role}`, t };
        if (s > 1) {
          const acc = Math.hypot(vx - prevVel['D:' + da.id].vx, vy - prevVel['D:' + da.id].vy) / dt;
          if (acc > maxAccel.a) maxAccel = { a: acc, role: `D:${da.role}`, t: (s - 1) * dt };
        }
        prevVel['D:' + da.id] = { vx, vy };
        pathLen['D:' + da.id] += Math.hypot(a.x - prev.x, a.y - prev.y);
        maxExc['D:' + da.id] = Math.max(maxExc['D:' + da.id], Math.hypot(a.x - defFrames[0][da.id].x, a.y - defFrames[0][da.id].y));
      }
      for (let j = i + 1; j < play.defense!.defenders.length; j++) {
        const db = play.defense!.defenders[j];
        const d = Math.hypot(def[db.id].x - a.x, def[db.id].y - a.y);
        if (d < worstDefDef.dist) worstDefDef = { dist: d, t, a: da.role, b: db.role };
      }
    }
  }

  let minPathLen = { d: Infinity, role: '' };
  let minMaxExcursion = { d: Infinity, role: '', pathLen: 0 };
  for (const p of play.players) {
    const k = 'O:' + p.id;
    if (pathLen[k] < minPathLen.d) minPathLen = { d: pathLen[k], role: `O:${p.role}` };
    if (maxExc[k] < minMaxExcursion.d) minMaxExcursion = { d: maxExc[k], role: `O:${p.role}`, pathLen: pathLen[k] };
  }
  for (const d of play.defense!.defenders) {
    const k = 'D:' + d.id;
    if (pathLen[k] < minPathLen.d) minPathLen = { d: pathLen[k], role: `D:${d.role}` };
    if (maxExc[k] < minMaxExcursion.d) minMaxExcursion = { d: maxExc[k], role: `D:${d.role}`, pathLen: pathLen[k] };
  }

  if (worstOffOff.dist < thresholds.minTeammateSepYd) {
    failures.push(`Off-Off spacing breach: ${worstOffOff.a}+${worstOffOff.b} ${worstOffOff.dist.toFixed(3)} yd @ ${worstOffOff.t.toFixed(3)} s < ${thresholds.minTeammateSepYd} yd`);
  }
  if (worstQbRbSep.dist < thresholds.minQbRbSepYd) {
    failures.push(`QB-RB mesh separation breach: ${worstQbRbSep.dist.toFixed(3)} yd @ ${worstQbRbSep.t.toFixed(3)} s < ${thresholds.minQbRbSepYd} yd`);
  }
  if (worstDefDef.dist < thresholds.minDefenderSepYd) {
    failures.push(`Def-Def spacing breach: ${worstDefDef.a}+${worstDefDef.b} ${worstDefDef.dist.toFixed(3)} yd @ ${worstDefDef.t.toFixed(3)} s < ${thresholds.minDefenderSepYd} yd`);
  }
  if (worstOffDef.dist < thresholds.minPadSepYd) {
    failures.push(`Off-Def pass-through: ${worstOffDef.a} vs ${worstOffDef.b} ${worstOffDef.dist.toFixed(3)} yd @ ${worstOffDef.t.toFixed(3)} s < ${thresholds.minPadSepYd} yd`);
  }
  if (maxSpeed.v > thresholds.maxSpeedYdPerS) {
    failures.push(`Speed breach: ${maxSpeed.role} ${maxSpeed.v.toFixed(2)} yd/s @ ${maxSpeed.t.toFixed(3)} s > ${thresholds.maxSpeedYdPerS} yd/s`);
  }
  if (maxAccel.a > thresholds.maxAccelYdPerS2) {
    failures.push(`Acceleration breach: ${maxAccel.role} ${maxAccel.a.toFixed(2)} yd/s^2 @ ${maxAccel.t.toFixed(3)} s > ${thresholds.maxAccelYdPerS2} yd/s^2`);
  }
  if (maxBallStep > thresholds.maxBallStepYd) {
    failures.push(`Ball continuity breach: ${maxBallStep.toFixed(3)} yd/frame > ${thresholds.maxBallStepYd} yd/frame`);
  }
  if (minSidelineMargin.margin < 0.25) {
    failures.push(`Sideline breach: ${minSidelineMargin.role} margin ${minSidelineMargin.margin.toFixed(2)} yd @ ${minSidelineMargin.t.toFixed(2)} s`);
  }
  if (minPathLen.d < thresholds.minPathLenYd) {
    failures.push(`Path length breach: ${minPathLen.role} pathLen ${minPathLen.d.toFixed(3)} yd < ${thresholds.minPathLenYd} yd`);
  }
  if (minMaxExcursion.d < thresholds.minMaxExcursionYd) {
    failures.push(`Excursion breach: ${minMaxExcursion.role} maxExcursion ${minMaxExcursion.d.toFixed(3)} yd < ${thresholds.minMaxExcursionYd} yd`);
  }
  if (reh.sample(0.80).carrier !== qb.id || reh.sample(1.00).carrier !== rb.id || reh.sample(reh.duration).carrier !== rb.id) {
    failures.push('Ball ownership sequence mismatch across mesh -> handoff -> whistle.');
  }

  return {
    pass: failures.length === 0,
    failures,
    duplicateOffenseTargets,
    contactTable,
    worstOffOff: { ...worstOffOff, dist: +worstOffOff.dist.toFixed(3), t: +worstOffOff.t.toFixed(3) },
    worstDefDef: { ...worstDefDef, dist: +worstDefDef.dist.toFixed(3), t: +worstDefDef.t.toFixed(3) },
    worstOffDef: { ...worstOffDef, dist: +worstOffDef.dist.toFixed(3), t: +worstOffDef.t.toFixed(3) },
    worstPullerSep: { ...worstPullerSep, dist: +worstPullerSep.dist.toFixed(3), t: +worstPullerSep.t.toFixed(3) },
    worstQbRbSep: { ...worstQbRbSep, dist: +worstQbRbSep.dist.toFixed(3), t: +worstQbRbSep.t.toFixed(3) },
    maxSpeed: { ...maxSpeed, v: +maxSpeed.v.toFixed(3), t: +maxSpeed.t.toFixed(3) },
    maxAccel: { ...maxAccel, a: +maxAccel.a.toFixed(2), t: +maxAccel.t.toFixed(3) },
    maxBallStep: +maxBallStep.toFixed(4),
    minSidelineMargin: { ...minSidelineMargin, margin: +minSidelineMargin.margin.toFixed(3), t: +minSidelineMargin.t.toFixed(3) },
    minPathLen: { ...minPathLen, d: +minPathLen.d.toFixed(3) },
    minMaxExcursion: { ...minMaxExcursion, d: +minMaxExcursion.d.toFixed(3), pathLen: +minMaxExcursion.pathLen.toFixed(3) },
    interframeBadWeights,
  };
}
