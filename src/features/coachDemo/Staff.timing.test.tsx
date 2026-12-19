import React from 'react';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {Plan} from './Staff';
import {freshDay,type Day} from './practice';
import {acknowledge,familyFor} from './logistics';
import {togglePeriod} from './staffState';

afterEach(cleanup);
const button=(name:string)=>screen.getByRole('button',{name});
const click=(name:string)=>fireEvent.click(button(name));
function draft(){
  const initial=acknowledge(acknowledge(freshDay(),28),12);
  const change=vi.fn<(day:Day)=>void>();
  const view=(day:Day,assistant=false)=><Plan day={day} assistant={assistant} change={change} rehearse={vi.fn()} library={vi.fn()}/>;
  const {rerender}=render(view(initial));
  click('Edit times');
  click('Extend Team warm-up');
  return {initial,change,update:(day:Day,assistant=false)=>rerender(view(day,assistant))};
}

describe('private practice timing',()=>{
  it('keeps a +5/-5 reversal and cancellation private for both households',()=>{
    const {initial,change}=draft();
    expect(screen.getByText(/Private draft · 80 min · Pickup at 5:50 PM/)).toBeVisible();
    expect(screen.getByText('Pickup at 5:45 PM')).toBeVisible();
    click('Shorten Team warm-up');
    expect(button('Apply times')).toBeDisabled();
    click('Extend Review');
    click('Cancel');
    expect(change).not.toHaveBeenCalled();
    expect(screen.queryByText(/Private draft/)).toBeNull();
    expect(initial.mins).toEqual([10,15,15,25,10]);
    expect([28,12].every(n=>familyFor(initial,n).ack)).toBe(true);
  });
  it('publishes only the final pickup time, preserving unrelated staff work and requesting fresh acknowledgments',()=>{
    const {initial,change,update}=draft();
    click('Extend Review');
    update({...initial,staffCue:'Updated during editing'});
    expect(change).not.toHaveBeenCalled();
    click('Apply times');
    expect(change).toHaveBeenCalledTimes(1);
    const day=change.mock.calls[0][0];
    expect(day.mins).toEqual([15,15,15,25,15]);
    expect(day.staffCue).toBe('Updated during editing');
    expect(day.logistics.revision).toBe(1);
    for(const n of [12,28]) expect(familyFor(day,n)).toMatchObject({ack:false,previous:{duration:75}});
    const confirmed=acknowledge(day,28);
    expect(familyFor(confirmed,28).ack).toBe(true);
    expect(familyFor(confirmed,12).ack).toBe(false);
  });
  it('can move five minutes between periods without requiring new confirmations',()=>{
    const {change}=draft();
    click('Shorten Review');
    click('Apply times');
    const day=change.mock.calls[0][0];
    expect(day.mins).toEqual([15,15,15,25,5]);
    expect(day.logistics.revision).toBe(0);
    expect([28,12].every(n=>familyFor(day,n).ack)).toBe(true);
  });
  it('discards stale edits when changing role, completing a period or replacing the schedule',()=>{
    const {initial,change,update}=draft();
    update(initial,true);
    expect(screen.queryByRole('button',{name:'Apply times'})).toBeNull();
    update(initial);
    click('Edit times');
    expect(button('Apply times')).toBeDisabled();
    click('Extend Team warm-up');
    expect(button('Complete Team warm-up')).toBeDisabled();
    const complete=togglePeriod(initial,0);
    update(complete);
    expect(screen.queryByRole('button',{name:'Apply times'})).toBeNull();
    click('Edit times');
    expect(button('Extend Team warm-up')).toBeDisabled();
    click('Extend Review');
    update({...complete,mins:[10,10,10,10,10]});
    expect(screen.queryByRole('button',{name:'Apply times'})).toBeNull();
    expect(change).not.toHaveBeenCalled();
  });
});
