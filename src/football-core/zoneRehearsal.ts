// Private teaching projection from one stored v4 revision. No view state, writes or library re-application.
// Positions are absolute yards from the ball. Angles turn from upfield (+y) towards the right (+x).
import { SPREAD_FORMATIONS } from './content/formations.spread';
import { projectFilmZone, zoneDrift, zoneLandmark, zoneLock, zoneMovement } from './filmZone';
import { perimeter } from './perimeter';
import { projectSlantPolicy, slantTimeline } from './slantPolicy';
import { passPocket, type PassPocket } from './passPocket';
import { protectionReview } from './protection';
import { strengthOf } from './formations';
import { isLineSlot, LINE_SLOTS, type LineSlot } from './model';
import { createPlayDocV4, formationOf, type PlayDocV4, type PlayPlayerV4 } from './playDocumentV4';
import { describeAssignment, describeJob, setDefense } from './playEditsV4';
import { resolveInsideZone, ZONE_CLOCK, type InsideZoneResolution, type RunSide } from './runGame';
import { buildTimeline, NOMINAL_SPEED_YD_PER_S, positionsAt, type TimelineTrack } from './timelineV4';
import type { Yards } from './types';
import { canClimb, CLIMB_START, climbMarks, invalidRelease, zoneCombos, type ZoneCombo } from './zoneCalls';

type Job = {
  title: string; detail: string; target?: string; secondTarget?: string;
  replacementRoleId?: string; replacementPlayerId?: string;
};
type ZoneIssue = { code: string; message: string; playerIds: string[]; defenderIds?: string[] };
export type ZoneReview = {
  paused: boolean;
  combos: ZoneCombo[];
  pendingReleases: string[];
  /** Missing targets and unsupported edits. Never offer this projection as a reviewed play. */
  issues: ZoneIssue[];
  warnings: string[];
  jobs: Record<string, Job>;
  /** Kept separate so a review prompt can never count as a resolved block. */
  openJobs: Record<string, Job>;
};
type Checkpoint = { t: number; label: string; detail: string };
type Sample = {
  positions: Record<string, Yards>;
  headings: Record<string, number>;
  ball?: Yards;
  /** Player id. No owner while the snap is in flight. */
  carrier?: string;
};
export type Rehearsal = {
  finish?: import('./finishTypes').Finish;
  liveMotion?: (t:number)=>import('./teachingMotion').TeachingMotion;
  pass?: PassPocket;
  perimeter?: ReturnType<typeof perimeter>;
  zone: boolean;
  routes: TimelineTrack[];
  duration: number;
  events: Checkpoint[];
  paths: Record<string, Yards[]>;
  jobs: Record<string, Job>;
  warnings: string[];
  sample(t: number): Sample;
};

const ZONE = 'inside-zone@1';
const GIVE = { key: 'Shotgun exchange', rule: 'Take the snap and hand the ball to the RB at the mesh.' };
// These identities belong to this particular Doubles template version. An editor can reorder the
// array or rename a player, but swapping two roles cannot silently reassign the exchange or blocks.
const CORE = [...LINE_SLOTS, 'QB', 'RB'] as const;
const MIRRORED_CORE = [...[...LINE_SLOTS].reverse(), 'QB', 'RB'] as const;
type Core = Record<typeof CORE[number], PlayPlayerV4>;
const corePlayers = (play: PlayDocV4): Core | undefined => {
  const core = {} as Core;
  // The mirrored right guard has the same id but becomes the left guard.
  const expected = play.formation.strength === 'right' ? CORE : MIRRORED_CORE;
  for (const [index, role] of expected.entries()) {
    const p = play.players.find(player => player.id === `p${index + 1}`);
    if (!p || p.role !== role) return;
    core[role] = p;
  }
  return core;
};

