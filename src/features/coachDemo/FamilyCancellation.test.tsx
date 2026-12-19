// @vitest-environment jsdom
import React,{useState} from 'react';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,describe,expect,it} from 'vitest';
import {Family,Manager} from './Families';
import {cancelPractice,familyFor,markCalendarRequest,requestRide,reviewRide,undoCancelPractice} from './logistics';
import {attendance,freshDay,type Day} from './practice';

afterEach(cleanup);

function Example({initial}:{initial:Day}) {
  const [day,change]=useState(initial);
  return <>
    <Family day={day} change={change}/>
    <button onClick={()=>change(undoCancelPractice(day))}>Restore schedule</button>
  </>;
}
const active = () => reviewRide(requestRide(attendance(freshDay(),28,'Going'),28),28);

describe('Published cancellation is not an active practice',()=>{
  it('offers acknowledgment and calendar without active arrival promises or a new RSVP',()=>{
    render(<Example initial={cancelPractice(active())}/>);
    for (const name of ['Going','Late','Out']) expect(screen.queryByRole('button',{name})).toBeNull();
    expect(screen.queryByText(/coach is expecting|bring your practice jersey|pickup at/i)).toBeNull();
    expect(screen.queryByRole('checkbox',{name:'Request transportation'})).toBeNull();
    expect(screen.getByRole('link',{name:'Download calendar (cancelled)'})).toBeVisible();
    fireEvent.click(screen.getByRole('button',{name:'Acknowledge cancellation'}));
    expect(screen.getByRole('button',{name:'Update acknowledged'})).toBeVisible();
    fireEvent.click(screen.getByRole('button',{name:'Restore schedule'}));
    expect(screen.getByRole('button',{name:'Going'})).toHaveAttribute('aria-pressed','true');
    expect(screen.getByRole('checkbox',{name:'Request transportation'})).toBeChecked();
    expect(screen.getByText('Waiting for manager review.')).toBeVisible();
    expect(screen.getByRole('button',{name:'Acknowledge update'})).toBeVisible();
  });
  it('keeps ride history but pauses manager review and active arrival totals until republished',()=>{
    const day=cancelPractice(active());
    expect(familyFor(day,28)).toMatchObject({ride:true,reviewed:false});
    const view=render(<Manager day={day} change={()=>{}}/>);
    expect(screen.queryAllByRole('button',{name:/review ride|mark reviewed/i})).toHaveLength(0);
    expect(screen.queryByText(/^\d+ expected$|awaiting RSVP/)).toBeNull();
    expect(screen.getByRole('region',{name:'24-household controls'})).toBeVisible();
    view.rerender(<Manager day={undoCancelPractice(day)} change={()=>{}}/>);
    expect(screen.getByRole('button',{name:'Mark reviewed for Jordan Ellis'})).toBeVisible();
  });
  it('reports calendar requests accurately even when a browser blocks the download',()=>{
    const day=markCalendarRequest(freshDay(),28);
    const view=render(<Manager day={day} change={()=>{}}/>);
    expect(screen.queryByText(/Cal saved/i)).toBeNull();
    expect(screen.getByText(/Calendar requested/)).toBeVisible();
    expect(document.querySelector('.fc-stats')).toHaveTextContent('1 calendar request');
    expect(document.querySelector('.fc-stats')).not.toHaveTextContent('1 calendar requests');
    view.rerender(<Family day={day} change={()=>{}}/>);
    expect(screen.getByText(/Download requested/)).toBeVisible();
    expect(screen.getByText(/check your downloads/i)).toBeVisible();
  });
});
