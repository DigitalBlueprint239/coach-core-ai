// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { freshDay, getFamily, getLesson } from './practice';
import { ruleCards } from './rules';
import {
  caseStatus, caseSummary, changeDuty, editReview, flagRule, handleIncident, playbackTicket,
  reportPlayback, revisionNotes, selectIncident, selectPerson, selectReview, setInvitation, validOversight,
} from './oversightState';

describe('Saved queues', () => {
  it('can resume each queue after JSON round-trip and rejects damaged links', () => {
    const day = freshDay();
    expect(validOversight(day)).toBe(true);
    const staff = setInvitation(selectPerson(day, 2), 'Pending');
    const review = editReview(flagRule(staff, 'nfl26-catch'), 'revise');
    const active = handleIncident(reportPlayback(review), { probe: true });
    const saved = JSON.parse(JSON.stringify(handleIncident(active, 'resolve')));
    expect(validOversight(saved)).toBe(true);
    const invalid = (patch: Record<string, unknown>) =>
      validOversight({ ...saved, oversight: { ...saved.oversight, ...patch } });
    expect(invalid({ people: [null] })).toBe(false);
    expect(invalid({ staffIndex: 9 })).toBe(false);
    expect(invalid({ reviewId: 'missing' })).toBe(false);
    expect(invalid({ reviews: [null] })).toBe(false);
    expect(invalid({ caseId: '044' })).toBe(false);
    expect(invalid({ playerReceipts: { 28: '042' } })).toBe(false);
    expect(invalid({ incidents: [{ ...saved.oversight.incidents[0], probes: [false] }, saved.oversight.incidents[1]] })).toBe(false);
  });
});

describe('Staff invitations', () => {
  it('requires a pending invitation and keeps the original scope in the history after revocation', () => {
    const day = freshDay();
    expect(setInvitation(day, 'Accepted')).toBe(day);
    const pending = setInvitation(day, 'Pending');
    expect(changeDuty(pending, 'Coordinator')).toBe(pending);
    expect(setInvitation(pending, 'Pending')).toBe(pending);
    const accepted = setInvitation(pending, 'Accepted');
    expect(setInvitation(accepted, 'Expired')).toBe(accepted);
    expect(changeDuty(accepted, 'Assistant')).toBe(accepted);
    const revoked = setInvitation(accepted, 'Revoked');
    expect(setInvitation(revoked, 'Accepted')).toBe(revoked);
    const reissued = setInvitation(changeDuty(revoked, 'Coordinator'), 'Pending');
    expect(reissued.oversight.changes.map(c => [c.state, c.duty])).toEqual([
      ['Pending', 'Coordinator'], ['Revoked', 'Manager'], ['Accepted', 'Manager'], ['Pending', 'Manager'],
    ]);
    expect(day.oversight.changes).toEqual([]);
    expect(reissued.roster).toBe(day.roster);
  });
  it('keeps expiry and active roles separate for each invitee', () => {
    const expired = setInvitation(setInvitation(freshDay(), 'Pending'), 'Expired');
    expect(setInvitation(expired, 'Accepted')).toBe(expired);
    const second = setInvitation(selectPerson(expired, 1), 'Pending');
    expect(second.invite).toBe('Pending');
    expect(selectPerson(second, 0).invite).toBe('Expired');
    expect(selectPerson(second, -1)).toBe(second);
  });
});

