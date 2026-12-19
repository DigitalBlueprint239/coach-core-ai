// @vitest-environment jsdom
import React, {useState} from 'react';
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {afterEach,describe,expect,it} from 'vitest';
import {freshDay,locations,type Day} from './practice';
import {acknowledge,familyFor,practiceCalendar,requestRide} from './logistics';
import {Family,Manager} from './Families';

afterEach(cleanup);

function Harness({initial,view}:{initial:Day;view:'Manager'|'Family'}) {
  const [day,setDay] = useState(initial);
  return <>
    <output data-testid="rev">{day.logistics.revision}</output>
    <output data-testid="cancelled">{String(!!day.logistics.cancelled)}</output>
    <output data-testid="ics">{practiceCalendar(day,locations[day.place])}</output>
    {view==='Manager' ? <Manager day={day} change={setDay}/> : <Family day={day} change={setDay}/>}
  </>;
}

describe('Build 01 · Families & Manager UI workflows',()=>{
  it('working control: Family renders schedule, Going/Late/Out, acknowledge, ride, and calendar',()=>{
    render(<Harness initial={freshDay()} view="Family"/>);
    expect(screen.getByText('Tuesday, December 15')).toBeTruthy();
    expect(screen.getByRole('button',{name:'Going'})).toBeTruthy();
    expect(screen.getByRole('button',{name:'Out'})).toBeTruthy();
    expect(screen.getByRole('button',{name:/Acknowledge update/i})).toBeTruthy();
    expect(screen.getByRole('checkbox',{name:/Request transportation/i})).toBeTruthy();
    expect(screen.getByRole('link',{name:/Download calendar/i})).toBeTruthy();
  });

  it('keeps +5/-5 timing changes private in Manager draft until published once (SEQUENCE +1)',()=>{
    render(<Harness initial={acknowledge(freshDay(),28)} view="Manager"/>);
    const plus = screen.getByRole('button',{name:/\+5 min/i});
    const minus = screen.getByRole('button',{name:/−5 min|-5 min/i});

    // Draft +5, +5, -5 -> net +5 min, still private
    fireEvent.click(plus);
    fireEvent.click(plus);
    fireEvent.click(minus);
    expect(screen.getByText(/Draft — not sent to families yet/i)).toBeTruthy();
    expect(screen.getByTestId('rev').textContent).toBe('0');
    expect(screen.getByTestId('ics').textContent).toContain('SEQUENCE:0');

    // Publish once -> revision 1, SEQUENCE:1
    const publishBtn = screen.getByRole('button',{name:/Publish update to families/i});
    expect((publishBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(publishBtn);
    expect(screen.getByTestId('rev').textContent).toBe('1');
    expect(screen.getByTestId('ics').textContent).toContain('SEQUENCE:1');
    expect(screen.getByTestId('ics').textContent).toContain('DTEND:20261215T175000');

    // No-op draft (+5 then -5) keeps Publish disabled
    fireEvent.click(plus);
    fireEvent.click(minus);
    expect((screen.getByRole('button',{name:/Publish update to families/i}) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('rev').textContent).toBe('1');
  });

  it('supports practice cancellation and undo from Manager with clear state and single publish per step',()=>{
    render(<Harness initial={freshDay()} view="Manager"/>);
    fireEvent.click(screen.getByRole('button',{name:/Cancel practice/i}));
    expect(screen.getByText(/Draft — not sent to families yet/i)).toBeTruthy();
    expect(screen.getByTestId('rev').textContent).toBe('0');

    fireEvent.click(screen.getByRole('button',{name:/Publish update to families/i}));
    expect(screen.getByTestId('rev').textContent).toBe('1');
    expect(screen.getByTestId('cancelled').textContent).toBe('true');
    expect(screen.getByTestId('ics').textContent).toContain('STATUS:CANCELLED');

    fireEvent.click(screen.getByRole('button',{name:/Undo cancellation/i}));
    fireEvent.click(screen.getByRole('button',{name:/Publish update to families/i}));
    expect(screen.getByTestId('rev').textContent).toBe('2');
    expect(screen.getByTestId('cancelled').textContent).toBe('false');
    expect(screen.getByTestId('ics').textContent).not.toContain('STATUS:CANCELLED');
  });

  it('shows 24-household controls, filters, and explicit offline synthetic limits in Manager',()=>{
    const d = requestRide(acknowledge(freshDay(),28),12);
    render(<Harness initial={d} view="Manager"/>);
    const panel = screen.getByRole('region',{name:/24-household controls/i});
    expect(within(panel).getByText(/24 households/i)).toBeTruthy();
    expect(within(panel).getByText(/Offline synthetic/i)).toBeTruthy();
    fireEvent.click(within(panel).getByRole('button',{name:/Ride requests/i}));
    expect(within(panel).getByText(/Alex Price/i)).toBeTruthy();
    expect(within(panel).queryByText(/Jordan Ellis/i)).toBeNull();
  });

  it('keeps each synthetic household isolated in Family view and supports Undo Out without losing ack',()=>{
    let d = acknowledge(requestRide(freshDay(),28),28);
    d = {
      ...acknowledge(d,12),
      selected:12,
      staffCue:'SECRET_STAFF_CUE_XYZ',
      attendanceNote:'SECRET_ATTENDANCE_NOTE_XYZ',
    };
    const {container} = render(<Harness initial={d} view="Family"/>);
    const text = container.textContent || '';
    expect(text).toContain('Alex');
    expect(text).not.toContain('Jordan');
    expect(text).not.toContain('Ellis');
    expect(text).not.toContain('SECRET_STAFF_CUE_XYZ');
    expect(text).not.toContain('SECRET_ATTENDANCE_NOTE_XYZ');

    // Choose Out then Undo Out even without a ride request
    fireEvent.click(screen.getByRole('button',{name:'Out'}));
    const undoBtn = screen.getByRole('button',{name:/Undo Out/i});
    fireEvent.click(undoBtn);
    expect(screen.getByRole('button',{name:'Going'}).getAttribute('aria-pressed')).toBe('true');
    // Unrelated #28 acknowledgment remains intact
    expect(familyFor(d,28).ack).toBe(true);
  });
});
