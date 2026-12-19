import { fiveStudyNames } from './fiveStudy';
import {isCustomRun} from './customRunIdentity';
import {gapKind} from './gapIdentity';
// Read the current drawing, including a saved revision opened without any editor
// events. Free text is never evidence that a route, coverage or assignment exists.
import type { PlayFinding } from './checksV4';
import { PASS_CONCEPTS } from './content/concepts.pass';
import { motionIssues } from './preSnapPath';
import { installedRead } from './passInstall';
import { passFrontIssue } from './passFront';
import { alignDefense } from './defense';
import { slotsFor, strengthOf } from './formations';
import { FIELD_PROFILES, formationOf, LIMITS, type AssignmentV4, type PlayDocV4, type PlayPlayerV4 } from './playDocumentV4';
import { describeAssignment, flipPlay, ROUTE_LIBRARY_VERSION, templatePoints } from './playEditsV4';
import { ROUTES } from './routes';
import type { ReadStep } from './types';

type Route = Extract<AssignmentV4, {kind: 'route'}>;
type Option = { id: string; role: string; name: string; side: string; step: ReadStep };
export type Quarterback = {
  kind: 'none' | 'review' | 'smash' | 'coach' | 'install';
  title?: string;
  reason: string;
  lines: string[];
  options: Option[];
  orderedIds: string[];
};
const EMPTY: Quarterback = { kind: 'none', reason: '', lines: [], options: [], orderedIds: [] };

function knownShape(a: Route) {
  const t = a.template;
  if (!t || !Object.prototype.hasOwnProperty.call(ROUTES, t.routeId) || t.interpretation !== ROUTE_LIBRARY_VERSION) return false;
  const shape = templatePoints(t.routeId, t.side, t.depth);
  return a.points.length === shape.length && a.points.every((p, i) => p.x === shape[i].x && p.y === shape[i].y);
}

// Detect stale steps on reopening, even if an old writer copied a prior read.
// Normalize the mirror and use ordered tuples, since Firestore may reorder map
// keys. This checksum detects editing mistakes, never identity or authorization.
export function drawingKey(play: PlayDocV4) {
  const p = play.formation.strength === 'left' ? flipPlay(play) : play;
  const rows = (data: unknown[][]) => data.map(row => JSON.stringify(row)).sort();
  const data = JSON.stringify([
    p.fieldProfileId, p.ruleProfileId, p.formation.personnel, p.ball.hash, p.concept?.id, p.concept?.family,
    rows(p.players.map(a => [a.id, a.role, a.onLine, a.at.x, a.at.y, ...(a.jerseyNumber === undefined ? [] : [a.jerseyNumber])])),
    p.defense?.coverageId, p.defense?.frontId,
    ...(p.defense?.packageId ? [['defensive-call',p.defense.packageId]] : []),
    ...(p.reaction ? [['reaction',p.reaction.kind,p.reaction.moverId,p.reaction.defenderId,p.reaction.partnerId]] : []),
    rows((p.defense?.defenders ?? []).map(d => [d.id, d.role, d.deep, d.at.x, d.at.y])),
    rows(p.assignments.filter(a => a.kind !== 'read').map(a => {
      if (a.kind === 'route') return [a.playerId, a.kind, a.template?.routeId, a.template?.side, a.template?.depth,
        a.template?.interpretation, a.points.map(point => [point.x, point.y])];
      if (a.kind === 'motion' && a.timing) return [a.playerId, a.kind, a.motion, a.endsAtPlayerId,
        a.timing.startsAt, a.timing.endsAt, a.timing.inMotionAtSnap, a.timing.forwardAtSnap,
        ...(a.path ? [a.path.map(point => [point.x, point.y])] : [])];
      return [a.playerId, a.kind, 'rule' in a ? a.rule : null];
    })),
    ...(p.staffOverrides ? [[p.staffOverrides.teamId, p.staffOverrides.jurisdictionId,
      Object.keys(p.staffOverrides.choices).sort().map(key => [key, p.staffOverrides!.choices[key]])]] : []),
    ...(p.installPolicy ? [[p.installPolicy.kind,...Object.keys(p.installPolicy.install_options).sort()
      .map(k=>[k,p.installPolicy!.install_options[k].selected])]] : []),
    // Keep the original key byte-for-byte for old cards with no staff calls.
    ...(p.install || p.protection || p.defense?.rotation || p.defense?.pressureIds?.length ? [[
      p.install?.id, p.install?.version, p.protection?.kind, p.protection?.side, p.protection?.pointId,
      p.defense?.rotation, [...(p.defense?.pressureIds ?? [])].sort(),
    ]] : []),
  ]);
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < data.length; i++) {
    const n = data.charCodeAt(i);
    a = Math.imul(a ^ n, 16777619);
    b = Math.imul(b, 33) ^ n;
  }
  return 'v1-' + [a,b].map(n => (n >>> 0).toString(16).padStart(8, '0')).join('');
}

