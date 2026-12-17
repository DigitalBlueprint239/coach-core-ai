import type { Day } from './practice';
import { ruleCards, type RuleCard } from './rules';

// A demo invitation describes duties. It never changes authentication or the role switcher.
export const duties = {
  Manager: {
    title: 'Team manager',
    tasks: ['Post field and pickup changes', 'Follow up on ride requests', 'Check field supplies'],
    excluded: 'Player answers, staff plans and roster edits',
  },
  Assistant: {
    title: 'Position coach',
    tasks: ['Read the practice script', 'Complete a station', 'Share a station report'],
    excluded: 'Family logistics, invitations and plan approval',
  },
  Coordinator: {
    title: 'Coordinator',
    tasks: ['Study the football library', 'Rehearse play designs', 'Propose an install'],
    excluded: 'Final approval, invitations and family logistics',
  },
};
export type Duty = keyof typeof duties;
type Invitation = { name: string; duty: Duty; state: Day['invite'] };
type InviteAction = 'Pending' | 'Accepted' | 'Expired' | 'Revoked';
const invitationNext: Record<Invitation['state'], InviteAction[]> = {
  Open: ['Pending'], Pending: ['Accepted', 'Expired', 'Revoked'], Accepted: ['Revoked'],
  Revoked: ['Pending'], Expired: ['Pending'],
};

export const revisionNotes = [
  'Check the current edition',
  'Clarify exceptions',
  'Check the section reference',
] as const;
type RevisionNote = typeof revisionNotes[number];
type Decision = 'Revision requested' | 'Ready for editorial review';
type RuleReview = {
  id: string;
  staff: boolean;
  checked: boolean;
  reason: RevisionNote;
  decision?: Decision;
};
const newReview = (id: string, staff = false): RuleReview => ({
  id, staff, checked: false, reason: revisionNotes[0],
});

type CaseId = string;
export const isFilmCase = (id: CaseId) => id !== '042';
export const incidentTitle = (id: CaseId) => isFilmCase(id)
  ? 'Player reported a playback problem' : '3D playbook failed to open';
type Incident = {
  id: CaseId;
  state: Day['issue'];
  probes: boolean[];
  escalated: boolean;
};
const newIncident = (id: CaseId): Incident => ({ id, state: 'Queued', probes: [], escalated: false });

export type OversightState = {
  people: Invitation[];
  staffIndex: number;
  changes: Invitation[];
  reviews: RuleReview[];
  reviewId: string;
  incidents: Incident[];
  caseId: CaseId;
  playerReceipts: Partial<Record<number, CaseId>>;
};

export function freshOversight(): OversightState {
  const reviews = ['ncaa26-alignment', 'nfhs19-alignment', 'rookie8-alignment', 'usa5-block']
    .map(id => newReview(id));
  return {
    people: [
      { name: 'Parker Evans', duty: 'Manager', state: 'Open' },
      { name: 'Riley Ortiz', duty: 'Assistant', state: 'Open' },
      { name: 'Marin Wells', duty: 'Coordinator', state: 'Open' },
    ],
    changes: [], staffIndex: 0,
    reviews, reviewId: reviews[0].id,
    incidents: [newIncident('042')], caseId: '042', playerReceipts: {},
  };
}

// Keep the original summary fields in sync with the selected entry in each queue.
function update(day: Day, patch: Partial<OversightState>): Day {
  const next = { ...day.oversight, ...patch };
  return {
    ...day, oversight: next,
    invite: next.people[next.staffIndex].state,
    review: next.reviews.find(r => r.id === next.reviewId)?.decision,
    issue: next.incidents.find(c => c.id === next.caseId)!.state,
  };
}