/** Only creation consults the formation library. The weak-side back starts across from the run side. */
export function newZoneRehearsal(teamId: string, side: RunSide = 'strong'): PlayDocV4 {
  const formation = SPREAD_FORMATIONS.find(f => f.id === 'doubles');
  if (!formation) throw new Error('The Doubles formation is unavailable.');
  const play = createPlayDocV4(teamId, formation, `Inside Zone · ${side === 'strong' ? 'Strong' : 'Weak'}`);
  const core = corePlayers(play);
  if (!core) throw new Error('The Doubles formation has changed. Review the Inside Zone template.');
  if (side === 'weak') core.RB.at.x *= -1;
  const draft = setDefense(play, 'cover-3');
  const result = resolveInsideZone(formationOf(draft), side, draft.defense!.defenders);
  if (result.status !== 'ok') throw new Error(result.reason);
  for (const b of result.value.blocks) {
    // On the weak-side example RT has no resolved target. Never convert this into a guessed job.
    if (b.target || b.climbTo) draft.assignments.push({ kind: 'block', playerId: core[b.blocker].id, rule: b.rule });
  }
  draft.assignments.push(
    { kind: 'read', playerId: core.QB.id, ...GIVE },
    { kind: 'run-track', playerId: core.RB.id, track: result.value.runner.track },
  );
  draft.concept = { id: ZONE, family: 'run' };
  draft.tags = [`research:${ZONE}`, 'unreviewed'];
  draft.notes = 'Unreviewed Inside Zone study against a 4–3 Over. Check the covered/uncovered convention, climb decisions and unblocked defenders before teaching. Perimeter jobs are open.';
  return draft;
}

type Supported = { core: Core; run: InsideZoneResolution; warnings: string[]; issues: ZoneIssue[]; conflict?: string; combos: ZoneCombo[]; pendingReleases:string[] };

