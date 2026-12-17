// One pure review for every output. Only explicit, valid staff assignments may
// enter the rehearsal projection. The source drawing and its revision stay intact.
import { inspectPlayV4 } from './checksV4';
import { jurisdictionFindings, jurisdictionForPlay, type JurisdictionProfile, type PreSnap } from './jurisdiction';
import { fullLibrary } from './library';
import { installedRead } from './passInstall';
import type { PlayDocV4 } from './playDocumentV4';
import { hotAnswer } from './pressure';
import { reviewedNode, RULE_NODES, type NodeVerification } from './ruleNode';
import { RULE_PROFILES } from './rules';
import { resolveVariation, type StaffRulebook } from './staffRulebook';
import type { Verification } from './types';
import { weakestStatus } from './verification';
import { canClimb, type ZoneCombo } from './zoneCalls';
import { setZoneRelease, zoneReview, type ZoneReview } from './zoneRehearsal';

import type { GateFinding, Output } from './gateTypes';
export type { GateId, GateFinding, Output } from './gateTypes';
export type InstallCheck = { playId: string; revision: number; findings: GateFinding[]; weakest: ReturnType<typeof weakestStatus> };

export type InstallContext = {
  jurisdiction: JurisdictionProfile;
  staff?: StaffRulebook;
  timeline?: PreSnap;
  /** The V4 document keeps its storage ID outside the payload. */
  playId?: string;
};

const allOutputs = (): GateFinding['pauses'] => ['3d', 'player-check', 'wristband', 'belt-card', 'print'];
export function isPaused(check: InstallCheck, output: Output): boolean {
  return output !== '2d' && (check.weakest === 'rejected' || check.findings.some(f => f.pauses.includes(output)));
}

const draft: Verification = { status: 'draft', sources: [], note: 'No reviewed source for this assignment.' };

function statusFor(play: PlayDocV4, jurisdiction: JurisdictionProfile, nodes: NodeVerification[]) {
  const library = fullLibrary();
  const status = (items: { id: string; verification: Verification }[], id?: string) =>
    items.find(i => i.id === id)?.verification ?? draft;
  const parts = [
    status(library.formations, play.formation.sourceId),
    status(library.concepts, play.concept?.id),
    RULE_PROFILES[play.ruleProfileId]?.verification ?? draft,
  ];
  const defense = play.defense;
  if (defense) {
    parts.push(status(library.fronts, defense.frontId));
    for (const id of new Set([defense.coverageId, defense.rotation ?? defense.coverageId])) {
      parts.push(status(library.coverages, id));
      const matchups = library.matchups.filter(m => m.concept === play.concept?.id && m.beats === id);
      parts.push(...(matchups.length ? matchups.map(m => m.verification) : [draft]));
    }
  }
  const base = weakestStatus(parts);
  if (base === 'rejected' || base === 'draft') return base;
  const references = [jurisdiction.verification, ...nodes];
  if (references.some(v => !reviewedNode(v))) return 'draft';
  return references.some(v => v.status === 'coach_reviewed') ? 'approved' : base;
}

// These stable IDs belong only to the fully validated Doubles strong-run template.
// p4 changes from RG to LG on a mirror. The staff choice still means playside guard.
function climbChoices(play: PlayDocV4, combo: ZoneCombo) {
  const track = play.assignments.find(a => a.kind === 'run-track');
  if (track?.kind !== 'run-track' || track.track.side !== 'strong') return;
  const dt = combo.defender.role === 'DT-S';
  if (!dt && combo.defender.role !== 'NT') return;
  const nodeId = dt ? 'inside-zone-strong-dt@1' : 'inside-zone-strong-nt@1';
  const ids = dt ? ['p3', 'p4'] : ['p1', 'p2'];
  const target = combo.linebackers.find(d => d.role === (dt ? 'MIKE' : 'WILL'));
  const choices = RULE_NODES[nodeId].decisionPoint!.variations.flatMap(({id}, i) => {
    const p = combo.players.find(player => player.id === ids[i]);
    if (!p || !target || !canClimb(play, combo, p.id, target.id)) return [];
    return [{ id, playerId: p.id, linebackerId: target.id, label: p.role + ' to ' + target.role }];
  });
  return { nodeId, choices };
}

function scopedStaff(play: PlayDocV4, jurisdiction: JurisdictionProfile, staff?: StaffRulebook) {
  return staff?.teamId === play.teamId && staff.jurisdictionId === jurisdiction.id ? staff : undefined;
}

/** Stored per-play releases outrank staff choices. Recheck spacing and conflicts
 * after each proposed release. A stale convention never rewrites a stored one. */
