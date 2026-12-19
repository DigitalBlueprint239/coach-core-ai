import React from 'react';
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {plays} from './catalog';
import {practicePlay} from './rehearsal';
import {PracticeCalls} from './PracticeCalls';
import {Plan} from './Staff';
import {freshDay} from './practice';
import {objectives,submitCall} from './staffState';

afterEach(()=>{cleanup();localStorage.clear();sessionStorage.clear();});
const setup=(id?:string)=>{
  const day=freshDay();
  return {day:id?submitCall(day,id,{mirror:false,goal:objectives[0],target:3},false):day,
    library:vi.fn(),change:vi.fn(),rehearse:vi.fn()};
};
describe('Practice teaching on an empty browser',()=>{
  it('opens the installation step and offers a way to add the first play',()=>{
    const props=setup();
    render(<Plan {...props} focusInstall reviewCalls/>);
    expect(screen.getByRole('heading',{name:'Team install'})).toHaveFocus();
    fireEvent.click(screen.getByRole('button',{name:'Add a play'}));
    expect(props.library).toHaveBeenCalledOnce();
  });
  it('shows the actual blocking decisions and waits for both climbs on a called handoff',()=>{
    const props=setup('inside-zone@1');
    render(<Plan {...props} focusInstall="inside-zone@1" reviewCalls/>);
    const run=screen.getByRole('button',{name:'Run in 3D'});
    expect(run).toBeDisabled();
    const decisions=screen.getByRole('region',{name:'Coach decisions'});
    expect(decisions).toHaveTextContent('DE-W');
    fireEvent.click(screen.getByText(/Teaching rules · Inside Zone/));
    fireEvent.click(screen.getByRole('button',{name:'Youth / HS Simple'}));
    fireEvent.click(within(decisions).getByRole('button',{name:'C to MIKE'}));
    expect(run).toBeDisabled();
    fireEvent.click(within(decisions).getByRole('button',{name:'LT to WILL'}));
    expect(run).toBeEnabled();
    expect(props.rehearse).not.toHaveBeenCalled();
    expect(props.change).not.toHaveBeenCalled();
  });
  it('takes the QB to each missing decision in this lesson without selecting it for the coach',()=>{
    const play=practicePlay(plays.find(p=>p.id==='inside-zone@1')!)!;
    render(<PracticeCalls play={play} position="QB"/>);
    const missing=screen.getByRole('group',{name:'Missing QB calls'});
    const review=(label:string,choice:string)=>{
      fireEvent.click(within(missing).getByRole('button',{name:label}));
      const picker=screen.getByRole('combobox',{name:'Call · '+label});
      expect(picker).toHaveFocus();
      expect(picker).toHaveValue('');
      fireEvent.change(picker,{target:{value:choice}});
      expect(within(missing).queryByRole('button',{name:label})).toBeNull();
    };
    review('Quarterback decision','none_called_give');
    review('Back’s first landmark','playside_guard_outside_hip');
    expect(screen.queryByRole('button',{name:/Approve lesson/})).toBeNull();
  });
  it('keeps the staff editor out of read-only practice',()=>{
    render(<Plan {...setup('inside-zone@1')}/>);
    expect(screen.getByRole('button',{name:'Run in 3D'})).toBeDisabled();
    expect(screen.queryByText(/Teaching rules · Inside Zone/)).toBeNull();
    expect(screen.queryByText('C to MIKE')).toBeNull();
  });
});
