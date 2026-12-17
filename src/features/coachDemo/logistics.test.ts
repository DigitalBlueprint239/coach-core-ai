// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {adjust,attendance,checkIn,freshDay,going,locations,movePractice} from './practice';
import {acknowledge,clearRide,familyFor,markCalendarRequest,notices,practiceCalendar,requestRide,reviewRide,rideRequests,validLogistics} from './logistics';

describe('family and team logistics',()=>{
  it('keeps transport and notice receipts separate for all 24 households',()=>{
    const d = freshDay();
    const a = acknowledge(requestRide(d,28),28);
    expect(a.ride && a.ack).toBe(true);
    expect(familyFor(a,12)).toMatchObject({ride:false,ack:false});
    const b = acknowledge(requestRide(a,12),12);
    const both = reviewRide(b,12);
    expect(rideRequests(both).map(p=>p.number)).toEqual([28,12]);
    expect(familyFor(both,12)).toMatchObject({ride:true,ack:true,reviewed:true});
    expect(familyFor(both,28)).toMatchObject({ride:true,ack:true,reviewed:false});
    expect(both.roster.filter(p=>familyFor(both,p.number).ack).length).toBe(2);
    expect(d).toEqual(freshDay());
    expect(going(both)).toBe(going(d));
  });

  it('shows cumulative changes from the last receipt and keeps the RSVP through schedule edits',()=>{
    const d = attendance(freshDay(),28,'Going');
    const first = movePractice(acknowledge(d,28),1,'Photo day');
    const seen = acknowledge(first,12);
    const second = adjust(seen,1,5);
    expect(familyFor(second,28)).toMatchObject({ack:false,previous:{place:0,duration:75,message:d.message}});
    expect(familyFor(second,12)).toMatchObject({ack:false,previous:{place:1,duration:75,message:'Photo day'}});
    expect(familyFor(second,18)).toMatchObject({ack:false,previous:{place:0,duration:75}});
    expect(second.roster).toEqual(d.roster);
    expect(second.logistics.revision).toBe(2);
    const a = acknowledge(second,28);
    expect(familyFor(a,28)).toMatchObject({ack:true,previous:undefined});
    expect(familyFor(a,12).ack).toBe(false);
    expect(movePractice(a,a.place,a.message)).toBe(a);
    expect(adjust(a,0,0).ack).toBe(true);
  });

  it.each([28,12])('withdraws requests cleanly, clears stale reviews and preserves receipts for #%i',number=>{
    const d = acknowledge(requestRide(freshDay(),number),number);
    expect(familyFor(reviewRide(reviewRide(d,number),number),number).reviewed).toBe(false);
    const reviewed = reviewRide(d,number);
    expect(familyFor(reviewed,number).reviewed).toBe(true);
    const no = attendance(reviewed,number,'Out');
    expect(requestRide(no,number)).toBe(no);
    expect(reviewRide(no,number)).toBe(no);
    expect(familyFor(no,number)).toMatchObject({ride:false,reviewed:false,ack:true});
    expect(familyFor(requestRide(attendance(no,number,'Late'),number),number).reviewed).toBe(false);
    const cancelled = clearRide(reviewed,number);
    expect(rideRequests(cancelled)).toHaveLength(0);
    expect(familyFor(requestRide(cancelled,number),number)).toMatchObject({ride:true,reviewed:false});
    expect(familyFor(acknowledge(cancelled,number),number).ack).toBe(true);
  });

  it('reopens reviews on time or venue changes, and retains them on notice-only changes',()=>{
    const d = reviewRide(requestRide(freshDay(),12),12);
    const note = movePractice(d,0,'Bring both jerseys.');
    expect(familyFor(note,12).reviewed).toBe(true);
    for (const next of [adjust(note,0,5),movePractice(note,1,note.message)]) {
      expect(familyFor(next,12)).toMatchObject({ride:true,reviewed:false});
    }
    expect(familyFor(note,12).reviewed).toBe(true);
  });

  it('rejects updates for an unknown jersey',()=>{
    const d = freshDay();
    for (const action of [acknowledge,requestRide,clearRide,reviewRide,markCalendarRequest]) expect(action(d,404)).toBe(d);
  });

  it('reopens only the field tasks that need a fresh check',()=>{
    const d = {...freshDay(),tasks:[true,true,true,true]};
    expect(movePractice(d,1,d.message).tasks).toEqual([true,false,false,true]);
    expect(adjust(d,1,5).tasks).toEqual([true,true,false,true]);
    expect(movePractice(d,0,'Photo day').tasks).toEqual(d.tasks);
    expect(attendance(d,28,'Going').tasks).toEqual([true,true,true,false]);
    expect(checkIn(d,28).tasks).toEqual([true,true,true,false]);
    expect(d.tasks.every(Boolean)).toBe(true);
  });

  it('restores valid family snapshots and rejects malformed, unknown or future entries',()=>{
    const seen = acknowledge(requestRide(freshDay(),28),28);
    const d = acknowledge(movePractice(seen,2,notices[1][1]),12);
    expect(validLogistics(freshDay())).toBe(true);
    expect(validLogistics(JSON.parse(JSON.stringify(d)))).toBe(true);
    expect(validLogistics({...d,message:'Staff conversation'})).toBe(false);
    const logistics = d.logistics;
    expect(validLogistics({...d,logistics:{...logistics,revision:-1}})).toBe(false);
    expect(validLogistics({...d,logistics:{...logistics,households:{77:{}}}})).toBe(false);
    const future = {...logistics.households[12],acknowledged:2};
    expect(validLogistics({...d,logistics:{...logistics,households:{12:future}}})).toBe(false);
  });

  it('exports the latest local schedule and gate without player or staff information',()=>{
    const d = {...freshDay(),familyPrompt:'Family-only question',staffCue:'Private notes'};
    const next = adjust(movePractice(d,1,'Photo day'),1,5);
    const stamp = new Date('2026-12-13T21:33:54.000Z');
    const first = practiceCalendar(d,locations[d.place],stamp);
    const calendar = practiceCalendar(next,locations[next.place],stamp);
    expect(first).toContain('DTEND:20261215T174500');
    expect(first).toContain('Pickup at West gate');
    expect(first.match(/UID:.+/)?.[0]).toEqual(calendar.match(/UID:.+/)?.[0]);
    expect(calendar).toContain('DTSTAMP:20261213T213354Z');
    expect(calendar).toContain('SEQUENCE:2');
    expect(calendar).toContain('DTSTART:20261215T163000');
    expect(calendar).toContain('DTEND:20261215T175000');
    expect(calendar).toContain('LOCATION:Indoor turf');
    expect(calendar).toContain('Pickup at Main lobby. Photo day');
    expect(calendar).not.toMatch(/Ellis|Family-only|Private notes|West gate/);
    expect(calendar.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it.each([28,12])('keeps calendar requests separate from family confirmation for #%i',number=>{
    const d = freshDay();
    const exported = markCalendarRequest(d,number);
    expect(familyFor(exported,number)).toMatchObject({calendarState:'requested',ack:false});
    expect(markCalendarRequest(exported,number)).toBe(exported);
    const revised = adjust(movePractice(exported,1,d.message),1,5);
    const seen = acknowledge(revised,number);
    expect(familyFor(seen,number)).toMatchObject({calendarState:'stale',ack:true});
    expect(familyFor(seen,34).calendarState).toBe('none');
    expect(validLogistics(JSON.parse(JSON.stringify(seen)))).toBe(true);
    const replacement = markCalendarRequest(seen,number);
    expect(familyFor(replacement,number)).toMatchObject({calendarState:'requested',ack:true});
    expect(familyFor(movePractice(replacement,1,notices[1][1]),number).calendarState).toBe('stale');
    expect(familyFor(d,number).calendarState).toBe('none');
  });

  it.each([-1,.5,3,Infinity])('rejects malformed or future calendar versions (%s)',calendarRequest=>{
    const d = freshDay();
    d.logistics.households[28]={calendarRequest};
    expect(validLogistics(d)).toBe(false);
  });

  it('escapes delimiters, prevents extra properties and folds UTF-8 calendar lines',()=>{
    const d = {...freshDay(),message:'Line, one; \\two\r\nATTENDEE:fake '+ 'é'.repeat(80)};
    const file = practiceCalendar(d,locations[d.place]);
    expect(file).not.toContain('\r\nATTENDEE');
    const text = file.replace(/\r\n /g,'');
    expect(text).toContain('Line\\, one\\; \\\\two\\nATTENDEE:fake '+ 'é'.repeat(80));
    for (const line of file.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
});
