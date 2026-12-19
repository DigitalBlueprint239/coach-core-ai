// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {attendance,freshDay,locations} from './practice';
import {decode} from './session';
import {
  acknowledge,
  adjustDraftDuration,
  cancelPractice,
  draftFromDay,
  familyFor,
  hasDraftChanges,
  householdSummary,
  markCalendarRequest,
  notices,
  practiceCalendar,
  publishLogisticsDraft,
  requestRide,
  reviewRide,
  undoCancelPractice,
  validLogistics,
} from './logistics';

describe('Build 01 · family logistics drafts, sequence, cancellation and 24-household isolation',()=>{
  it('working control: baseline acknowledge and calendar export work on freshDay',()=>{
    const d = acknowledge(freshDay(),28);
    expect(familyFor(d,28).ack).toBe(true);
    expect(practiceCalendar(d,locations[d.place])).toContain('SEQUENCE:0');
  });

  it('keeps timing edits private in a draft and advances calendar SEQUENCE exactly once on publish',()=>{
    const base = acknowledge(reviewRide(requestRide(freshDay(),12),12),28);
    let draft = draftFromDay(base);
    expect(hasDraftChanges(base,draft)).toBe(false);

    // Draft +5, +5, -5 (+5 net): base Day stays completely unchanged
    draft = adjustDraftDuration(draft,5);
    draft = adjustDraftDuration(draft,5);
    draft = adjustDraftDuration(draft,-5);
    expect(draft.duration).toBe(80);
    expect(hasDraftChanges(base,draft)).toBe(true);
    expect(base.logistics.revision).toBe(0);
    expect(practiceCalendar(base,locations[base.place])).toContain('SEQUENCE:0');
    expect(practiceCalendar(base,locations[base.place])).toContain('DTEND:20261215T174500');
    expect(familyFor(base,28).ack).toBe(true);

    // Publish once: SEQUENCE increments from 0 -> 1 (exactly +1)
    const published = publishLogisticsDraft(base,draft);
    expect(published.logistics.revision).toBe(1);
    expect(published.mins.reduce((a,b)=>a+b,0)).toBe(80);
    expect(published.mins.every(m=>Number.isInteger(m)&&m>=5&&m<=45)).toBe(true);
    expect(familyFor(published,28).ack).toBe(false);
    expect(familyFor(published,12).reviewed).toBe(false);
    const ics = practiceCalendar(published,locations[published.place]);
    expect(ics).toContain('SEQUENCE:1');
    expect(ics).toContain('DTEND:20261215T175000');
    expect(validLogistics(published)).toBe(true);
    expect(decode(JSON.stringify({day:published,role:'Manager'}))).toBeDefined();
  });

  it('prevents false updates and preserves acknowledgments on a no-op draft (+5 then -5)',()=>{
    const base = acknowledge(acknowledge(freshDay(),28),12);
    let draft = draftFromDay(base);
    draft = adjustDraftDuration(draft,5);
    draft = adjustDraftDuration(draft,-5);
    expect(hasDraftChanges(base,draft)).toBe(false);
    const result = publishLogisticsDraft(base,draft);
    expect(result).toBe(base);
    expect(result.logistics.revision).toBe(0);
    expect(familyFor(result,28).ack).toBe(true);
    expect(familyFor(result,12).ack).toBe(true);
    expect(practiceCalendar(result,locations[result.place])).toContain('SEQUENCE:0');
  });

  it('combines a real pickup location, timing, and notice change into a single SEQUENCE +1 publish',()=>{
    const base = markCalendarRequest(acknowledge(freshDay(),28),28);
    const draft = {
      ...adjustDraftDuration(draftFromDay(base),10),
      place:1,
      message:notices[1][1],
    };
    const published = publishLogisticsDraft(base,draft);
    expect(published.logistics.revision).toBe(1);
    expect(familyFor(published,28).calendarState).toBe('stale');
    const ics = practiceCalendar(published,locations[published.place]);
    expect(ics).toContain('SEQUENCE:1');
    expect(ics).toContain('DTEND:20261215T175500');
    expect(ics).toContain('LOCATION:Indoor turf');
    expect(ics).toContain('Pickup at Main lobby.');
  });

  it('supports practice cancellation and undo with exact SEQUENCE increments, same UID, and privacy',()=>{
    const base = {
      ...acknowledge(reviewRide(requestRide(freshDay(),12),12),28),
      staffCue:'Private staff coaching note',
      attendanceNote:'Confidential family medical note',
      familyPrompt:'Ask at home about effort',
    };
    const baseIcs = practiceCalendar(base,locations[base.place]);
    const uid = baseIcs.match(/UID:[^\r\n]+/)?.[0];
    expect(uid).toBeTruthy();

    // Cancel practice -> revision 1, STATUS:CANCELLED, same UID, zero private data
    const cancelled = cancelPractice(base);
    expect(cancelled.logistics.cancelled).toBe(true);
    expect(cancelled.logistics.revision).toBe(1);
    expect(cancelPractice(cancelled)).toBe(cancelled); // idempotent, no duplicate notice
    expect(familyFor(cancelled,12).reviewed).toBe(false);
    expect(validLogistics(cancelled)).toBe(true);
    expect(decode(JSON.stringify({day:cancelPractice(freshDay()),role:'Manager'}))).toBeDefined();

    const cancelIcs = practiceCalendar(cancelled,locations[cancelled.place]);
    expect(cancelIcs).toContain(uid!);
    expect(cancelIcs).toContain('SEQUENCE:1');
    expect(cancelIcs).toContain('STATUS:CANCELLED');
    expect(cancelIcs).toContain('SUMMARY:CANCELLED: Harbor Falcons practice (demo)');
    expect(cancelIcs).not.toMatch(/Jordan|Ellis|Alex|Price|Private staff|Confidential|Ask at home/);

    // Undo cancellation -> revision 2, active schedule restored, no STATUS:CANCELLED
    const restored = undoCancelPractice(cancelled);
    expect(restored.logistics.cancelled).toBe(false);
    expect(restored.logistics.revision).toBe(2);
    expect(undoCancelPractice(restored)).toBe(restored); // idempotent
    const restoredIcs = practiceCalendar(restored,locations[restored.place]);
    expect(restoredIcs).toContain(uid!);
    expect(restoredIcs).toContain('SEQUENCE:2');
    expect(restoredIcs).not.toContain('STATUS:CANCELLED');
    expect(restoredIcs).toContain('SUMMARY:Harbor Falcons practice (demo)');
  });

  it('keeps all 24 synthetic households isolated and preserves unrelated acknowledgments',()=>{
    let d = freshDay();
    expect(d.roster).toHaveLength(24);
    d = acknowledge(d,28);
    d = acknowledge(requestRide(d,12),12);
    d = markCalendarRequest(acknowledge(d,18),18);
    d = attendance(d,34,'Going');
    d = reviewRide(d,12);

    // Unrelated household actions must not wipe #28, #12, or #18 acknowledgments
    expect(familyFor(d,28)).toMatchObject({ack:true,ride:false,calendarState:'none'});
    expect(familyFor(d,12)).toMatchObject({ack:true,ride:true,reviewed:true,calendarState:'none'});
    expect(familyFor(d,18)).toMatchObject({ack:true,ride:false,calendarState:'requested'});
    expect(familyFor(d,15)).toMatchObject({ack:false,ride:false,calendarState:'none'});

    const summary = householdSummary(d);
    expect(summary.total).toBe(24);
    expect(summary.acknowledged).toBe(3);
    expect(summary.waitingAck).toBe(21);
    expect(summary.rideRequests).toBe(1);
    expect(summary.ridesReviewed).toBe(1);
    expect(summary.calendarRequested).toBe(1);
  });
});
