import {filmChoice,kindFor,policyHolds,validPolicy} from './filmInstall';
import {projectFilmZone,zoneLock} from './filmZone';
import {projectSlantPolicy} from './slantPolicy';
// One pure review for every output. Only explicit, valid staff assignments may
// enter the rehearsal projection. The source drawing and its revision stay intact.
import { inspectPlayV4 } from './checksV4';
import { jurisdictionFindings, jurisdictionForPlay, type JurisdictionProfile, type PreSnap } from './jurisdiction';
import { fullLibrary } from './library';
import { installedRead } from './passInstall';
import type { PlayDocV4 } from './playDocumentV4';
import { hotAnswer } from './pressure';
import { isStaffVariation, reviewedNode, RULE_NODES, type NodeVerification } from './ruleNode';
import { RULE_PROFILES } from './rules';
import { resolveVariation, type StaffRulebook } from './staffRulebook';
import { terminologyFor } from './terminology';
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
  return staff?.teamId === play.teamId && staff.jurisdictionId === jurisdiction.id &&
    play.ruleProfileId === jurisdiction.id && jurisdictionForPlay(play).season === jurisdiction.season ? staff : undefined;
}

function validOverrides(play: PlayDocV4) {
  const local = play.staffOverrides;
  return local === undefined || !!local && local.teamId === play.teamId && local.jurisdictionId === play.ruleProfileId &&
    !!local.choices && typeof local.choices === 'object' && !Array.isArray(local.choices) &&
    Object.entries(local.choices).every(([id, choice]) => isStaffVariation(id, choice));
}

/** Only an explicit edit writes this document. A stored release remains more
 * specific than any scheme convention. Removing an override restores inheritance. */
export function setPlayVariation(play: PlayDocV4, nodeId: string, variationId?: string): PlayDocV4 {
  if (!RULE_NODES[nodeId]?.decisionPoint || (variationId !== undefined && !isStaffVariation(nodeId, variationId))) return play;
  const choices = validOverrides(play) ? { ...play.staffOverrides?.choices } : {};
  if (choices[nodeId] === variationId && validOverrides(play)) return play;
  if (variationId === undefined) delete choices[nodeId];
  else choices[nodeId] = variationId;
  const next = { ...play };
  delete next.hot;
  if (Object.keys(choices).length) next.staffOverrides = { teamId: play.teamId, jurisdictionId: play.ruleProfileId, choices };
  else delete next.staffOverrides;
  return next;
}

function choiceFor(play: PlayDocV4, staff: StaffRulebook | undefined, nodeId: string) {
  const node = RULE_NODES[nodeId];
  if (!node || !node.appliesTo.levels.includes(play.level) || !validOverrides(play)) return;
  const profiles = node.appliesTo.jurisdictions;
  if (profiles !== 'any' && !profiles.includes(play.ruleProfileId)) return;
  return resolveVariation(node, staff, play.staffOverrides?.choices[nodeId]);
}

/** Stored per-play releases outrank staff choices. Recheck spacing and conflicts
 * after each proposed release. A stale convention never rewrites a stored one. */
export function resolveStaffPlay(play: PlayDocV4, staff?: StaffRulebook, jurisdiction = jurisdictionForPlay(play)): PlayDocV4 {
  if(play.installPolicy!==undefined && !validPolicy(play.installPolicy,kindFor(play))){
    const drawing={...play};
    delete drawing.installPolicy;
    return drawing;
  }
  const rb = scopedStaff(play, jurisdiction, staff);
  if (!validOverrides(play) || jurisdiction.id !== play.ruleProfileId ||
      jurisdiction.playersPerSide !== 11 || jurisdiction.verification.status === 'insufficient') return play;
  const kind = kindFor(play);
  const policy = play.installPolicy ?? (kind && rb?.filmPolicies?.[kind]);
  if (policy && validPolicy(policy,kind)) {
    play = {...play,installPolicy:policy};
    if (kind==='slant-flat') return projectSlantPolicy(play);
    if (kind==='inside-zone') play = projectFilmZone(play);
  }
  if (play.concept?.id !== 'inside-zone@1') return play;
  let projection = play;
  for (const combo of zoneReview(play)?.combos ?? []) {
    if (combo.release) continue;
    const options = climbChoices(play, combo);
    if (!options) continue;
    const selected = choiceFor(play, rb, options.nodeId);
    const choice = options.choices.find(c => c.id === selected?.id);
    if (choice) projection = setZoneRelease(projection, combo.defender.id, choice.playerId, choice.linebackerId);
  }
  return projection;
}

