// Inside Zone against a 4-3 Over or one of the explicit Doubles staff examples in zoneFronts.
//
// What is deterministic here: defender levels (first/second level, in or out of the box), each blocker's target under
// the stated blocking convention, the exchange and the runner's aiming point. What is NOT claimed: that any block is
// won, that a lane opens, or any yardage. Timing values are a nominal teaching timeline, not measurements.
//
// Base 4-3 blocking convention (a widely taught "covered / uncovered" inside-zone rule; recorded as coaching convention,
// not a mandatory rule, and draft until reviewed by the football review group):
//   1. Work from the play side to the back side. A lineman is COVERED when a first-level defender is head-up on him or
//      shaded to his play side (within 1.6 yd). A covered lineman blocks that defender.
//   2. An UNCOVERED lineman combo-blocks (double-teams) with the adjacent play-side lineman on that lineman's defender,
//      and climbs to the nearest unclaimed in-box linebacker.
//   3. If no play-side partner is covered, the uncovered lineman climbs straight to the nearest unclaimed linebacker.
//   4. Defenders nobody is assigned to are reported (e.g. the back-side end, players outside the box), never hidden.
// Unsupported (returns `unsupported`, nothing guessed): missing linemen/QB/back, a tight end or wing on the line near
// the ball, or a front outside these five installed examples.
import { alignDefense, isLiveFront } from './defense';
import { fitZonePackage, type ZonePackage } from './zonePackages';
import { frontZone, type ExampleFront } from './zoneFronts';
import type { Evaluation, Finding } from './findings';
import { slotsFor, strengthOf } from './formations';
import { LINE_SLOTS, type BallAction, type LineSlot, type RunTrack } from './model';
import type { Defender, DefenderRole, Formation } from './types';

export type RunSide = 'strong' | 'weak';

export type BlockAssignment = {
  blocker: LineSlot;
  rule: 'zone-playside' | 'combo';
  /** The first-level defender this lineman blocks (for a combo: the defender being double-teamed). */
  target: DefenderRole | null;
  /** For a combo or a climb: the linebacker this lineman works to. */
  climbTo?: DefenderRole;
  rationale: string;
};

// Nominal seconds from snap for inside-zone@1. The animator, possession model
// and camera shortcuts read the same authored marks.
export const ZONE_CLOCK = { receive: .25, mesh: .4, combo: .6, handoff: .8, landmark: 1.7 } as const;

export type TimelineEvent = { t: number; event: 'snap' | 'line-first-step' | 'mesh' | 'handoff' | 'combo-climb' | 'runner-press'; detail: string };

export type InsideZoneResolution = {
  concept: 'inside-zone';
  front: '4-3-over' | ExampleFront;
  side: RunSide;
  /** +1 = offense's right, -1 = offense's left. */
  playSide: 1 | -1;
  blocks: BlockAssignment[];
  unblocked: Array<{ defender: DefenderRole; reason: string }>;
  ball: BallAction[];
  runner: { role: string; track: RunTrack };
  /** Nominal teaching timeline in seconds from the snap — NOT measured and not a prediction. */
  timeline: TimelineEvent[];
  convention: string;
};

const COVER_YD = 1.6;
const HEAD_UP_YD = 0.5;
const BOX_HALF_WIDTH = 7;
const FIRST_LEVEL_MAX_Y = 2;
const SECOND_LEVEL_MAX_Y = 7;

export const INSIDE_ZONE_CONVENTION =
  'Covered/uncovered inside-zone rule: covered linemen block the defender on or play-side of them; uncovered linemen double-team with the play-side neighbour and climb to the nearest linebacker. Coaching convention (draft, pending football review), not a mandatory rule.';