describe('Rule review', () => {
  it('allows one staff request per card and keeps decisions out of the rules library', () => {
    const day = freshDay();
    const before = JSON.stringify(ruleCards);
    expect(flagRule(day, 'unknown')).toBe(day);
    const request = flagRule(day, 'nfl26-catch');
    expect(flagRule(request, 'nfl26-catch')).toBe(request);
    expect(request.oversight.reviews[0]).toMatchObject({ id: 'nfl26-catch', staff: true });
    const decision = editReview(editReview(request, { reason: revisionNotes[1] }), 'revise');
    expect(decision.review).toBe('Revision requested');
    expect(decision.oversight.reviews[0].reason).toBe('Clarify exceptions');
    expect(editReview(decision, 'recommend')).toBe(decision);
    const recheck = flagRule(decision, 'nfl26-catch');
    expect(recheck.oversight.reviews).toEqual(request.oversight.reviews);
    expect(JSON.stringify(ruleCards)).toBe(before);
  });
  it('requires a source check for the selected edition and clears that check on reopening', () => {
    const day = freshDay();
    expect(editReview(day, 'recommend')).toBe(day);
    const checked = editReview(day, { checked: true });
    const other = selectReview(checked, 'usa5-block');
    expect(editReview(other, 'recommend')).toBe(other);
    const approved = editReview(selectReview(other, checked.oversight.reviewId), 'recommend');
    expect(approved.review).toBe('Ready for editorial review');
    const reopened = editReview(approved, 'reopen');
    expect(editReview(reopened, 'recommend')).toBe(reopened);
    expect(reopened.review).toBeUndefined();
  });
  it.each(['nfhs19-alignment', 'rookie8-alignment'])('keeps %s on hold even with a checked box', id => {
    const held = editReview(selectReview(freshDay(), id), { checked: true });
    expect(held.oversight.reviewId).toBe(id);
    expect(editReview(held, 'recommend')).toBe(held);
    expect(editReview(held, 'revise').review).toBe('Revision requested');
  });
});

describe('Playback help', () => {
  it('keeps playbook graphics checks separate from anonymous film diagnostics', () => {
    const graphics = handleIncident(freshDay(), { probe: true });
    const note = caseSummary(graphics.oversight.incidents[0]);
    expect(note).toContain('Local WebGL 2 check 1 passed');
    expect(note).not.toContain('H.264');
    const failed = handleIncident(reportPlayback(graphics), { probe: false });
    expect(handleIncident(failed, 'resolve')).toBe(failed);
    const recovered = handleIncident(failed, { probe: true });
    const videoNote = caseSummary(playbackTicket(recovered)!);
    expect(videoNote).toContain('Local H.264 video check 1 failed');
    expect(videoNote).toContain('Local H.264 video check 2 passed');
    expect(videoNote).not.toMatch(/WebGL|pixel/);
    const other = reportPlayback({ ...recovered, selected: 12 });
    expect(caseSummary(playbackTicket(other)!)).toContain('sample clip');
  });
  it('requires a fresh successful local check for each resolution', () => {
    const day = freshDay();
    expect(handleIncident(day, 'resolve')).toBe(day);
    const failed = handleIncident(handleIncident(day, { probe: true }), { probe: false });
    expect(handleIncident(failed, 'resolve')).toBe(failed);
    const escalated = handleIncident(failed, 'escalate');
    expect(caseStatus(escalated.oversight.incidents[0])).toBe('Escalated');
    const resolved = handleIncident(handleIncident(escalated, { probe: true }), 'resolve');
    expect(resolved.issue).toBe('Resolved');
    expect(handleIncident(resolved, { probe: false })).toBe(resolved);
    const reopened = handleIncident(resolved, 'reopen');
    expect(reopened.issue).toBe('Queued');
    expect(handleIncident(reopened, 'resolve')).toBe(reopened);
  });
  it('isolates receipts by player, deduplicates open reports and never exports roster or staff data', () => {
    const day = { ...freshDay(), staffCue: 'private cue' };
    const first = reportPlayback(day);
    expect(reportPlayback(first)).toBe(first);
    expect(playbackTicket(first)?.id).toBe('043');
    const other = { ...first, selected: 12 };
    expect(playbackTicket(other)).toBeUndefined();
    const second = reportPlayback(other);
    expect(playbackTicket(second)?.id).toBe('044');
    const investigating = handleIncident(selectIncident(second, '043'), { probe: true });
    const solved = handleIncident(investigating, 'resolve');
    expect(playbackTicket(solved)?.state).toBe('Queued');
    const original = { ...solved, selected: day.selected };
    const record = playbackTicket(original)!;
    expect(record.state).toBe('Resolved');
    expect(caseSummary(record)).toContain('check 1 passed');
    expect(caseSummary(record)).not.toMatch(/Jordan|private cue|Harbor|Alex|#28|#12/);
    expect(Object.keys(record).sort()).toEqual(['escalated', 'id', 'probes', 'state']);
    expect(getLesson(original)).toEqual(getLesson(day));
    expect(getFamily(original)).toEqual(getFamily(day));
    expect(reportPlayback(original).oversight.incidents).toHaveLength(3);
  });
});