/** Narrow scope of the synthetic walk-through. Movement limits are drawing constraints, not football rules. */
function resolveRun(play: PlayDocV4): Supported | string {
  const core = corePlayers(play);
  if (!core || play.players.length !== 11 || new Set(play.players.map(p => p.role)).size !== 11 ||
    new Set(play.players.map(p => p.id)).size !== 11 || play.unresolved.length) {
    return 'Check the original Doubles positions and player IDs. The line must read LT, LG, C, RG, RT from left to right.';
  }
  const defense = play.defense;
  if (defense?.frontId !== '43-over' || new Set(defense.defenders.map(d => d.role)).size !== 11 ||
    new Set(defense.defenders.map(d => d.id)).size !== 11 || defense.defenders.length !== 11) {
    return 'Choose a full 4–3 Over look with unique defenders.';
  }
  // The first resolver groups by depth. A safety in the box or lineman behind the ball
  // could otherwise be mistaken for a legitimate linebacker or first-level target.
  for (const d of defense.defenders) {
    const inBox = Math.abs(d.at.x) < 7 && d.at.y <= 7;
    const down = ['DE-S', 'DE-W', 'DT-S', 'NT'].includes(d.role);
    if (d.at.y <= 0 || down !== (inBox && d.at.y <= 2) ||
      (inBox && !down && !['MIKE', 'WILL', 'SAM'].includes(d.role))) {
      return `Check ${d.role}. This alignment is outside the supported 4–3 Over look.`;
    }
  }
  const assigned = (p: PlayPlayerV4) => play.assignments.filter(a => a.playerId === p.id);
  const [track, ...extras] = assigned(core.RB);
  if (track?.kind !== 'run-track' || extras.length || track.track.aimingPoint !== 'guard-outside-hip' ||
    track.track.read !== 'press-and-cut' || play.assignments.filter(a => a.kind === 'run-track').length !== 1) {
    return 'Restore the original RB track to the guard’s outside hip.';
  }
  const [give, ...other] = assigned(core.QB);
  if (give?.kind !== 'read' || give.key !== GIVE.key || give.rule !== GIVE.rule || other.length) {
    return 'Check the QB exchange. A changed or additional assignment needs review.';
  }
  const formation = formationOf(play);
  if (strengthOf(formation) !== formation.strength) return 'The receiver alignment changed the declared strength.';
  const result = resolveInsideZone(formation, track.track.side, defense.defenders);
  if (result.status !== 'ok') return result.reason;
  const run = result.value;
  const { QB, RB, C } = core;
  const offset = (QB.at.x - RB.at.x) * run.playSide;
  if (run.runner.role !== 'RB' || QB.onLine || RB.onLine || QB.at.y > -4 || QB.at.y < -6 ||
    Math.abs(QB.at.x) > 0.5 || Math.abs(QB.at.y - RB.at.y) > 1 || offset < 1.5 || offset > 3.5) {
    return 'Check the shotgun alignment. Start the RB across from the run side, beside the QB.';
  }
  if (C.at.x !== 0 || LINE_SLOTS.some((role, i) => {
    const p = core[role];
    return !p.onLine || p.at.y < -1 || p.at.y > 0 || Math.abs(p.at.x - (i - 2) * 2.3) > 0.8;
  })) return 'Restore the five-man Doubles line with the center over the ball.';
  const changed: LineSlot[] = [];
  for (const b of run.blocks) {
    const jobs = assigned(core[b.blocker]);
    const matched = b.target || b.climbTo
      ? jobs.length === 1 && jobs[0].kind === 'block' && jobs[0].rule === b.rule
      : !jobs.length;
    if (!matched) changed.push(b.blocker);
  }
  const conflict = changed.length ? `Review ${changed.join(', ')}. The stored assignment no longer fits this front.` : undefined;
  // Only change the projected jobs. The original combo assignments remain
  // available the next time a coach turns off the backside lock.
  const lock=zoneLock(play);
  if(lock) {
    const backTackle=run.playSide===1?'LT':'RT';
    const backGuard=run.playSide===1?'LG':'RG';
    const tackle=run.blocks.find(b=>b.blocker===backTackle);
    const guard=run.blocks.find(b=>b.blocker===backGuard);
    const end=defense.defenders.find(d=>d.role==='DE-W');
    if(!tackle || !guard || !end || tackle.target!=='NT' || guard.target!=='NT' ||
      !run.unblocked.some(d=>d.defender==='DE-W') || dist(core[backTackle].at,end.at)>3.1)
      return 'This lock needs the backside guard and tackle on the nose and a reachable backside end.';
    Object.assign(tackle,{rule:'zone-playside', target:'DE-W',
      rationale:'Lock DE-W outside. Do not chase the nose or climb to WILL.'});
    Object.assign(guard,{rule:'zone-playside',rationale:'Secure the nose alone. The backside tackle locks DE-W.'});
    delete tackle.climbTo;
    delete guard.climbTo;
    run.unblocked=run.unblocked.filter(d=>d.defender!=='DE-W');
  }
  play=projectFilmZone(play,run);
  const combos = zoneCombos(play,run,core);
  if (invalidRelease(play,combos)) return 'The saved climb no longer fits this double team or linebacker. Clear it and review the front.';
  // Once the staff assigns a climb, the convention's nearest-LB suggestion
  // no longer establishes who is accounted for. Keep the first-level issues.
  const box = defense.defenders.filter(d=>['MIKE','WILL','SAM'].includes(d.role) &&
    d.at.y > 2 && d.at.y <= 7 && Math.abs(d.at.x) < 7);
  const findings = result.findings.filter(f => !play.releases?.length ||
    f.code !== 'run.unblocked-box-defender' || !box.some(d=>d.role === f.subject?.defender));
  const issues: ZoneIssue[] = findings.map(({ code, message, subject }) => ({
    code, message, playerIds: subject?.slot && isLineSlot(subject.slot) ? [core[subject.slot].id] : [],
    ...(subject?.defender ? {defenderIds: defense.defenders.filter(d => d.role === subject.defender).map(d => d.id)} : {}),
  }));
  const warnings = findings.map(f => f.message);
  if(lock) warnings.push('The backside tackle locks DE-W. WILL is unblocked and is the runner’s cut key.');
  const edge = run.unblocked.find(d => d.reason.startsWith('Back-side end'));
  if (edge) warnings.push(`${edge.defender} is left unblocked by the line. Decide who accounts for the back side.`);
  const perimeter = run.unblocked.filter(d => d.reason.startsWith('Outside the box')).map(d => d.defender);
  if (perimeter.length) warnings.push(`Outside the line’s assignments: ${perimeter.join(', ')}. Check perimeter jobs.`);
  if (combos.length && !play.releases?.length) warnings.push('Both blockers hold at the double team. Decide who climbs to the linebacker.');
  const pendingReleases:string[] = [];
  if (play.releases?.length) {
    for (const c of combos) if (!c.release) pendingReleases.push(`Both blockers stay on ${c.defender.role}. Decide who climbs.`);
    warnings.push(...pendingReleases);
    for (const d of box) {
      if(lock && d.role==='WILL')continue;
      if (play.releases.some(r=>r.linebackerId === d.id) || run.blocks.some(b=>!b.target && b.climbTo === d.role)) continue;
      const message = `${d.role} is in the box and has no assigned blocker.`;
      warnings.push(message);
      if (combos.every(c=>c.release)) issues.push({
        code:'run.unblocked-box-defender', message, playerIds:[], defenderIds:[d.id],
      });
      else pendingReleases.push(message);
    }
    warnings.push(zoneMovement(play) ? 'Synthetic movement example. Do not climb until your partner has control.' :
      'Coach-selected example. Confirm control of the down defender and read linebacker flow before releasing.');
  }
  return { core, run, warnings, issues, conflict, combos, pendingReleases };
}

