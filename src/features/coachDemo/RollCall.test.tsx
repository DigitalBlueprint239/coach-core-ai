// @vitest-environment jsdom
import React,{useState} from 'react';
import {cleanup,render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {checkIn,freshDay,type Day} from './practice';
import {Roster} from './Team';

afterEach(cleanup);

function setup(){
  const user=userEvent.setup(),focusOn=vi.fn(),initial=freshDay();
  const changes:Day[]=[];
  function Fixture(){
    const [day,setDay]=useState(initial);
    return <Roster day={day} initial="Not checked in" focusOn={focusOn}
      change={value=>{changes.push(value);setDay(value);}}/>;
  }
  render(<Fixture/>);
  return {user,focusOn,changes,initial};
}
const find=()=>screen.getByRole('searchbox',{name:'Find a player'});
const button=(name:string|RegExp)=>screen.getByRole('button',{name});
const roster=()=>within(screen.getByRole('group',{name:'Check in arrivals'})).getAllByRole('button');

describe('Quick roll call',()=>{
  it('keeps the player and keyboard focus in place through check-in and undo without changing RSVP or opening film',async()=>{
    const {user,focusOn,initial,changes}=setup();
    await user.click(button('Quick roll call'));
    const original=roster();
    expect(original).toHaveLength(24);
    const jordan=original[0];
    jordan.focus();
    await user.keyboard('{Enter}');
    expect(roster()[0]).toBe(jordan);
    expect(jordan).toHaveFocus();
    expect(jordan).toHaveAccessibleName(/Undo check-in for Jordan/);
    expect(jordan).toHaveAttribute('aria-pressed','true');
    expect(changes[0]).toEqual(checkIn(initial,28));
    expect(screen.getByRole('status')).toHaveTextContent('1 checked in · 20 expected arrivals left');
    await user.keyboard(' ');
    expect(changes[1].roster).toEqual(initial.roster);
    expect(roster()[1]).toBe(original[1]);
    expect(jordan).toHaveFocus();
    await user.tab();
    expect(original[1]).toHaveFocus();
    expect(focusOn).not.toHaveBeenCalled();
  });
  it('counts Going and Late arrivals without treating Out or unanswered RSVPs as expected',async()=>{
    const {user,changes}=setup();
    await user.click(button('Quick roll call'));
    for(const name of ['Alex Price','Cameron Kim','Charlie Moore','Jordan Ellis']){
      await user.click(button(new RegExp('Check in '+name)));
    }
    expect(screen.getByRole('status')).toHaveTextContent('4 checked in · 18 expected arrivals left');
    expect(changes.at(-1)!.roster.find(p=>p.name==='Charlie Moore')).toMatchObject({status:'Out',present:true});
    await user.click(button('Full roster'));
    expect(screen.getByLabelText('Roster filter')).toHaveValue('Not checked in');
    expect(screen.getByRole('status')).toHaveTextContent('Showing 20 of 24 players');
    await user.selectOptions(screen.getByLabelText('Roster filter'),'RSVP discrepancy');
    expect(button(/Here · Charlie Moore/)).toBeVisible();
  });
  it('allows a jersey or name, recovers from a miss, and keeps full-roster filters and search separate',async()=>{
    const {user,changes}=setup();
    await user.type(find(),'Alex');
    await user.selectOptions(screen.getByLabelText('Position group'),'QB');
    await user.click(button('Quick roll call'));
    expect(find()).toHaveValue('');
    await user.type(find(),'# 34');
    expect(roster()).toHaveLength(1);
    expect(roster()[0]).toHaveAccessibleName(/Charlie Moore/);
    await user.keyboard('{Escape}');
    expect(find()).toHaveFocus();
    expect(roster()).toHaveLength(24);
    await user.type(find(),'none');
    expect(screen.getByText(/No match/)).toBeVisible();
    await user.click(button('Clear search'));
    expect(find()).toHaveFocus();
    expect(roster()).toHaveLength(24);
    await user.type(find(),'Moore');
    expect(roster()).toHaveLength(1);
    await user.click(button('Back to full roster'));
    expect(button('Quick roll call')).toHaveFocus();
    expect(find()).toHaveValue('Alex');
    expect(screen.getByLabelText('Position group')).toHaveValue('QB');
    expect(changes).toEqual([]);
  });
});
