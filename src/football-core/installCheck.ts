import {customPassReview} from './customPass';
import {customRunProblem,isCustomRun} from './customRun';
import {gtRehearsal,isTreyGt} from './treyGt';
import {passFrontIssue} from './passFront';
import {gapKind,gapCalls,gapProblem} from './gapPlays';
import {isLiveFront,supportsFrontCoverage,alignPlayDefense} from './defense';
import {planReaction} from './reactionPlan';
import {motionIssues} from './preSnapPath';
import {FIELD_PROFILES} from './playDocumentV4';
import {defensiveCallIssue} from './callRules';
import {isPassRusher} from './passFront';
import {filmChoice,kindFor,policyHolds,validPolicy} from './filmInstall';
import {projectFilmZone,zoneInstallProjection,zoneLock,zoneMovement} from './filmZone';
import {projectSlantPolicy} from './slantPolicy';
// One pure review for every output. Only explicit, valid staff assignments may
// enter the rehearsal projection. The source drawing and its revision stay intact.
import { inspectPlayV4 } from './checksV4';
import { jurisdictionFindings, jurisdictionForPlay, type JurisdictionProfile, type PreSnap } from './jurisdiction';
import { fullLibrary } from './library';
import { installedRead } from './passInstall';
import type { PlayDocV4 } from './playDocumentV4';
import { fiveStudyNames, isFiveStudy } from './fiveStudy';
import { hotAnswer } from './pressure';
import { isStaffVariation, reviewedNode, RULE_NODES, type NodeVerification } from './ruleNode';
import { RULE_PROFILES } from './rules';
import type { StaffRulebook } from './staffRulebook';
import { choiceFor, scopedStaff, strongGive, teachingPolicyFor, validOverrides } from './teachingPolicy';
import { terminologyFor } from './terminology';
import type { Verification } from './types';
import { weakestStatus } from './verification';
import { canClimb, type ZoneCombo } from './zoneCalls';
import {passDecision} from './passDecision';
import { resolveRehearsal, setZoneRelease, zoneReview, type ZoneReview } from './zoneRehearsal';
import { usesZonePerimeter, zoneLookIssue } from './perimeter';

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

/** Stored per-play releases outrank staff choices. Recheck spacing and conflicts
 * after each proposed release. A stale convention never rewrites a stored one. */
export function resolveStaffPlay(play: PlayDocV4, staff?: StaffRulebook, jurisdiction = jurisdictionForPlay(play)): PlayDocV4 {
  if(play.installPolicy!==undefined && !validPolicy(play.installPolicy,kindFor(play))){
    const drawing={...play};
    delete drawing.installPolicy;
    return drawing;
  }
  // Film variations and weak-edge/climb defaults were authored against 4-3 Over.
  // Keep them in the book for the return switch, outside a different front's jobs.
  if(play.defense && (play.defense.frontId!=='43-over'||play.defense.packageId))return play;
  const rb = scopedStaff(play, jurisdiction, staff);
  if (!validOverrides(play) || jurisdiction.id !== play.ruleProfileId ||
      jurisdiction.playersPerSide !== 11 || jurisdiction.verification.status === 'insufficient') return play;
  const kind = kindFor(play);
  // GT and GF never substitute for each other, even when a staff default exists.
  if(isTreyGt(play))return play;
  const policy = play.installPolicy ?? (kind && rb?.filmPolicies?.[kind]);
  const stored = play.releases;
  if (policy && validPolicy(policy,kind)) {
    play = {...play,installPolicy:policy};
    if (kind==='slant-flat') return projectSlantPolicy(play);
    if (kind==='inside-zone') play = projectFilmZone(play);
  }
  if (play.concept?.id !== 'inside-zone@1') return play;
  let projection = play;
  for (const combo of zoneReview(play)?.combos ?? []) {
    const options = climbChoices(play, combo);
    if (!options) continue;
    // Keep the named exception visible on the editable sheet during a
    // conflict. Never replace a release the coach actually drew.
    if (combo.release && (!play.staffOverrides?.choices[options.nodeId] ||
        stored?.some(r => r.defenderId === combo.defender.id))) continue;
    const selected = choiceFor(play, rb, options.nodeId);
    const choice = options.choices.find(c => c.id === selected?.id);
    if (choice) projection = setZoneRelease(projection, combo.defender.id, choice.playerId, choice.linebackerId);
  }
  return projection;
}