type Mark = { t: number; at: Yards };
type RunMotion = {
  tracks: Record<string, Mark[]>;
  events: Checkpoint[];
  exchange(t: number, positions: Sample['positions'], headings: Sample['headings']): Pick<Sample, 'ball' | 'carrier'>;
};
const mix = (a: Yards, b: Yards, k: number) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
const dist = (a: Yards, b: Yards) => Math.hypot(b.x - a.x, b.y - a.y);
const angle = (a: Yards, b: Yards) => Math.atan2(b.x - a.x, b.y - a.y);

function atMark(track: Mark[], t: number): Yards {
  if (t <= 0) return { ...track[0].at };
  for (let i = 1; i < track.length; i++) {
    const a = track[i - 1], b = track[i];
    if (t < b.t) return mix(a.at, b.at, (t - a.t) / (b.t - a.t));
  }
  return { ...track[track.length - 1].at };
}

function buildRun(play: PlayDocV4, { core, run, combos }: Supported, jobs: Rehearsal['jobs']): RunMotion {
  const tracks: Record<string, Mark[]> = {};
  const dir = run.playSide;
  const side = dir === 1 ? 'right' : 'left';
  const { QB, RB } = core;
  const times = (key: InsideZoneResolution['timeline'][number]['event']) => run.timeline.find(e => e.event === key)!.t;
  const step = times('line-first-step'), mesh = times('mesh'), combo = times('combo-climb'), handoff = times('handoff');
  // Delay the landmark beyond the start of the press. Reaching the guard at 1.1 would imply a
  // five-yard sprint in 0.3 seconds. We stop before the cut, which the document cannot predict.
  const finish = ZONE_CLOCK.landmark;
  const receive = ZONE_CLOCK.receive;
  const guard = (['LG', 'RG'] as LineSlot[]).map(role => core[role]).find(p => p.at.x * dir > 0)!;
  const aim=zoneLandmark(play);
  const center=aim==='center', gap=aim.endsWith(' A gap');
  const landmark = {
    x: center ? core.C.at.x : gap ? (core.C.at.x+guard.at.x)/2 : guard.at.x+dir*.45,
    y: (center ? core.C.at.y : guard.at.y)-.35,
  };
  // Align the exchange to the back's track while preserving the existing
  // possession clock and common pocket used by the 2D and 3D renderers.
  const give = { x: QB.at.x - dir * (center ? .35 : gap ? .24 : .15), y: QB.at.y - 0.3 };
  const take = { x: give.x + dir * 0.35, y: give.y + 0.95 };
  tracks[QB.id] = [{ t: 0, at: QB.at }, { t: receive, at: QB.at }, { t: mesh, at: give }];
  tracks[RB.id] = [
    { t: 0, at: RB.at },
    { t: mesh, at: { x: give.x - dir * 0.85, y: give.y + 0.8 } },
    { t: handoff, at: take },
    { t: finish, at: landmark },
  ];
  jobs[QB.id] = { title: 'Give to RB', detail: GIVE.rule };
  jobs[RB.id] = {
    title: 'Press '+(center || gap ? aim : side+' guard'),
    detail: 'Meet the QB, take the handoff and press the '+aim+'. '+
      (zoneLock(play) ? 'WILL is unblocked. Cut away from his leverage.' : 'Read the blocks before choosing a cut.'),
  };
  for (const b of run.blocks) {
    const target = b.target ?? b.climbTo;
    if (!target) continue;
    const player = core[b.blocker];
    const defender = play.defense!.defenders.find(d => d.role === target)!;
    const partner = b.rule === 'combo' && run.blocks.find(p => p !== b && p.target === target);
    const xOffset = partner ? Math.sign(player.at.x - core[partner.blocker].at.x) * 0.5 : 0;
    const contact = { x: defender.at.x + xOffset, y: defender.at.y - 0.85 };
    tracks[player.id] = [
      { t: 0, at: player.at },
      { t: step, at: { x: player.at.x + dir * (target==='DE-W' && zoneLock(play) ? -.24 : .24), y: player.at.y + 0.12 } },
      { t: b.target ? combo : finish, at: contact },
    ];
    const title = partner ? `Combo ${target} with ${partner.blocker}` : `${b.target ? 'Block' : 'Climb to'} ${target}`;
    const detail = partner && play.releases?.length ? `Hold ${target} with ${partner.blocker}. Review the climb with your coach.` :
      partner && b.climbTo ? `Work with ${partner.blocker} on ${target}. One blocker climbs to ${b.climbTo}. Confirm who releases.` : b.rationale;
    jobs[player.id] = { title, detail, target };
  }
  const cues: string[] = [];
  for (const pair of combos) {
    if (!pair.release) continue;
    const {playerId,partnerId,linebackerId} = pair.release;
    const down = pair.defender.role;
    const climber = pair.players.find(p=>p.id === playerId)!;
    const partner = pair.players.find(p=>p.id === partnerId)!;
    const lb = pair.linebackers.find(d=>d.id === linebackerId)!;
    tracks[playerId].push(...climbMarks(pair,playerId,lb));
    const dx=zoneDrift(play,pair.defender);
    const overtake=dx*(partner.at.x-climber.at.x)>0;
    const trigger=down==='DT-S' ? 'DT-S widens' : 'NT slants toward the ball';
    const cue = overtake
      ? `${trigger}. ${partner.role} takes control with both hands. Only then does ${climber.role} climb to ${lb.role}.`
      : `${partner.role} stays on ${down}. Once secured, ${climber.role} climbs to ${lb.role}.`;
    cues.push(cue);
    jobs[playerId] = { target:down, secondTarget:lb.role,
      title:`Combo ${down} with ${partner.role} → ${lb.role}`, detail:cue };
    jobs[partnerId] = { target:down,
      title:`Hold ${down} · ${climber.role} to ${lb.role}`, detail:cue };
    if(zoneMovement(play)) {
      jobs[playerId].replacementRoleId=partner.role;
      jobs[playerId].replacementPlayerId=partner.id;
      jobs[partnerId].replacementRoleId=climber.role;
      jobs[partnerId].replacementPlayerId=climber.id;
    }
  }
  const events: Checkpoint[] = [
    { t: 0, label: 'Snap', detail: 'Watch the center snap to the QB in shotgun.' },
    { t: step, label: 'First step', detail: `Track the assigned linemen’s first step to the ${side}.` },
    { t: receive, label: 'QB catch', detail: 'The QB secures the snap before turning to the RB.' },
    { t: mesh, label: 'Mesh', detail: 'The RB crosses the QB’s face. The QB still has the ball.' },
    { t: combo, label: 'Combo', detail: cues.length ? 'Secure the down defender together. Read the linebacker before releasing.' : 'Find the double teams. Identify the linebacker and decide who climbs.' },
    ...(cues.length ? [{ t: CLIMB_START, label: 'Climb', detail: cues.join(' ') }] : []),
    { t: handoff, label: 'Handoff', detail: 'The RB takes the ball from the QB.' },
    { t: times('runner-press'), label: 'Press', detail: `Follow the RB toward the ${aim}.` },
    { t: finish, label: 'Landmark', detail: 'Stop at the landmark. The runner’s cut depends on how the blocks develop.' },
  ];
  return {
    tracks, events,
    exchange(t, p, headings) {
      // Open toward the exchange, then follow the back. Facing along a backward
      // foot adjustment would turn the QB's shoulders away from the mesh.
      const turn = Math.max(0, Math.min(1, (t - receive) / (mesh - receive)));
      headings[QB.id] = angle(p[QB.id], p[RB.id]) * turn;
      if (t < 0) return { ball: { x: 0, y: 0 }, carrier: core.C.id };
      if (t < receive) return { ball: mix({ x: 0, y: 0 }, p[QB.id], t / receive) };
      if (t < handoff) return { ball: mix(p[QB.id], p[RB.id], Math.max(0, (t - mesh) / (handoff - mesh))), carrier: QB.id };
      return { ball: { ...p[RB.id] }, carrier: RB.id };
    },
  };
}

