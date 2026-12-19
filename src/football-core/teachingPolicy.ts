import { kindFor, policyHolds, starter, validPolicy, type FilmKind, type StaffInstallPolicy } from './filmInstall';
import type { InstallCheck } from './installCheck';
import { jurisdictionForPlay, type JurisdictionProfile } from './jurisdiction';
import type { PlayDocV4 } from './playDocumentV4';
import { isStaffVariation, RULE_NODES } from './ruleNode';
import { resolveVariation, type StaffRulebook } from './staffRulebook';

export function scopedStaff(play: PlayDocV4, jurisdiction: JurisdictionProfile, staff?: StaffRulebook) {
  return staff?.teamId === play.teamId && staff.jurisdictionId === jurisdiction.id &&
    play.ruleProfileId === jurisdiction.id && jurisdictionForPlay(play).season === jurisdiction.season ? staff : undefined;
}

export function validOverrides(play: PlayDocV4) {
  const local = play.staffOverrides;
  return local === undefined || !!local && local.teamId === play.teamId && local.jurisdictionId === play.ruleProfileId &&
    !!local.choices && typeof local.choices === 'object' && !Array.isArray(local.choices) &&
    Object.entries(local.choices).every(([id, choice]) => isStaffVariation(id, choice));
}

export function choiceFor(play: PlayDocV4, staff: StaffRulebook | undefined, nodeId: string) {
  const node = RULE_NODES[nodeId];
  if (!node || !node.appliesTo.levels.includes(play.level) || !validOverrides(play)) return;
  const profiles = node.appliesTo.jurisdictions;
  if (profiles !== 'any' && !profiles.includes(play.ruleProfileId)) return;
  return resolveVariation(node, staff, play.staffOverrides?.choices[nodeId]);
}

export function strongGive(play: PlayDocV4) {
  return kindFor(play) === 'inside-zone' && play.defense?.frontId === '43-over' &&
    play.assignments.some(a => a.kind === 'run-track' && a.track.side === 'strong');
}

/** A view of teaching choices only. Never persist this as a preset or use a
 * blank sheet to change a drawing's eligibility. A named climb does not imply
 * a scheme, landmark or QB decision. Only the free DE-W answer is equivalent. */
export function teachingPolicyFor(play: PlayDocV4, staff: StaffRulebook | undefined, kind: FilmKind): StaffInstallPolicy {
  const jurisdiction = jurisdictionForPlay(play);
  const book = scopedStaff(play, jurisdiction, staff);
  const local = play.installPolicy;
  const raw = local?.kind === kind || (kindFor(play) === kind && local !== undefined) ? local : book?.filmPolicies?.[kind];
  if (raw !== undefined && !validPolicy(raw, kind)) return starter(kind, 3);
  const policy = raw ?? starter(kind, 3);
  const edge = policy.install_options.iz_backside_end_rule;
  if (kind !== 'inside-zone' || !strongGive(play) || edge.selected !== null ||
      jurisdiction.playersPerSide !== 11 || jurisdiction.verification.status === 'insufficient' ||
      choiceFor(play, book, 'inside-zone-edge@1')?.id !== 'unblocked-by-design') return policy;
  // A legacy blank can still contain wording for a former selection.
  // Leave it on the source without assigning it to an inherited answer.
  return { ...policy, install_options: {
    ...policy.install_options, iz_backside_end_rule: { selected: 'unblocked_by_design' },
  } };
}

export function teachingHoldsRole(policy: StaffInstallPolicy, role: string): boolean {
  return policyHolds(policy).some(({ rule }) => rule.roles.some(id =>
    id.endsWith('*') ? role.startsWith(id.slice(0, -1)) : id === role));
}

/** Pair with teachingHoldsRole. A staff decision can point to the same
 * field as a missing film choice, but it still holds the entire play. */
export function teachingCheckHeld(policy: StaffInstallPolicy, check: InstallCheck): boolean {
  const missing = policyHolds(policy);
  return check.weakest === 'rejected' || check.findings.some(f => f.pauses.includes('player-check') &&
    !(f.gate === 'G-variation-undecided' && !f.nodeId && missing.some(h => h.rule.key === f.ruleLocator)));
}