export function selectPerson(day: Day, index: number): Day {
  return day.oversight.people[index] ? update(day, { staffIndex: index }) : day;
}
export function canInvite(invite: Invitation) {
  return invitationNext[invite.state].includes('Pending');
}
export function changeDuty(day: Day, duty: Duty): Day {
  const { people, staffIndex } = day.oversight;
  if (!canInvite(people[staffIndex])) return day;
  return update(day, { people: people.map((p, i) => i === staffIndex ? { ...p, duty } : p) });
}
export function setInvitation(day: Day, state: InviteAction): Day {
  const { people, staffIndex, changes } = day.oversight;
  const current = people[staffIndex];
  if (!invitationNext[current.state].includes(state)) return day;
  const event = { ...current, state };
  return update(day, {
    people: people.map((p, i) => i === staffIndex ? event : p),
    changes: [event, ...changes],
  });
}

export function selectReview(day: Day, id: string): Day {
  return day.oversight.reviews.some(r => r.id === id) ? update(day, { reviewId: id }) : day;
}
export function flagRule(day: Day, id: string): Day {
  const reviews = day.oversight.reviews;
  const existing = reviews.find(r => r.id === id);
  if (!ruleCards.some(r => r.id === id) || (existing?.staff && !existing.decision)) return day;
  return update(day, {
    reviewId: id, reviews: [newReview(id, true), ...reviews.filter(r => r.id !== id)],
  });
}
export function sourceHold(card: RuleCard) {
  if (card.edition.includes('2019')) return 'Historical note. Request the current rule and state adoption before recommending it.';
  if (card.edition.includes('undated')) return 'Undated edition. Ask for the current local rules before recommending it.';
  return '';
}
type ReviewAction = { checked: boolean } | { reason: RevisionNote } | 'revise' | 'recommend' | 'reopen';
export function editReview(day: Day, action: ReviewAction): Day {
  const { reviews, reviewId } = day.oversight;
  const current = reviews.find(r => r.id === reviewId)!;
  const card = ruleCards.find(c => c.id === reviewId)!;
  if (Boolean(current.decision) !== (action === 'reopen')) return day;
  if (action === 'recommend' && (!current.checked || sourceHold(card))) return day;
  const revised: RuleReview = action === 'reopen' ? newReview(reviewId, current.staff)
    : action === 'revise' ? { ...current, decision: 'Revision requested' }
    : action === 'recommend' ? { ...current, decision: 'Ready for editorial review' }
    : { ...current, ...action };
  return update(day, { reviews: reviews.map(r => r === current ? revised : r) });
}

export function selectIncident(day: Day, id: CaseId): Day {
  return day.oversight.incidents.some(c => c.id === id) ? update(day, { caseId: id }) : day;
}
// Only the player view consults receipts. Case notes and operator rows are built from incidents alone.
export function playbackTicket(day: Day) {
  const { incidents, playerReceipts } = day.oversight;
  return incidents.find(c => c.id === playerReceipts[day.selected]);
}
export function reportPlayback(day: Day): Day {
  const { incidents, playerReceipts } = day.oversight;
  const previous = playbackTicket(day);
  if (previous && previous.state !== 'Resolved') return day;
  const caseId = previous?.id ?? String(42 + incidents.length).padStart(3, '0');
  return update(day, {
    caseId, incidents: [newIncident(caseId), ...incidents.filter(c => c.id !== caseId)],
    playerReceipts: { ...playerReceipts, [day.selected]: caseId },
  });
}
type CaseAction = 'resolve' | 'escalate' | 'reopen' | { probe: boolean };
export function handleIncident(day: Day, action: CaseAction): Day {
  const { incidents, caseId } = day.oversight;
  const current = incidents.find(c => c.id === caseId)!;
  if (current.state === 'Resolved' ? action !== 'reopen' : action === 'reopen') return day;
  if (current.state === 'Queued' && typeof action === 'string') return day;
  if (action === 'resolve' && !current.probes.at(-1)) return day;
  const next: Incident = action === 'reopen' ? newIncident(caseId)
    : action === 'resolve' ? { ...current, state: 'Resolved', escalated: false }
    : action === 'escalate' ? { ...current, escalated: true }
    : { ...current, state: 'Investigating', probes: [...current.probes, action.probe] };
  return update(day, { incidents: incidents.map(c => c === current ? next : c) });
}

