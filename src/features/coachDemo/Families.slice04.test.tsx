// @vitest-environment jsdom
import React, {useState} from 'react';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,beforeEach,describe,expect,it} from 'vitest';
import {freshDay,locations,type Day} from './practice';
import {
  clearManagerDraft,
  draftFromDay,
  loadManagerDraft,
  practiceCalendar,
  publishLogisticsDraft,
  saveManagerDraft,
} from './logistics';
import {Family,Manager} from './Families';

beforeEach(()=>{
  sessionStorage.clear();
});
afterEach(()=>{
  cleanup();
  sessionStorage.clear();
});

function RoleSwitchHarness({initial,practiceId}:{initial:Day;practiceId?:string}) {
  const [day,setDay] = useState(initial);
  const [role,setRole] = useState<'Manager'|'Parent'>('Manager');
  return <>
    <button type="button" onClick={()=>setRole('Manager')}>Switch Manager</button>
    <button type="button" onClick={()=>setRole('Parent')}>Switch Parent</button>
    <button type="button" onClick={()=>setDay(prev=>publishLogisticsDraft(prev,{...draftFromDay(prev),place:2}))}>External publish</button>
    <button type="button" onClick={()=>setDay(freshDay())}>Reset demo</button>
    <output data-testid="rev">{day.logistics.revision}</output>
    <output data-testid="ics">{practiceCalendar(day,locations[day.place])}</output>
    {role==='Manager' ? <Manager day={day} change={setDay} practiceId={practiceId}/> : <Family day={day} change={setDay}/>}
  </>;
}

describe('Slice 04 · Manager per-practice draft persistence & stale-revision protection',()=>{
  it('persists unpublished Manager draft across role switch and remount/reload with zero Parent leakage',()=>{
    const {unmount} = render(<RoleSwitchHarness initial={freshDay()} practiceId="practice-A"/>);

    fireEvent.click(screen.getByRole('button',{name:/\+5 min/i}));
    fireEvent.change(screen.getByLabelText('Location'),{target:{value:'1'}});
    expect(screen.getByText(/Draft — not sent to families yet/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button',{name:'Switch Parent'}));
    expect(screen.queryByText(/Indoor turf/i)).toBeNull();
    expect(screen.queryByText(/5:50 PM/i)).toBeNull();
    expect(screen.getByText(/5:45 PM/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button',{name:'Switch Manager'}));
    expect(screen.getByText(/Draft — not sent to families yet/i)).toBeTruthy();
    expect((screen.getByLabelText('Location') as HTMLSelectElement).value).toBe('1');
    expect((screen.getByRole('button',{name:/Publish update to families/i}) as HTMLButtonElement).disabled).toBe(false);

    unmount();
    render(<RoleSwitchHarness initial={freshDay()} practiceId="practice-A"/>);
    expect(screen.getByText(/Draft — not sent to families yet/i)).toBeTruthy();
    expect((screen.getByLabelText('Location') as HTMLSelectElement).value).toBe('1');
  });

  it('scopes drafts per practice so Practice A draft never leaks into Practice B',()=>{
    const d = freshDay();
    saveManagerDraft({...draftFromDay(d),place:1,duration:80},0,'practice-A');
    expect(loadManagerDraft('practice-A')?.draft.place).toBe(1);
    expect(loadManagerDraft('practice-B')).toBeUndefined();

    render(<RoleSwitchHarness initial={d} practiceId="practice-B"/>);
    expect((screen.getByLabelText('Location') as HTMLSelectElement).value).toBe('0');
    expect((screen.getByRole('button',{name:/Publish update to families/i}) as HTMLButtonElement).disabled).toBe(true);
    clearManagerDraft('practice-A');
  });

  it('clears stored draft on Discard, Publish, and Reset',()=>{
    render(<RoleSwitchHarness initial={freshDay()} practiceId="practice-C"/>);

    fireEvent.click(screen.getByRole('button',{name:/\+5 min/i}));
    expect(loadManagerDraft('practice-C')).toBeTruthy();

    fireEvent.click(screen.getByRole('button',{name:/Discard draft/i}));
    expect(loadManagerDraft('practice-C')).toBeUndefined();

    fireEvent.click(screen.getByRole('button',{name:/\+5 min/i}));
    fireEvent.click(screen.getByRole('button',{name:/Publish update to families/i}));
    expect(loadManagerDraft('practice-C')).toBeUndefined();
    expect(screen.getByTestId('rev').textContent).toBe('1');
    expect(screen.getByTestId('ics').textContent).toContain('SEQUENCE:1');

    fireEvent.click(screen.getByRole('button',{name:/\+5 min/i}));
    expect(loadManagerDraft('practice-C')).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Reset demo'}));
    expect(loadManagerDraft('practice-C')).toBeUndefined();
    expect(screen.getByTestId('rev').textContent).toBe('0');
  });

  it('blocks stale publish when published revision advances underneath an open draft',()=>{
    render(<RoleSwitchHarness initial={freshDay()} practiceId="practice-D"/>);
    fireEvent.click(screen.getByRole('button',{name:/\+5 min/i}));

    fireEvent.click(screen.getByRole('button',{name:'External publish'}));
    expect(screen.getByTestId('rev').textContent).toBe('1');

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toMatch(/newer update|revision/i);
    expect((screen.getByRole('button',{name:/Publish update to families/i}) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button',{name:/Reload latest notice/i}));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(loadManagerDraft('practice-D')).toBeUndefined();
  });
});