// A shared corner-key convention names the actual underneath help for this look.
export function variationLabel(play:PlayDocV4,nodeId:string,choice:{id:string;label:string}){
  if(nodeId==='slant-flat-cover-2@1'&&choice.id==='corner'&&play.defense?.frontId==='nickel-425')
    return 'Read CB-S and check NICKEL inside';
  return choice.label;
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
    options: choices.map(c => variationLabel(play,nodeId,c)), optionIds: choices.map(c => c.id),
    question: RULE_NODES[nodeId].decisionPoint!.question,
  };
}

function zoneFindings(drawing: PlayDocV4, play: PlayDocV4, review: ZoneReview, ctx: InstallContext, nodes: NodeVerification[]) {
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
  // Alternate fronts have explicit staff fits. The staff example names the
  // unblocked threat(s) and climb owners in the front-specific review.
  if(play.defense?.packageId||(play.defense?.frontId!=='43-over'&&isLiveFront(play.defense?.frontId)))return findings;
  // A valid 4–3 line fit can survive a receiver edit that invalidates all
  // four outside assignments. Keep the drawing editable, but never offer
  // that shortened rep as the completed All-22 example.
  const perimeterIssue = usesZonePerimeter(play) && zoneLookIssue(play);
  if (perimeterIssue) {
    findings.push({
      gate: 'G-unowned-defender', pauses: allOutputs(),
      playerIds: play.players.filter(p => ['X', 'H', 'Y', 'Z'].includes(p.role)).map(p => p.id),
      message: 'Outside blocks need review. ' + perimeterIssue,
      question: 'Can you restore the receiver alignment for this run?',
    });
    return findings;
  }
  const jobs = Object.values(review.jobs);
  const accounted = new Set(jobs.flatMap(job => [job.target, job.secondTarget]));
  const pending = new Set<string>();
  const local = play.staffOverrides?.choices;
  // Inspect only the releases the coach drew, under the effective policy.
  // Using the resolved play here would mistake generated climbs for manual ones.
  const movement = zoneMovement(play);
  const conflicts = movement && drawing.releases?.length
    ? zoneInstallProjection({...drawing, installPolicy:play.installPolicy}).conflicts
    : [];
  const asks = (nodeId: string) => !local?.[nodeId] && !!staff?.decisions[nodeId] && 'askEveryTime' in staff.decisions[nodeId];
  const edgeId = 'inside-zone-edge@1';
  const noseId = 'inside-zone-strong-nt@1';
  // A backside lock removes the free end and the nose combination from
  // the projected jobs. Check explicit intent before those gates disappear.
  if (zoneLock(play)) {
    for (const nodeId of [edgeId, noseId]) {
      if (!local?.[nodeId] && !asks(nodeId)) continue;
      findings.push({
        gate: 'G-variation-undecided', ruleLocator: 'iz_backside_end_rule', nodeId, pauses: allOutputs(),
        playerIds: ['p1', 'p2'], defenderIds: play.defense!.defenders.filter(d => ['DE-W','NT','WILL'].includes(d.role)).map(d => d.id),
        message: 'The backside lock conflicts with ' + (nodeId === edgeId ? 'the DE-W call.' : 'the climb to WILL.'),
        question: 'Review Backside end and This play only in Staff Rulebook. Keep the lock or choose a compatible free-end call.',
      });
    }
  }
  for (const pair of review.combos) {
    const options = climbChoices(play, pair);
    if (options) {
      const node = RULE_NODES[options.nodeId];
      nodes.push(node.verification);
      const manual = conflicts.find(c => c.code === 'manual-vs-movement-climber' && c.defenderIds.includes(pair.defender.id));
      if (movement && (manual || local?.[node.id] || asks(node.id))) {
        const target = pair.defender.role === 'DT-S' ? 'MIKE' : 'WILL';
        findings.push({
          gate: 'G-variation-undecided', ruleLocator: 'iz_combo_climber_rule', nodeId: node.id, pauses: allOutputs(),
          playerIds: pair.players.map(p => p.id), defenderIds: [pair.defender.id, ...new Set(options.choices.map(c => c.linebackerId))],
          message: manual?.message ?? ('Movement cannot decide the climb to ' + target + ' while ' +
            (local?.[node.id] ? 'this play names a climber.' : 'Ask each time is on.')),
          question: manual
            ? 'Choose Name each climber to keep the saved call, or clear the climb off ' + pair.defender.role + ' before using movement.' +
              (asks(node.id) ? ' Ask each time is on.' : local?.[node.id] ? ' Review the play-only exception as well.' : '')
            : 'Choose Name each climber in Staff Rulebook, or review the ' + target + ' call before using movement.',
        });
      }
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
      if (strongGive(play) && !asks(node.id) && filmChoice(play,'iz_backside_end_rule')==='unblocked_by_design') continue;
      if (choice?.id === 'unblocked-by-design') {
        nodes.push(choice.verification);
        continue;
      }
    }
    findings.push({
      gate: 'G-unowned-defender', pauses: allOutputs(), defenderIds: [defender.id], playerIds: [],
      message: edge && asks(edgeId) ? 'Ask each time is on for DE-W. Confirm this play’s call.'
        : defender.role + ' has no assigned blocker or read.',
      ...(edge && asks(edgeId) && { ruleLocator: 'iz_backside_end_rule' }),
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
      .filter(d => isPassRusher(defense,d))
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
  if(isFiveStudy(play)&&qb.kind==='coach'){
    const pressure=!!defense?.pressureIds?.length||!!play.hot;
    const confirmed=qb.orderedIds.length===5&&!!fiveStudyNames(play);
    // Keep a real no-throw exercise available to staff. Use the same decision
    // function as the rehearsal without running pursuit or publishing a target.
    const noThrow=confirmed&&!pressure&&protection?.valid&&
      !passDecision(play,resolveRehearsal(play));
    if(pressure||!confirmed||noThrow)findings.push({
      gate:'G-variation-undecided',playerIds,pauses:['player-check'],
      message:noThrow?'No throw. Rehearse the decision with staff.':pressure?'Pressure example for staff review only.':'This five-receiver drawing is for staff review only.',
      question:noThrow?'Which lane closes first? Review the order and timing before preparing a player lesson.':
        pressure?'Remove the blitz and confirm the base read for a player lesson.':
        !fiveStudyNames(play)?'Restore the installed routes for a player lesson.':'Confirm all five receivers before a player lesson.',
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
  if(play.reaction){
    const response=planReaction(resolved);
    if(response.status!=='ready')findings.push({
      gate:'G-variation-undecided',playerIds:[play.reaction.moverId],pauses:allOutputs(),
      message:response.message,question:'Open Motion & shifts. Choose an available response or hold the defense.'
    });
  }
  const look=play.defense;
  const issue=defensiveCallIssue(play)??((play.concept?.id==='dragon-over'||play.install?.id==='dragon-over')?passFrontIssue(play):undefined);
  if(issue)findings.push({gate:'G-variation-undecided',playerIds:[],pauses:allOutputs(),message:issue,
    question:'Review the defensive call before using this drawing.'});
  if(look&&(look.frontId!=='43-over'||look.packageId)){
    const field=FIELD_PROFILES[play.fieldProfileId];
    const supported=isLiveFront(look.frontId)&&supportsFrontCoverage(look.frontId,look.coverageId);
    const expected=supported&&look.coverageId&&field?alignPlayDefense(play,look.coverageId):[];
    const matches=expected.length===11&&look.defenders.length===11&&expected.every((p,i)=>look.defenders.some(d=>
      d.id==='d'+(i+1)&&d.role===p.role&&d.deep===p.deep&&d.at.x===p.at.x&&d.at.y===p.at.y));
    const stale=!!(play.installPolicy||play.releases?.length||(!look.packageId&&(look.rotation||look.pressureIds?.length))||play.hot||
      Object.keys(play.staffOverrides?.choices??{}).some(k=>k.startsWith('inside-zone-')));
    if(!matches||stale)findings.push({gate:'G-variation-undecided',playerIds:[],pauses:allOutputs(),
      message:!supported?'Choose a supported front and coverage.':!matches?'Realign the eleven defenders for this formation.':
        'Review the pressure, hot answer and blocking choices for this front.',
      question:'Open the drawing and reselect the defensive front before teaching.'});
  }
  if(play.installPolicy!==undefined && !validPolicy(play.installPolicy,kindFor(play))){
    findings.push({
      gate:'G-variation-undecided',pauses:allOutputs(),playerIds:play.players.map(p=>p.id),
      message:'Coach Choice Needed · The saved coaching choices do not match the current play.',
      question:'Restore a matching version or clear the play choices and review this drawing.',
    });
  }
  if (resolved.installPolicy && validPolicy(resolved.installPolicy,kindFor(resolved))) {
    const teaching = teachingPolicyFor(resolved, staff, resolved.installPolicy.kind);
    for (const {rule,reason} of policyHolds(teaching)) {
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
  if (ctx.timeline?.moves.length) {
    findings.push({
      gate: 'G-variation-undecided', playerIds: [...new Set([...motion.map(a => a.playerId),
        ...(ctx.timeline?.moves.map(m => m.playerId) ?? [])])], pauses: ['3d', 'player-check', 'wristband', 'belt-card'],
      message: 'Motion is checked at the snap. A full movement path is not installed.',
      question: 'Can you draw and rehearse the final formation separately?',
    });
  }
  for (const issue of motionIssues(play)) {
    findings.push({
      gate: 'G-variation-undecided', playerIds: issue.playerIds,
      pauses: motion.every(a => !a.path) ? ['3d', 'player-check', 'wristband', 'belt-card'] : allOutputs(),
      message: issue.message, question: 'Can you adjust the movement before the snap?',
    });
  }
  const nodes: NodeVerification[] = [];
  const zone = zoneReview(resolved);
  const gap=gapKind(play);
  if(isTreyGt(play)){
    const rep=gtRehearsal(resolved);
    findings.push({gate:'G-variation-undecided',playerIds:[],pauses:rep.finish?['player-check']:allOutputs(),
      message:rep.finish?'Counter Trey GT is for staff review only.':rep.warnings[0],
      question:rep.finish?'Review the kick and wrap together before player teaching.':'Restore the Deuce Close GT call against 4–3 Over, Cover 2 or Cover 3.'});
  }else if(isCustomRun(play)){
    const problem=customRunProblem(resolved);
    findings.push({gate:'G-variation-undecided',playerIds:[],pauses:problem?allOutputs():['player-check'],
      message:problem??'Custom run · Staff rehearsal only.',
      question:problem?'Check the blocking assignments before rehearsal.':'Check the pull and contact points with your staff.'});
  }else if(gap){
    const problem=gapProblem(resolved,gap);
    nodes.push(RULE_NODES[gapCalls[gap].id].verification);
    if(problem)findings.push({gate:'G-unowned-defender',playerIds:play.players.map(p=>p.id),
      pauses:allOutputs(),message:problem,question:'Use Undo or restore the called alignment and jobs.'});
  }else if (zone) {
    findings.push(...zoneFindings(play, resolved, zone, { jurisdiction, staff }, nodes));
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
    const review=customPassReview(resolved);
    if(review.status!=='outside')findings.push({gate:'G-variation-undecided',playerIds:review.playerIds,
      pauses:review.status==='ready'?['player-check']:['3d','player-check'],message:review.message,
      question:review.status==='ready'?'Check the throwing windows with your staff.':'Check the drawing before rehearsal.'});
  }
  return {
    playId: ctx.playId ?? play.concept?.id ?? play.name, revision: play.revision, findings,
    weakest: statusFor(resolved, jurisdiction, nodes),
  };
}

/** A free-text or stale progression is not a versioned source for a player answer. */
export function installedQuestionNodeId(play: PlayDocV4, staff?: StaffRulebook): string | undefined {
  if (isPaused(installCheck(play, { staff, jurisdiction: jurisdictionForPlay(play) }), 'player-check')) return;
  const gap=gapKind(play);
  if(gap)return gapCalls[gap].id;
  if (play.concept?.id === 'inside-zone@1' && play.concept.family === 'run') return 'inside-zone-give@1';
  if (!play.install || !installedRead(play) || (play.defense?.pressureIds?.length&&!play.defense.packageId) || play.hot) return;
  const id = play.install.id + '@' + play.install.version;
  return RULE_NODES[id]?.kind === 'read' ? id : undefined;
}

export function installedBlockingNodeId(play: PlayDocV4, staff?: StaffRulebook): string | undefined {
  const node=installedQuestionNodeId(play, staff);
  if (node === 'inside-zone-give@1') return 'inside-zone-blocking@1';
  if(gapKind(play))return node;
}