export const caseStatus = (incident: Incident) => incident.escalated ? 'Escalated' : incident.state;

export function caseSummary(incident: Incident) {
  const film = isFilmCase(incident.id);
  const check = film ? 'Local H.264 video check ' : 'Local WebGL 2 check ';
  return [
    'Coach Core AI demo · Sample support record ' + incident.id,
    incidentTitle(incident.id),
    caseStatus(incident),
    ...incident.probes.map((ok, index) => check + (index + 1) + (ok ? ' passed' : ' failed')),
    film ? 'This check covers a sample clip in this browser. Confirm playback on the affected device.'
      : 'This check covers a test pixel in this browser. Confirm the 3D playbook opens on the affected device.',
  ].join('\n');
}

// The selected entries, receipts and summaries must all resolve after a tab reload.
export function validOversight(day: Day): boolean {
  const desk = day?.oversight;
  if (!desk || !Array.isArray(desk.people) || !Array.isArray(desk.changes) ||
      !Array.isArray(desk.reviews) || !Array.isArray(desk.incidents)) return false;
  const { people, staffIndex, reviews, reviewId, incidents, caseId, playerReceipts } = desk;
  const base = freshOversight();
  const validInvite = (p: Invitation) => p && typeof p.duty === 'string' && Object.hasOwn(duties, p.duty)
    && typeof p.state === 'string' && Object.hasOwn(invitationNext, p.state);
  if (!Number.isInteger(staffIndex) || !people[staffIndex] || people[staffIndex].state !== day.invite ||
      people.length !== base.people.length ||
      !people.every((p, i) => validInvite(p) && p.name === base.people[i].name) ||
      !desk.changes.every(p => validInvite(p) && p.state !== 'Open' && people.some(q => q.name === p.name))) return false;

  const ids = new Set<string>();
  for (const review of reviews) {
    const card = ruleCards.find(c => c.id === review?.id);
    if (!card || ids.has(card.id) || typeof review.staff !== 'boolean' || typeof review.checked !== 'boolean'
        || !revisionNotes.includes(review.reason)) return false;
    if (review.decision !== undefined && review.decision !== 'Revision requested' &&
        !(review.decision === 'Ready for editorial review' && review.checked && !sourceHold(card))) return false;
    ids.add(card.id);
  }
  if (!ids.has(reviewId) || reviews.find(r => r.id === reviewId)?.decision !== day.review ||
      !base.reviews.every(r => ids.has(r.id))) return false;

  const cases = new Set<string>();
  for (const item of incidents) {
    if (!item || typeof item.id !== 'string' || cases.has(item.id) ||
        !['Queued', 'Investigating', 'Resolved'].includes(item.state) || typeof item.escalated !== 'boolean' ||
        !Array.isArray(item.probes) || !item.probes.every(p => typeof p === 'boolean') ||
        (item.state === 'Queued') !== (item.probes.length === 0) || (item.escalated && item.state !== 'Investigating') ||
        (item.state === 'Resolved' && !item.probes.at(-1))) return false;
    cases.add(item.id);
  }
  if (!incidents.every((_, i) => cases.has(String(42 + i).padStart(3, '0'))) || !cases.has(caseId) ||
      incidents.find(c => c.id === caseId)?.state !== day.issue || !playerReceipts ||
      typeof playerReceipts !== 'object' || Array.isArray(playerReceipts) || !Array.isArray(day.roster)) return false;
  cases.delete('042');
  for (const [number, receipt] of Object.entries(playerReceipts)) {
    if (!day.roster.some(p => String(p?.number) === number) || !receipt || !cases.delete(receipt)) return false;
  }
  return cases.size === 0;
}