/** Resolve the review and movement together. The board, print card, quiz and both
 * renderers must agree on player IDs, combo partners and unsupported edits. */
function projectZone(play: PlayDocV4): { review: ZoneReview; run?: RunMotion } | undefined {
  if (play.concept?.id !== ZONE || play.concept.family !== 'run') return;
  const result = resolveRun(play);
  const jobs: ZoneReview['jobs'] = {};
  const openJobs: ZoneReview['openJobs'] = {};
  if (typeof result === 'string' || result.conflict) {
    const reason = typeof result === 'string' ? result : result.conflict!;
    const message = 'Run paused. ' + reason;
    const issues = typeof result === 'string' ? [] : result.issues;
    const warnings = typeof result === 'string' ? [] : result.warnings;
    for (const p of play.players) {
      if (isLineSlot(p.role) || p.role === 'QB' || p.role === 'RB') {
        openJobs[p.id] = { title: 'Review ' + p.role, detail: reason };
      }
    }
    return { review: {
      paused: true, jobs, openJobs, combos: [], pendingReleases: [],
      issues: [{ code: 'run.paused', message, playerIds: Object.keys(openJobs) }, ...issues],
      warnings: [message, ...warnings],
    } };
  }
  const run = buildRun(play, result, jobs);
  const { issues, warnings } = result;
  for (const issue of issues) {
    if (issue.code !== 'run.unresolved-block') continue;
    for (const id of issue.playerIds) openJobs[id] = { title: 'Unresolved block', detail: issue.message };
  }
  return { review: { paused: false, issues, warnings, jobs, openJobs, combos: result.combos, pendingReleases: result.pendingReleases }, run };
}