function target(player: PlayPlayerV4, route: Route, key: string, label?: string): Option {
  const side = player.at.x === 0 ? 'middle' : player.at.x < 0 ? 'left' : 'right';
  const name = describeAssignment(route);
  // Preserve step text for existing drafts. Display names come from the checked drawing.
  return { id: player.id, role: player.role, name: label ?? name, side,
    step: {focus: 'Target ' + player.id + ' · ' + key, text: player.role + ' · ' + name} };
}

function sameStep(a: ReadStep, b: ReadStep) {
  return a.focus === b.focus && a.text === b.text;
}

export function selectedSteps(options: Option[], ids: string[]): ReadStep[] | undefined {
  if (!ids.length || ids.length > LIMITS.readSteps || new Set(ids).size !== ids.length) return;
  const steps: ReadStep[] = [];
  for (const id of ids) {
    const option = options.find(o => o.id === id);
    if (!option || option.step.text.length > LIMITS.readChars) return;
    steps.push(option.step);
  }
  return steps;
}

export function evaluateQuarterback(play: PlayDocV4, checks: PlayFinding[]): Quarterback {
  const routes = play.assignments.filter((a): a is Route => a.kind === 'route');
  const legacy = play.assignments.some(a => a.kind === 'read');
  if (play.concept?.family === 'run' && (play.concept.id === 'inside-zone@1'||play.concept.id==='counter-gt@1'||gapKind(play)||isCustomRun(play))) return EMPTY;
  if (!routes.length && !play.read.length && !legacy && play.concept?.family !== 'pass') return EMPTY;
  const review = (reason: string, options: Option[] = []): Quarterback => ({ ...EMPTY, kind: 'review', reason, options });
  const frontProblem=passFrontIssue(play);
  if(frontProblem)return review(frontProblem);
  if (play.unresolved.length || play.assignments.some(a => a.kind === 'run-track')) {
    return review('Resolve the unmatched or mixed run and pass assignments first.');
  }
  if (play.players.filter(p => p.role === 'QB').length !== 1 || play.players.some(p =>
    play.assignments.filter(a => a.playerId === p.id && a.kind !== 'read' && a.kind !== 'motion').length > 1)) {
    return review('Check the quarterback and give each player one primary job.');
  }
  if (!routes.length) return review('No receiving routes remain. Assign routes before setting the progression.');
  const qb = play.players.find(p => p.role === 'QB');
  if (play.assignments.some(a => a.playerId === qb?.id && a.kind !== 'read')) {
    return review('The QB has another assignment. Remove that job before setting a passing progression.');
  }
  if (play.assignments.some(a => a.kind === 'read' && !play.players.some(p => p.role === 'QB' && p.id === a.playerId))) {
    return review('A separate player read needs review before setting a QB progression.');
  }
  const problem = checks.find(f => f.severity === 'error' || f.code === 'field.route-out-of-bounds' || f.code === 'rules.unknown-profile');
  if (problem) return review(problem.message);
  const movement = motionIssues(play)[0];
  if (movement) return review(movement.message);
  const options: Option[] = [];
  const key = drawingKey(play);
  const names = fiveStudyNames(play);
  for (const player of [...play.players].sort((a, b) => a.at.x - b.at.x)) {
    const route = routes.find(a => a.playerId === player.id);
    if (!route) continue;
    if (route.template && !knownShape(route)) return review(player.role + ' has an unverified route shape. Reapply the route or draw it by hand.');
    const choice = target(player, route, key, names?.get(player.id));
    if (choice.step.text.length > LIMITS.readChars || route.points.every(p => !p.x && !p.y)) {
      return review('Check the route points for ' + player.role + ' before setting the progression.');
    }
    options.push(choice);
  }
  if (options.length !== routes.length) return review('Check the players assigned to these routes.');
  const ordered = play.read.map(step => options.find(o => sameStep(o.step, step)));
  const unique = new Set(ordered.map(o => o?.id));
  if (ordered.length && ordered.every(o => !!o) && unique.size === ordered.length && !legacy) {
    return { kind: 'coach', reason: 'Coach-selected order. Confirm the coverage and the throwing window after the snap.',
      lines: ordered.map(o => o.role + ' · ' + o.name + ' · ' + o.side), options, orderedIds: ordered.map(o => o.id) };
  }

  if (play.read.some(step => step.focus.startsWith('Target ')))
    return review('The saved receiver order belongs to a different drawing. Confirm a new order.', options);
  if (play.assignments.some(a => a.kind === 'motion'))
    return review('Motion changes the release. Confirm the receiver order at the snap.', options);
  const example = !legacy && installedRead(play);
  if (example) return { ...example, kind: 'install', options, orderedIds: [] };
  if (play.install) return review('The saved concept does not fit the current routes or look. Check the drawing or set the progression.', options);
  if (play.defense?.rotation || play.defense?.pressureIds?.length || play.protection)
    return review('Set a progression for this call or apply a passing concept.', options);

  // Match only the supported two-sided version of Smash, at its installed depths.
  // Looking for two routes by name would also accept swapped jobs or a bad stem.
  const smash = PASS_CONCEPTS.find(c => c.id === 'smash')!;
  if (play.concept?.id !== smash.id || play.concept.family !== 'pass' || legacy) {
    return review('No verified read for these assignments. Choose the receiver order for this drawing.', options);
  }
  const formation = formationOf(play);
  const slots = slotsFor(formation);
  const changed: string[] = [];
  for (const job of smash.assignments) {
    const position = slots.get(job.slot);
    if (!position) return review('Missing ' + job.slot + '. This formation cannot run the full two-sided template.', options);
    const player = play.players[formation.players.indexOf(position)];
    const actual = play.assignments.find(a => a.playerId === player.id && a.kind === job.kind);
    if (job.kind === 'route') {
      const t = actual?.kind === 'route' ? actual.template : undefined;
      if (!t || t.routeId !== job.route || t.side !== (player.at.x < 0 ? 'left' : 'right') ||
        (t.depth ?? ROUTES[job.route].defaultDepth) !== (job.depth ?? ROUTES[job.route].defaultDepth)) changed.push(player.role);
    } else if (actual?.kind !== 'protect' || actual.rule !== 'unspecified') changed.push(player.role);
  }
  if (changed.length) return review('Changed jobs · ' + changed.join(', ') + '. Set a new progression for these assignments.', options);
  if (strengthOf(formation) !== play.formation.strength || routes.length !== 4 || play.assignments.length !== smash.assignments.length ||
    play.read.length !== smash.read.length || !smash.read.every((s,i) => sameStep(s,play.read[i]))) {
    return review('The original progression no longer matches this play. Review the current assignments.', options);
  }
  if (play.defense) {
    const look = play.defense.defenders;
    const matches = play.defense.coverageId === 'cover-2' && look.length === 11 &&
      alignDefense('cover-2', formation, FIELD_PROFILES[play.fieldProfileId], play.ball.hash).every(d => look.some(s => s.role === d.role && s.at.x === d.at.x && s.at.y === d.at.y && s.deep === d.deep));
    if (!matches) return review('This look differs from the Cover 2 example. Set the progression for the defense shown.', options);
  }
  const [x,h] = options.filter(o => o.side === 'left');
  const [y,z] = options.filter(o => o.side === 'right');
  if (!x || !h || !z || !y) return review('Check the two receiver pairs.', options);
  return { kind: 'smash', options, orderedIds: [],
    reason: 'Cover 2 example · Confirm the flat defender and safety after the snap.',
    lines: [
      'Left ' + x.role + ' / ' + h.role + ' · Right ' + z.role + ' / ' + y.role + ' · outside / inside.',
      'If the flat defender sits on the hitch, check the corner before the safety closes.',
      'If the defender sinks, check the hitch underneath. If both are covered, follow the team’s outlet rule.',
    ] };
}