export function resolveStaffPlay(play: PlayDocV4, staff?: StaffRulebook, jurisdiction = jurisdictionForPlay(play)): PlayDocV4 {
  const rb = scopedStaff(play, jurisdiction, staff);
  if (!rb || play.concept?.id !== 'inside-zone@1') return play;
  let projection = play;
  for (const combo of zoneReview(play)?.combos ?? []) {
    if (combo.release) continue;
    const options = climbChoices(play, combo);
    if (!options) continue;
    const selected = resolveVariation(RULE_NODES[options.nodeId], rb);
    const choice = options.choices.find(c => c.id === selected?.id);
    if (choice) projection = setZoneRelease(projection, combo.defender.id, choice.playerId, choice.linebackerId);
  }
  return projection;
}

function choiceFields(play: PlayDocV4, jurisdiction: JurisdictionProfile, nodeId: string, choices: { id: string; label: string }[] = RULE_NODES[nodeId].decisionPoint!.variations) {
  return {
    teamId: play.teamId, jurisdictionId: jurisdiction.id, nodeId,
    options: choices.map(c => c.label), optionIds: choices.map(c => c.id),
    question: RULE_NODES[nodeId].decisionPoint!.question,
  };
}

function zoneFindings(play: PlayDocV4, review: ZoneReview, ctx: InstallContext, nodes: NodeVerification[]) {
  const findings: GateFinding[] = [];
  const { staff, jurisdiction } = ctx;
  nodes.push(RULE_NODES['inside-zone-give@1'].verification, RULE_NODES['inside-zone-blocking@1'].verification);
  if (review.paused) {
    findings.push({
      gate: play.releases?.length ? 'G-climb-unassigned' : 'G-unowned-defender',
      message: review.issues[0].message, question: 'Can you restore the original front and assignments?',
      playerIds: Object.keys(review.openJobs), pauses: allOutputs(),
    });
    return findings;
  }
  const jobs = Object.values(review.jobs);
  const accounted = new Set(jobs.flatMap(job => [job.target, job.secondTarget]));
  const pending = new Set<string>();
  for (const pair of review.combos) {
    if (pair.release) continue;
    const options = climbChoices(play, pair);
    const defenderIds = [pair.defender.id];
    for (const choice of options?.choices ?? []) {
      pending.add(choice.linebackerId);
      if (!defenderIds.includes(choice.linebackerId)) defenderIds.push(choice.linebackerId);
    }
    findings.push({
      gate: 'G-climb-unassigned', pauses: allOutputs(), defenderIds,
      playerIds: pair.players.map(p => p.id),
      message: 'No climber assigned off ' + pair.defender.role + '.',
      question: 'Which partner releases? Check the front and assign a valid climb.',
      ...(options?.choices.length ? choiceFields(play, jurisdiction, options.nodeId, options.choices) : {}),
    });
  }
  for (const defender of play.defense!.defenders) {
    if (Math.abs(defender.at.x) >= 7 || defender.at.y > 7 || accounted.has(defender.role) || pending.has(defender.id)) continue;
    const edge = defender.role === 'DE-W' && play.assignments.some(a => a.kind === 'run-track' && a.track.side === 'strong');
    if (edge) {
      const node = RULE_NODES['inside-zone-edge@1'];
      const choice = resolveVariation(node, staff);
      nodes.push(node.verification);
      if (choice?.id === 'unblocked-by-design') {
        nodes.push(choice.verification);
        continue;
      }
    }
    findings.push({
      gate: 'G-unowned-defender', pauses: allOutputs(), defenderIds: [defender.id], playerIds: [],
      message: defender.role + ' has no assigned blocker or read.',
      question: 'Who accounts for ' + defender.role + ' on this front?',
      ...(edge ? choiceFields(play, jurisdiction, 'inside-zone-edge@1') : {}),
    });
  }
  for (const issue of review.issues.filter(i => i.code === 'run.unresolved-block')) {
    findings.push({
      gate: 'G-unowned-defender', pauses: allOutputs(), playerIds: issue.playerIds,
      message: issue.message, question: 'Who protects the gap on this front?',
    });
  }
  return findings;
}