/** No read or block from a different revision is carried into this review. */
export const zoneReview = (play: PlayDocV4): ZoneReview | undefined => projectZone(play)?.review;

export function clearZoneRelease(play: PlayDocV4, defenderId?: string): PlayDocV4 {
  if (!play.releases?.length) return play;
  const {releases, ...rest} = play;
  const keep = releases.filter(r => defenderId !== undefined && r.defenderId !== defenderId);
  if (keep.length === releases.length) return play;
  return keep.length ? {...rest, releases:keep} : rest;
}

/** Set one complete instruction atomically. Never move another pair's choice. */
export function setZoneRelease(play: PlayDocV4, defenderId:string, playerId:string, linebackerId:string): PlayDocV4 {
  const pair = zoneReview(play)?.combos.find(c=>c.defender.id === defenderId);
  if (!pair || !canClimb(play,pair,playerId,linebackerId)) return play;
  if (pair.release?.playerId === playerId && pair.release.linebackerId === linebackerId) return play;
  const partnerId = pair.players.find(p=>p.id !== playerId)!.id;
  const keep = play.releases?.filter(r=>r.defenderId !== defenderId) ?? [];
  const next = {...play, releases:[...keep,{playerId,partnerId,defenderId,linebackerId}]};
  return zoneReview(next)?.paused ? play : next;
}

/** Both renderers sample this projection at the same cursor. Only the explicit versioned template
 * supplies inferred run movement. A free-form block or motion has no path and stays stationary. */