export function resolveInsideZone(formation: Formation, side: RunSide = 'strong', defense?: Defender[], frontId='43-over', packageFit?:ZonePackage): Evaluation<InsideZoneResolution> {
  const findings: Finding[] = [];
  const line = LINE_SLOTS.map(role => formation.players.find(p => p.role === role));
  if (line.some(p => !p)) return { status: 'unsupported', reason: 'Inside zone needs all five offensive linemen.', findings };
  // LT and RT refer to physical sides. An older, mirrored drawing can have
  // the right coordinates but the wrong labels. Never bind a job by label alone.
  if (line.some((p, i) => !p?.onLine || (i > 0 && line[i - 1]!.at.x >= p.at.x) ||
    formation.players.filter(other => other.role === p.role).length !== 1)) {
    return { status: 'unsupported', reason: 'Check the line from left to right. It needs LT, LG, C, RG and RT in order.', findings };
  }
  const slots = slotsFor(formation);
  const qb = slots.get('qb');
  const back = slots.get('back');
  if (!qb || !back) return { status: 'unsupported', reason: 'Inside zone needs a quarterback and a running back.', findings };
  const nearLine = formation.players.filter(
    p => p.onLine && !(LINE_SLOTS as readonly string[]).includes(p.role) && Math.abs(p.at.x) < BOX_HALF_WIDTH,
  );
  if (nearLine.length) {
    return {
      status: 'unsupported',
      reason: `Blocking for a player on the line next to the tackles (${nearLine.map(p => p.role).join(', ')}) is not modelled yet.`,
      findings,
    };
  }

  if (frontId!=='43-over'||packageFit) {
    const dir=strengthOf(formation)==='right'?1:-1;
    const defenders=defense??alignDefense('cover-3',formation,undefined,'middle',frontId);
    const base=side==='strong' && isLiveFront(frontId) &&
      frontZone(frontId,dir,defenders,Math.abs(back.at.y),ZONE_CLOCK);
    if(!base||(packageFit&&(packageFit.front!==frontId||packageFit.dir!==dir)))
      return {status:'unsupported',findings,reason:'Check the installed strong-side front and all eleven defender roles.'};
    const value=packageFit?fitZonePackage(base,packageFit,defenders):base;
    return {status:'ok',value,findings};
  }
  const defenders = defense ?? alignDefense('cover-3', formation);
  if(defenders.some(d=>['NICKEL','JACK','DT-W','NG-S','NG-W'].includes(d.role))){
    return {status:'unsupported',findings,reason:'Choose the matching defensive front before assigning Inside Zone blocks.'};
  }
  const firstLevel = defenders.filter(d => d.at.y <= FIRST_LEVEL_MAX_Y && Math.abs(d.at.x) < BOX_HALF_WIDTH);
  const linebackers = defenders.filter(
    d => d.at.y > FIRST_LEVEL_MAX_Y && d.at.y <= SECOND_LEVEL_MAX_Y && Math.abs(d.at.x) < BOX_HALF_WIDTH,
  );
  if (firstLevel.length !== 4 || linebackers.length < 2 || linebackers.length > 3) {
    return {
      status: 'unsupported',
      reason: `This front (${firstLevel.length} down linemen, ${linebackers.length} box linebackers) is not modelled; only a 4-3 Over shape is.`,
      findings,
    };
  }

  const strongRight = strengthOf(formation) === 'right';
  const across = (d: Defender) => (strongRight ? 1 : -1) * d.at.x;
  const fromWeakSide = [...firstLevel].sort((a, b) => across(a) - across(b));
  const frontOrder = ['DE-W', 'NT', 'DT-S', 'DE-S'];
  if (new Set(defenders.map(d => d.role)).size !== defenders.length ||
    // This template supports a nose over or weak of the ball and a strong-side tackle.
    across(fromWeakSide[1]) > 0 || across(fromWeakSide[2]) <= 0 ||
    fromWeakSide.some((d, i) => d.role !== frontOrder[i] || d.at.y <= 0 ||
      (i > 0 && d.at.x === fromWeakSide[i - 1].at.x)) ||
    linebackers.some(d => !['MIKE', 'WILL', 'SAM'].includes(d.role))) {
    return { status: 'unsupported', reason: 'Check the 4–3 Over. Expect DE-W, NT, DT-S and DE-S from weak to strong and distinct box linebackers.', findings };
  }
  const playSide: 1 | -1 = (strongRight ? 1 : -1) * (side === 'strong' ? 1 : -1) === 1 ? 1 : -1;
  // Linemen ordered from the play side to the back side.
  const ordered = [...(line as NonNullable<(typeof line)[number]>[])].sort((a, b) => playSide * (b.at.x - a.at.x));

  const claimedDL = new Set<DefenderRole>();
  const claimedLB = new Set<DefenderRole>();
  const coverOf = new Map<LineSlot, Defender>();
  for (const ol of ordered) {
    const candidates = firstLevel.filter(x => {
      const dx = x.at.x - ol.at.x;
      return !claimedDL.has(x.role) && (Math.abs(dx) <= HEAD_UP_YD || (playSide * dx > 0 && playSide * dx <= COVER_YD));
    });
    if (candidates.length > 1) {
      return { status: 'unsupported', reason: `Review ${ol.role}. More than one down lineman fits its blocking rule.`, findings };
    }
    const [d] = candidates;
    if (d) {
      coverOf.set(ol.role as LineSlot, d);
      claimedDL.add(d.role);
    }
  }

  // Equal lateral distances give no reason to pick one player over the other.
  // Distinguish a tie (null) from no linebacker remaining (undefined).
  const nearestLB = (x: number): Defender | null | undefined => {
    const distance = (d: Defender) => Math.abs(d.at.x - x);
    const [first, second] = linebackers.filter(l => !claimedLB.has(l.role)).sort((a, b) => distance(a) - distance(b));
    return second && Math.abs(distance(second) - distance(first)) < 1e-6 ? null : first;
  };

  const blocks: BlockAssignment[] = [];
  for (const [i, ol] of ordered.entries()) {
    const role = ol.role as LineSlot;
    const covered = coverOf.get(role);
    if (covered) {
      blocks.push({
        blocker: role,
        rule: 'zone-playside',
        target: covered.role,
        rationale: `Covered: ${covered.role} is ${Math.abs(covered.at.x - ol.at.x) <= HEAD_UP_YD ? 'head-up on' : 'on the play-side shoulder of'} ${role}, so ${role} blocks him.`,
      });
      continue;
    }
    const partner = i > 0 ? ordered[i - 1] : undefined; // adjacent play-side lineman
    const partnerTarget = partner ? coverOf.get(partner.role as LineSlot) : undefined;
    const partnerBlock = partner ? blocks.find(b => b.blocker === partner.role) : undefined;
    const combo = partner && partnerTarget && partnerBlock && partnerBlock.rule === 'zone-playside' && !partnerBlock.climbTo;
    const lb = nearestLB(combo ? partnerTarget.at.x : ol.at.x);
    if (lb === null) {
      return { status: 'unsupported', reason: `Review ${role}. Two linebackers are equally close to the climb landmark.`, findings };
    }
    if (lb) claimedLB.add(lb.role);
    if (combo) {
      partnerBlock.rule = 'combo';
      partnerBlock.climbTo = lb?.role;
      partnerBlock.rationale = `Double-team ${partnerTarget.role} with ${role}. Confirm the release${lb ? ' to ' + lb.role : ''}.`;
      blocks.push({
        blocker: role,
        rule: 'combo',
        target: partnerTarget.role,
        climbTo: lb?.role,
        rationale: `Uncovered: ${role} double-teams ${partnerTarget.role} with ${partner.role}; one of them climbs to ${lb ? lb.role : 'the second level (no linebacker left to claim)'}.`,
      });
      if (!lb) {
        findings.push({ code: 'run.unresolved-climb', severity: 'warning', message: `The ${partner.role}-${role} double team has no linebacker left to climb to.`, subject: { slot: role }, options: ['Check the defensive alignment.'] });
      }
      continue;
    }
    blocks.push({
      blocker: role,
      rule: 'zone-playside',
      target: null,
      climbTo: lb?.role,
      rationale: lb
        ? `Uncovered with no covered play-side partner: ${role} climbs straight to ${lb.role}.`
        : `Uncovered and no linebacker left to claim: ${role} has no resolved target.`,
    });
    if (!lb) {
      findings.push({ code: 'run.unresolved-block', severity: 'warning', message: `${role} has no defender to block under this convention.`, subject: { slot: role }, options: ['Assign this lineman by hand.'] });
    }
  }

  const blockedRoles = new Set(blocks.flatMap(b => [b.target, b.climbTo].filter((r): r is DefenderRole => !!r)));
  // The back-side end is the OUTERMOST first-level defender on the back side, not every back-side lineman.
  const backsideEnd = firstLevel
    .filter(d => playSide * d.at.x < 0)
    .sort((a, b) => playSide * a.at.x - playSide * b.at.x)[0];
  const unblocked = defenders
    .filter(d => !blockedRoles.has(d.role))
    .map(d => {
      const inBox = Math.abs(d.at.x) < BOX_HALF_WIDTH && d.at.y <= SECOND_LEVEL_MAX_Y;
      const reason = !inBox
        ? 'Outside the box: not blocked by the line; perimeter blocking is not modelled yet.'
        : d.role === backsideEnd?.role
          ? 'Back-side end: inside zone leaves him unblocked by the line (he is commonly read by the quarterback or handled by a back-side block not modelled here).'
          : 'Not reached by any blocker under this convention.';
      return { defender: d.role, reason };
    });
  for (const u of unblocked) {
    if (u.reason.startsWith('Not reached')) {
      findings.push({ code: 'run.unblocked-box-defender', severity: 'warning', subject: { defender: u.defender },
        message: `${u.defender} is in the box and nobody is assigned to him.`, options: ['Account for him with a back, a read, or a manual assignment.'] });
    }
  }

  const sideWord = playSide === 1 ? 'right' : 'left';
  const idle = blocks.filter(b => !b.target && !b.climbTo).map(b => b.blocker);
  const runner: InsideZoneResolution['runner'] = {
    role: back.role,
    track: { aimingPoint: 'guard-outside-hip', side, read: 'press-and-cut' },
  };
  return {
    status: 'ok',
    value: {
      concept: 'inside-zone',
      front: '4-3-over',
      side,
      playSide,
      blocks,
      unblocked,
      ball: [
        { kind: 'snap', to: 'qb' },
        { kind: 'handoff', from: 'qb', to: 'back', meshDepth: Math.abs(back.at.y) },
      ],
      runner,
      timeline: [
        { t: 0, event: 'snap', detail: 'Center snaps to the quarterback.' },
        { t: 0.1, event: 'line-first-step', detail: `Assigned linemen step to the ${sideWord}.` +
          (idle.length ? ` Blocking remains unresolved for ${idle.join(', ')}.` : '') },
        { t: ZONE_CLOCK.mesh, event: 'mesh', detail: `Quarterback and ${back.role} meet at the mesh.` },
        { t: ZONE_CLOCK.combo, event: 'combo-climb', detail: 'Confirm who releases from each double team and which linebacker to account for.' },
        { t: ZONE_CLOCK.handoff, event: 'handoff', detail: `Ball handed to ${back.role}.` },
        { t: 1.1, event: 'runner-press', detail: `${back.role} presses the ${sideWord} guard's outside hip, then cuts off the blocks.` },
      ],
      convention: INSIDE_ZONE_CONVENTION,
    },
    findings,
  };
}
