// Deterministic checks on a v4 play. No AI, no network, and nothing here changes a play.
//
// Each finding says what it rests on:
//   - `basis` set      → a structural rule from the play's versioned rule profile (with that profile's own status);
//   - `provisional`    → a coaching convention nobody qualified has reviewed yet (docs/smart-playbook/FOOTBALL_REVIEW.md).
// Geometry facts (a path leaving the field) need neither. Anything the engine cannot decide is reported as such.
import { ELIGIBILITY_RULE_TEXT, receiverEligibility, restrictedNumber } from './eligibility';
import type { Finding, RuleBasis } from './findings';
import { validateFormation } from './formations';
import { FIELD_PROFILES, formationOf, resolveGeometry, type PlayDocV4, type PlayerId } from './playDocumentV4';
import { minimumRouteDepth, ROUTES } from './routes';
import { RULE_PROFILES } from './rules';
import { jurisdictionFindings, jurisdictionForPlay } from './jurisdiction';
import { evaluateQuarterback, selectedSteps } from './quarterback';
import { zoneReview } from './zoneRehearsal';
import { protectionReview } from './protection';
import { wrongRouteSide } from './playEditsV4';
import type { Yards } from './types';

export type PlayFinding = Finding & { playerIds: PlayerId[]; defenderIds?: string[]; provisional?: true };

/** Two routes ending closer than this put two receivers where one defender can play both. Provisional value. */
export const CROWDED_FINISH_YD = 4;

const LINE_ORDER = ['LT', 'LG', 'C', 'RG', 'RT'] as const;
const LINEMEN: ReadonlySet<string> = new Set(LINE_ORDER);
const distance = (a: Yards, b: Yards) => Math.hypot(a.x - b.x, a.y - b.y);

export function checkPlayV4(play: PlayDocV4): PlayFinding[] {
  return inspectPlayV4(play).findings;
}

export function inspectPlayV4(play: PlayDocV4) {
  const findings = drawingChecks(play);
  // Reuse the install gate's deterministic policy. Keep the editor's specific
  // geometry and receiver messages where they already identify this problem.
  const profile = jurisdictionForPlay(play);
  for (const issue of jurisdictionFindings(play, profile)) {
    const rule = issue.ruleLocator ?? issue.gate;
    if (rule === 'unknown-profile' && findings.some(f => f.code === 'rules.unknown-profile')) continue;
    if (['player-count', 'on-line-count', 'max-backs'].includes(rule) &&
        findings.some(f => f.code === 'formation.illegal')) continue;
    if (['receiver-number', 'covered-receiver', 'eligibility-unknown'].includes(rule) &&
        issue.playerIds.every(id => findings.some(f => f.code.startsWith('eligibility.') && f.playerIds.includes(id)))) continue;
    if (rule === 'sideline-buffer' && findings.some(f => f.code.startsWith('field.'))) continue;
    findings.push({
      code: 'jurisdiction.' + rule, severity: 'error', message: issue.message,
      options: [issue.question], playerIds: issue.playerIds,
      ...(issue.defenderIds && { defenderIds: issue.defenderIds }),
      basis: { profileId: profile.id, rule, authority: RULE_PROFILES[profile.id]?.verification.status ?? 'draft' },
    });
  }
  const protection = protectionReview(play);
  if (protection && !protection.valid) findings.push({
    code: 'assignment.protection', severity: 'error', message: protection.warnings[0],
    options: ['Update the protection or clear the call.'], playerIds: [],
  });
  const qb = evaluateQuarterback(play, findings);
  const zone = zoneReview(play);
  if (qb.kind === 'review') findings.push({
    code: 'qb.review', severity: 'warning', message: 'QB review required. ' + qb.reason,
    options: ['Confirm the current receiver order.'], playerIds: play.players.filter(p => p.role === 'QB').map(p => p.id),
  });
  for (const issue of zone?.issues ?? []) {
    findings.push({ ...issue, severity: 'error', options: ['Have the coordinator review the front and line assignments.'] });
  }
  return { findings, qb, zone, protection };
}