export function resolveRehearsal(play: PlayDocV4): Rehearsal {
  play = projectSlantPolicy(play);
  const timeline = slantTimeline(play,buildTimeline(play));
  const projection = projectZone(play);
  const zone = !!projection;
  const run = projection?.run;
  const jobs: Rehearsal['jobs'] = { ...projection?.review.jobs };
  const paths: Rehearsal['paths'] = {};
  const warnings = [...(projection?.review.warnings ?? [])];
  const protection = !zone ? protectionReview(play) : undefined;
  if (protection) {
    warnings.push(...protection.warnings);
    if (protection.valid) Object.assign(jobs, protection.jobs);
    else for (const a of play.assignments) {
      if (a.kind === 'protect') jobs[a.playerId] = { title: protection.title, detail: protection.warnings[0] };
    }
  }
  const name = (id: string) => {
    const player = play.players.find(p => p.id === id);
    return player?.label || player?.role || id;
  };
  for (const p of play.players) {
    // Only the validated exchange above can supply a QB give. Unlinked,
    // free-text read assignments cannot establish that any route still exists.
    if (jobs[p.id] || projection?.review.openJobs[p.id]) continue;
    const assigned = play.assignments.filter(a => a.playerId === p.id && a.kind !== 'read')
      .sort((a, b) => a.kind.localeCompare(b.kind) || describeAssignment(a).localeCompare(describeAssignment(b)));
    if (!assigned.length) continue;
    jobs[p.id] = { title: describeJob(play, assigned[0]), detail: assigned.map(a => describeJob(play, a)).join(' · ') };
  }
  if (run) {
    for (const [id, marks] of Object.entries(run.tracks)) {
      paths[id] = marks.map(m => ({ ...m.at })).filter((p, i, all) => !i || dist(p, all[i - 1]) > 0);
    }
  }
  const edge=run && perimeter(play);
  if(edge)Object.assign(jobs,edge.jobs);
  const pass=passPocket(play,timeline,protection);
  if(pass) Object.assign(jobs,pass.jobs);
  const idle = new Set(timeline.notAnimated.filter(a => !run?.tracks[a.playerId] && !pass?.jobs[a.playerId]).map(a => name(a.playerId)));
  if (idle.size) warnings.push(`No animation for these assignments: ${[...idle].join(', ')}.`);
  const events = run?.events ?? (pass ? [
    {t:0,label:'Snap',detail:'Start the protection and release the receivers.'},
    {t:.25,label:'Catch',detail:'Receive the shotgun snap.'},
    {t:pass.plant,label:'Plant',detail:pass.timing+'. Check the rush.'},
    {t:pass.decision,label:'Read',detail:'Choose a window. The QB keeps the ball for review.'},
  ] : [{ t: 0, label: 'Snap', detail: 'Start from the stored alignment. Only saved route paths move.' }]);
  for (const track of timeline.tracks) {
    paths[track.playerId] = track.path.map(p => ({ ...p }));
    let distance = 0;
    for (let i = 1; i < track.path.length - 1; i++) {
      const segment = dist(track.path[i - 1], track.path[i]);
      distance += segment;
      if (segment === 0 || distance === track.lengthYd) continue;
      const t = (track.startsAt ?? 0) + distance / NOMINAL_SPEED_YD_PER_S;
      const detail = `${name(track.playerId)} reaches route point ${i}.`;
      const same = events.find(e => Math.abs(e.t - t) < 1e-6);
      if (same) same.detail += ` ${detail}`;
      else events.push({ t, label: `${name(track.playerId)} break`, detail });
    }
  }
  events.sort((a, b) => a.t - b.t);
  const duration = Math.max(timeline.duration, events[events.length - 1].t);
  if (events[events.length - 1].t < duration) events.push({ t: duration, label: 'Finish', detail: 'All saved routes have reached their endpoints.' });
  const positions = (t: number) => {
    const result = positionsAt(timeline, t);
    for (const player of play.players) {
      const marks = run?.tracks[player.id];
      if (marks) result[player.id] = atMark(marks, t);
      else result[player.id] ??= { ...player.at };
    }
    if(pass) Object.assign(result,pass.positions(t));
    if(edge) Object.assign(result,edge.positions(t));
    return result;
  };
  return {
    pass, perimeter:edge, zone, duration, events, paths, jobs, warnings, routes: timeline.tracks,
    sample(cursor) {
      const t = Number.isFinite(cursor) ? Math.max(-1, Math.min(cursor, duration)) : 0;
      const now = positions(t);
      const headings: Record<string, number> = {};
      for (const id of Object.keys(now)) headings[id] = 0;
      if (t >= 0) {
        const ahead = positions(t + 0.01);
        for (const [id, path] of Object.entries(paths)) {
          const i = path.length - 1;
          if (dist(now[id], ahead[id]) > 0) headings[id] = angle(now[id], ahead[id]);
          else if (i > 0 && dist(now[id], path[i]) < 0.001) headings[id] = angle(path[i - 1], path[i]);
        }
      }
      if(edge) Object.assign(headings,edge.headings(t));
      return { positions: now, headings, ...run?.exchange(t, now, headings), ...pass?.possession(t,now) };
    },
  };
}