function passFindings(play: PlayDocV4, ctx: InstallContext, nodes: NodeVerification[]): GateFinding[] {
  const findings: GateFinding[] = [];
  const { qb, protection } = inspectPlayV4(play);
  const playerIds = play.players.filter(p => p.role === 'QB').map(p => p.id);
  const defense = play.defense;
  // On passes count the front and declared pressure. A hook defender in the box
  // has a coverage job and is not an extra free rusher.
  if (defense) {
    const hot = hotAnswer(play, qb) ? play.hot?.defenderId : undefined;
    const free = protection?.valid ? protection.freeIds : defense.defenders
      .filter(d => ['DE-S', 'DE-W', 'DT-S', 'NT'].includes(d.role) || defense.pressureIds?.includes(d.id))
      .map(d => d.id);
    const defenderIds = free.filter(id => id !== hot);
    if (defenderIds.length || !protection?.valid) {
      const roles = defense.defenders.filter(d => defenderIds.includes(d.id)).map(d => d.role);
      findings.push({
        gate: 'G-unowned-defender', playerIds, defenderIds, pauses: allOutputs(),
        message: roles.length ? 'Check protection for ' + roles.join(', ') + '.' : 'Protection needs review.',
        question: 'Who blocks each rusher, or which free defender triggers the hot answer?',
      });
    }
  }
  if (qb.kind === 'review') {
    findings.push({
      gate: 'G-read-cleared', playerIds, pauses: ['player-check', 'wristband'],
      message: 'Confirm the read. ' + qb.reason, question: 'What is the receiver order for this drawing?',
    });
  }
  if (qb.kind !== 'install' || !play.install) return findings;
  const readNode = RULE_NODES[play.install.id + '@' + play.install.version];
  if (readNode) nodes.push(readNode.verification);
  if (play.install.id === 'slant-flat' && (defense?.rotation ?? defense?.coverageId) === 'cover-2') {
    const node = RULE_NODES['slant-flat-cover-2@1'];
    const selected = resolveVariation(node, ctx.staff);
    nodes.push(node.verification);
    if (selected) nodes.push(selected.verification);
    if (selected?.id !== 'corner') {
      const different = selected?.id === 'linebacker';
      findings.push({
        gate: 'G-variation-undecided', playerIds,
        pauses: different ? allOutputs() : ['player-check', 'wristband', 'belt-card'],
        message: different ? 'The installed read uses CB-S. The linebacker variation needs a different install.'
          : 'Confirm the Cover 2 key before teaching Slant Flat.',
        ...choiceFields(play, ctx.jurisdiction, node.id, node.decisionPoint!.variations.filter(v => v.id !== selected?.id)),
      });
    }
  }
  return findings;
}

export function installCheck(play: PlayDocV4, ctx: InstallContext = { jurisdiction: jurisdictionForPlay(play) }): InstallCheck {
  const { jurisdiction } = ctx;
  const staff = scopedStaff(play, jurisdiction, ctx.staff);
  const resolved = resolveStaffPlay(play, staff, jurisdiction);
  const findings = jurisdictionFindings(resolved, jurisdiction, ctx.timeline);
  const nodes: NodeVerification[] = [];
  const zone = zoneReview(resolved);
  if (zone) {
    findings.push(...zoneFindings(resolved, zone, { jurisdiction, staff }, nodes));
  } else if ((play.concept && play.concept.family !== 'pass') || play.unresolved.length ||
      play.assignments.some(a => a.kind === 'run-track' || a.kind === 'block')) {
    const combo = play.assignments.filter(a => a.kind === 'block' && a.rule === 'combo');
    findings.push({
      gate: combo.length ? 'G-climb-unassigned' : 'G-unowned-defender',
      playerIds: combo.map(a => a.playerId), pauses: allOutputs(),
      message: 'These assignments have no supported blocking plan.',
      question: 'Can you resolve the open jobs or choose an installed call for this front?',
    });
  } else if (play.concept?.family === 'pass' || play.install || play.protection ||
      play.assignments.some(a => a.kind === 'route' || a.kind === 'protect' || a.kind === 'read')) {
    findings.push(...passFindings(resolved, { jurisdiction, staff }, nodes));
  }
  return {
    playId: ctx.playId ?? play.concept?.id ?? play.name, revision: play.revision, findings,
    weakest: statusFor(resolved, jurisdiction, nodes),
  };
}

/** A free-text or stale progression is not a versioned source for a player answer. */
export function installedQuestionNodeId(play: PlayDocV4, staff?: StaffRulebook): string | undefined {
  if (isPaused(installCheck(play, { staff, jurisdiction: jurisdictionForPlay(play) }), 'player-check')) return;
  if (play.concept?.id === 'inside-zone@1' && play.concept.family === 'run') return 'inside-zone-give@1';
  if (!play.install || !installedRead(play) || play.defense?.pressureIds?.length || play.hot) return;
  const id = play.install.id + '@' + play.install.version;
  return RULE_NODES[id]?.kind === 'read' ? id : undefined;
}

export function installedBlockingNodeId(play: PlayDocV4, staff?: StaffRulebook): string | undefined {
  if (installedQuestionNodeId(play, staff) === 'inside-zone-give@1') return 'inside-zone-blocking@1';
}