export function confirmProgression(play: PlayDocV4, orderedIds: string[]): PlayDocV4 {
  const { qb } = inspectPlayV4(play);
  const read = selectedSteps(qb.options, orderedIds);
  if (!read) return play;
  // Replacing an imported free-text QB cue requires an explicit action. Other
  // positions' read tags must be handled by a coach, never silently removed.
  const quarterback = play.players.find(p => p.role === 'QB');
  if (play.assignments.some(a => a.kind === 'read' && a.playerId !== quarterback?.id)) return play;
  return { ...play, read, assignments: play.assignments.filter(a => a.kind !== 'read') };
}

function drawingChecks(play: PlayDocV4): PlayFinding[] {
  const findings: PlayFinding[] = [];
  const profile = RULE_PROFILES[play.ruleProfileId];
  const geometry = resolveGeometry(play);
  const nameOf = (id: PlayerId) => {
    const p = play.players.find(pl => pl.id === id);
    return p ? p.label ?? p.role : id;
  };
  const basis = (rule: string): RuleBasis | undefined => profile && { profileId: profile.id, rule, authority: profile.verification.status };

  // Diagram conventions only. The spread templates draw line centers 0.5–0.8 yd
  // behind the ball. Marker centers cannot establish official body alignment.
  for (const p of geometry.players) {
    const y = p.at.y;
    if (p.onLine ? y >= -1 && y <= 0 : y <= -1) continue;
    const location = y === 0 ? 'on the line' : `${Math.abs(y)} yd ${y > 0 ? 'across' : 'behind'} the line`;
    findings.push({
      code: 'formation.alignment', severity: 'error', provisional: true, playerIds: [p.id],
      message: `${nameOf(p.id)} is marked ${p.onLine ? 'on' : 'off'} the line but drawn ${location}.`,
      options: [p.onLine ? 'Set depth between −1 and 0 yd or change the line designation.' :
        'Set depth to −1 yd or deeper in the backfield, or mark the player on the line.'],
    });
  }

  if (!profile) {
    findings.push({ code: 'rules.unknown-profile', severity: 'warning', message: `Rule profile ${play.ruleProfileId} is not known, so legality was not checked.`, options: [], playerIds: [] });
  } else {
    const formation = formationOf(play);
    for (const message of validateFormation(formation, profile)) {
      findings.push({ code: 'formation.illegal', severity: 'error', message, basis: basis(message), options: ['Move a player on or off the line.'], playerIds: [] });
    }
    // Eligibility is keyed by role, so it can only be decided when every role is used once.
    if (new Set(play.players.map(p => p.role)).size === play.players.length) {
      const line = LINE_ORDER.map(role => geometry.players.find(p => p.role === role));
      for (let i = 1; i < line.length; i++) {
        const left = line[i - 1], right = line[i];
        if (!left || !right || left.at.x < right.at.x) continue;
        findings.push({
          code: 'formation.line-order', severity: 'error', provisional: true, playerIds: [left.id, right.id],
          message: `${left.role} must be left of ${right.role} for standard line assignments.`,
          options: ['Review the line positions and blocking calls.'],
        });
      }
      const eligibility = receiverEligibility(formation, profile);
      for (const r of geometry.routes) {
        const status = eligibility.get(r.role);
        if (status === 'eligible') continue;
        if (status !== 'ineligible') {
          findings.push({
            code: 'eligibility.undetermined', severity: 'error', playerIds: [r.playerId], subject: { role: r.role },
            message: profile.numbering?.numberingEnforced && play.players.find(p => p.id === r.playerId)?.jerseyNumber === undefined
              ? 'Enter a jersey number for ' + nameOf(r.playerId) + ' to check receiver eligibility.'
              : `Cannot confirm ${nameOf(r.playerId)} as an eligible receiver from this alignment.`,
            basis: basis(ELIGIBILITY_RULE_TEXT),
            options: ['Check the receiver’s number and alignment before issuing the play.'],
          });
          continue;
        }
        const number = play.players.find(p => p.id === r.playerId)?.jerseyNumber;
        const restricted = restrictedNumber(number, profile.numbering);
        findings.push({
          code: 'eligibility.ineligible-receiver', severity: 'error', basis: basis(ELIGIBILITY_RULE_TEXT), playerIds: [r.playerId],
          subject: { role: r.role },
          message: restricted ? `${nameOf(r.playerId)} wears #${number}, an ineligible number in this profile.` :
            `${nameOf(r.playerId)} is covered on the line and is not an eligible receiver for a forward pass.`,
          options: restricted ? ['Confirm the jersey and assign an eligible receiver.'] :
            ['Move him to the end of the line or off the line.', 'Give him a block instead.'],
        });
      }
    } else if (geometry.routes.length) {
      findings.push({ code: 'eligibility.undetermined', severity: 'info', message: 'Two players share a role, so receiver eligibility was not checked.', options: ['Give each player a different role.'], playerIds: [] });
    }
  }

  const field = FIELD_PROFILES[play.fieldProfileId];
  if (field) {
    const hash = play.ball.hash === 'left' ? -field.hashFromCenterYd : play.ball.hash === 'right' ? field.hashFromCenterYd : 0;
    const outside = (p: Yards) => Math.abs(p.x + hash) > field.widthYd / 2;
    for (const p of geometry.players) {
      if (outside(p.at)) findings.push({ code: 'field.player-out-of-bounds', severity: 'error', message: `${nameOf(p.id)} is lined up out of bounds.`, options: ['Move him inside the sideline.'], playerIds: [p.id] });
    }
    for (const d of geometry.defenders) {
      if (outside(d.at)) findings.push({
        code: 'field.defender-out-of-bounds', severity: 'error', playerIds: [], defenderIds: [d.id],
        message: `${d.role} is lined up out of bounds.`,
        options: ['Narrow the receiver splits and reset the defensive look, or move the ball.'],
      });
    }
    for (const r of geometry.routes) {
      if (!outside(r.path[0]) && r.path.some(outside)) {
        findings.push({ code: 'field.route-out-of-bounds', severity: 'warning', message: `${nameOf(r.playerId)}'s route leaves the field.`, options: ['Shorten or reshape the route.'], playerIds: [r.playerId] });
      }
    }
  }

  // Check saved offsets directly. Older documents can contain a reversed stem
  // even when no depth was recorded. A custom path has no declared template.
  for (const a of play.assignments) {
    if (a.kind !== 'route' || !a.template) continue;
    const { routeId, depth } = a.template;
    if (!Object.prototype.hasOwnProperty.call(ROUTES, routeId)) continue;
    if (wrongRouteSide(play, a)) {
      findings.push({
        code: 'route.wrong-side', severity: 'error', playerIds: [a.playerId],
        message: `${nameOf(a.playerId)} changed sides. Reapply the route here or draw a custom break.`,
        options: ['Keep the receiver on the original side.', 'Reapply the template from this alignment.'],
      });
    }
    const min = minimumRouteDepth(routeId);
    const reversed = routeId !== 'swing' && a.points.some(point => point.y <= 0);
    if (!reversed && (depth === undefined || depth >= min)) continue;
    findings.push({
      code: 'route.invalid-depth', severity: 'error', playerIds: [a.playerId],
      message: `${nameOf(a.playerId)} needs a deeper ${ROUTES[routeId].name}. Set the template depth to at least ${min} yd.`,
      options: ['Reapply the route at a supported depth, or draw a custom path.'],
    });
  }

  for (let i = 0; i < geometry.routes.length; i++) {
    for (let j = i + 1; j < geometry.routes.length; j++) {
      const [a, b] = [geometry.routes[i], geometry.routes[j]];
      const gap = distance(a.path[a.path.length - 1], b.path[b.path.length - 1]);
      if (gap >= CROWDED_FINISH_YD) continue;
      findings.push({
        code: 'spacing.crowded-finish', severity: 'info', provisional: true, playerIds: [a.playerId, b.playerId],
        message: `${nameOf(a.playerId)} and ${nameOf(b.playerId)} finish ${Math.round(gap * 10) / 10} yards apart.`,
        options: ['Change one route or its depth.', 'Leave it if the crowding is intended (a rub or a pick-the-zone look).'],
      });
    }
  }

  // Only worth saying once the coach has started assigning players.
  if (play.assignments.length) {
    const idle = play.players.filter(p => p.role !== 'QB' && !LINEMEN.has(p.role) && !play.assignments.some(a => a.playerId === p.id));
    if (idle.length) {
      findings.push({
        code: 'assignment.missing', severity: 'info', playerIds: idle.map(p => p.id),
        message: `No assignment yet: ${idle.map(p => nameOf(p.id)).join(', ')}.`,
        options: ['Give each of them a route, a block or a protection.'],
      });
    }
  }
  return findings;
}