function choiceFields(play: PlayDocV4, ctx: InstallContext, nodeId: string, choices: { id: string; label: string }[] = RULE_NODES[nodeId].decisionPoint!.variations) {
  // Gate buttons create team conventions. A per-play choice must not silently
  // replace an Ask each time preference or get ignored behind an override.
  const prior = ctx.staff?.decisions[nodeId];
  if (play.staffOverrides?.choices[nodeId] || (prior && 'askEveryTime' in prior)) {
    return {
      nodeId, question: RULE_NODES[nodeId].decisionPoint!.question +
        ' Choose Staff Rulebook → Team calls and play exceptions → This play only. For a shared example, edit a copy first.',
    };
  }
  return {
    teamId: play.teamId, jurisdictionId: ctx.jurisdiction.id, nodeId,
    options: choices.map(c => c.label), optionIds: choices.map(c => c.id),
    question: RULE_NODES[nodeId].decisionPoint!.question,
  };
}

function zoneFindings(play: PlayDocV4, review: ZoneReview, ctx: InstallContext, nodes: NodeVerification[]) {
  const findings: GateFinding[] = [];
  const { staff } = ctx;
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
    const options = climbChoices(play, pair);
    if (options) {
      const node = RULE_NODES[options.nodeId];
      nodes.push(node.verification);
      if (pair.release) {
        const chosen = options.choices.find(c => c.playerId === pair.release!.playerId && c.linebackerId === pair.release!.linebackerId);
        const variation = node.decisionPoint?.variations.find(v => v.id === chosen?.id);
        if (variation) nodes.push(variation.verification);
      }
    }
    if (pair.release) continue;
    const defenderIds = [pair.defender.id];
    for (const choice of options?.choices ?? []) {
      pending.add(choice.linebackerId);
      if (!defenderIds.includes(choice.linebackerId)) defenderIds.push(choice.linebackerId);
    }
    findings.push({
      gate: 'G-climb-unassigned', pauses: allOutputs(), defenderIds,
      playerIds: pair.players.map(p => p.id),
      message: 'No climber assigned off ' + pair.defender.role + '.',
      ...(options?.choices.length ? choiceFields(play, ctx, options.nodeId, options.choices)
        : { question: 'Which partner releases? Check the front and assign a valid climb.' }),
    });
  }
  for (const defender of play.defense!.defenders) {
    if (Math.abs(defender.at.x) >= 7 || defender.at.y > 7 || accounted.has(defender.role) || pending.has(defender.id)) continue;
    if (defender.role==='WILL' && zoneLock(play)) continue;
    const edge = defender.role === 'DE-W' && play.assignments.some(a => a.kind === 'run-track' && a.track.side === 'strong');
    if (edge) {
      const node = RULE_NODES['inside-zone-edge@1'];
      const choice = choiceFor(play, staff, node.id);
      nodes.push(node.verification);
      if (filmChoice(play,'iz_backside_end_rule')==='unblocked_by_design') continue;
      if (choice?.id === 'unblocked-by-design') {
        nodes.push(choice.verification);
        continue;
      }
    }
    findings.push({
      gate: 'G-unowned-defender', pauses: allOutputs(), defenderIds: [defender.id], playerIds: [],
      message: defender.role + ' has no assigned blocker or read.',
      ...(edge ? choiceFields(play, ctx, 'inside-zone-edge@1')
        : { question: 'Who accounts for ' + defender.role + ' on this front?' }),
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
    const selected = choiceFor(play, ctx.staff, node.id);
    nodes.push(node.verification);
    if (selected) nodes.push(selected.verification);
    if (selected?.id !== 'corner') {
      const different = selected?.id === 'linebacker';
      const prior = ctx.staff?.decisions[node.id];
      const stale = prior && 'variationId' in prior && !isStaffVariation(node.id, prior.variationId);
      findings.push({
        gate: 'G-variation-undecided', playerIds,
        pauses: different || stale ? allOutputs() : ['player-check', 'wristband', 'belt-card'],
        message: different ? 'The installed read uses CB-S. The linebacker variation needs a different install.'
          : 'Confirm the Cover 2 key before teaching Slant Flat.',
        ...choiceFields(play, ctx, node.id, node.decisionPoint!.variations.filter(v => v.id !== selected?.id)),
      });
    }
  }
  return findings;
}

export function installCheck(play: PlayDocV4, ctx: InstallContext = { jurisdiction: jurisdictionForPlay(play) }): InstallCheck {
  // Use the frozen registry. A caller-supplied copy cannot weaken the active rule profile.
  const jurisdiction = jurisdictionForPlay(play);
  const staff = scopedStaff(play, jurisdiction, ctx.staff);
  const resolved = resolveStaffPlay(play, staff, jurisdiction);
  const findings = jurisdictionFindings(resolved, jurisdiction, ctx.timeline);
  if(play.installPolicy!==undefined && !validPolicy(play.installPolicy,kindFor(play))){
    findings.push({
      gate:'G-variation-undecided',pauses:allOutputs(),playerIds:play.players.map(p=>p.id),
      message:'Coach Choice Needed · The saved coaching choices do not match the current play.',
      question:'Restore a matching version or clear the play choices and review this drawing.',
    });
  }
  if (resolved.installPolicy && validPolicy(resolved.installPolicy,kindFor(resolved))) {
    for (const {rule,reason} of policyHolds(resolved.installPolicy)) {
      findings.push({gate:'G-variation-undecided', ruleLocator:rule.key, pauses:rule.roles.includes('QB')?['player-check']:[],
        playerIds:play.players.filter(p=>rule.roles.includes(p.role)).map(p=>p.id),
        defenderIds:play.defense?.defenders.filter(p=>rule.roles.includes(p.role)).map(p=>p.id),
        message:'Coach Choice Needed · '+rule.label, question:reason});
    }
  }
  // A legitimate nickname can collide with an unchanged role in a new formation.
  // Check each unit independently, using the same names the sheet displays.
  if (staff?.seasons[jurisdiction.season]) {
    for (const side of ['offense', 'defense'] as const) {
      const terms = terminologyFor(staff, jurisdiction.season, side);
      const names = new Map<string, { id: string; role: string }>();
      for (const player of side === 'offense' ? play.players : play.defense?.defenders ?? []) {
        const label = (terms[player.role] ?? player.role).normalize('NFKC').trim().toLowerCase();
        const other = names.get(label);
        if (other && other.role !== player.role) {
          const ids = [other.id, player.id];
          findings.push({
            gate: 'G-variation-undecided', playerIds: side === 'offense' ? ids : [],
            ...(side === 'defense' && { defenderIds: ids }), pauses: ['player-check', 'print', 'wristband', 'belt-card'],
            message: other.role + ' and ' + player.role + ' use the same ' + side + ' name.',
            question: 'Can you give each role a distinct term in Staff Rulebook?',
          });
        }
        names.set(label, player);
      }
    }
  }
  if (ctx.jurisdiction.id !== jurisdiction.id || ctx.jurisdiction.season !== jurisdiction.season) {
    findings.push({
      gate: 'G-jurisdiction', ruleLocator: 'profile-mismatch', playerIds: [], pauses: allOutputs(),
      message: 'The drawing and competition use different rule or field profiles.',
      question: 'Which competition should this drawing use?',
    });
  }
  if (!validOverrides(play)) {
    findings.push({
      gate: 'G-variation-undecided', playerIds: [], pauses: allOutputs(),
      message: 'A local install choice belongs to another team, season or rule version.',
      question: 'Can you clear the stale choice and confirm the call?',
    });
  }
  const motion = play.assignments.filter(a => a.kind === 'motion');
  if (motion.length || ctx.timeline?.moves.length) {
    findings.push({
      gate: 'G-variation-undecided', playerIds: [...new Set([...motion.map(a => a.playerId),
        ...(ctx.timeline?.moves.map(m => m.playerId) ?? [])])], pauses: ['3d', 'player-check', 'wristband', 'belt-card'],
      message: 'Motion is checked at the snap. A full movement path is not installed.',
      question: 'Can you draw and rehearse the final formation separately?',
    });
  }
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
