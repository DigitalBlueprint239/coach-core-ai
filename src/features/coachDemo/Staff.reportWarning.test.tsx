import React,{useState} from 'react';
import {cleanup,render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {Plan} from './Staff';
import {FieldSheet} from './FieldSheet';
import {freshDay} from './practice';
import {markRep,periodKey,POSITION_COACH,prompts,replyToStation,reportStation,responses} from './staffState';

afterEach(cleanup);
const activity=periodKey(1);
const filed=()=>replyToStation(reportStation(markRep(freshDay(),activity,'Met','WR'),activity,'WR',prompts[0],POSITION_COACH),responses[1]);
function Demo({initial=filed()}){
  const [day,change]=useState(initial);
  const [assistant,switchRole]=useState(true);
  return <>
    <button onClick={()=>switchRole(!assistant)}>Switch role</button>
    <Plan day={day} change={change} assistant={assistant} rehearse={vi.fn()} library={vi.fn()}/>
  </>;
}

describe('station report safety',()=>{
  it('shows the existing response with no overwrite warning and isolates both group views',async()=>{
    const user=userEvent.setup();
    render(<Demo/>);
    expect(screen.queryByRole('note')).toBeNull();
    expect(screen.getByText('Head coach · '+responses[1])).toBeInTheDocument();
    const groups=screen.getByRole('combobox',{name:'Follow up with'});
    await user.selectOptions(groups,'QB');
    expect(screen.queryByText('Head coach · '+responses[1])).toBeNull();
    expect(screen.getByText('0 logged')).toBeInTheDocument();
    expect(screen.getByRole('button',{name:'Undo last rep'})).toBeDisabled();
    await user.click(screen.getByRole('button',{name:'Repeat'}));
    await user.selectOptions(screen.getByRole('combobox',{name:'Station report'}),prompts[1]);
    expect(screen.getByText('0 of 1 met the goal at report time.')).toBeInTheDocument();
    await user.selectOptions(groups,'WR');
    expect(screen.getByText('Head coach · '+responses[1])).toBeInTheDocument();
    expect(screen.getByText('1 of 1 met the goal at report time.')).toBeInTheDocument();
  });
  it('refresh shows the original counts and reply in history, with a fresh unanswered report',async()=>{
    const user=userEvent.setup();
    render(<Demo initial={markRep(filed(),activity,'Repeat','WR')}/>);
    await user.click(screen.getByRole('button',{name:'Refresh rep counts'}));
    expect(screen.getByText('Waiting for head coach')).toBeInTheDocument();
    expect(screen.getByText('1 of 2 met the goal at report time.')).toBeInTheDocument();
    await user.click(screen.getByText('Earlier reports and replies · WR'));
    expect(screen.getByText('Head coach reply to 1 of 1 · '+responses[1])).toBeVisible();
  });
  it('addresses a reply by report ID and prints all current reports',async()=>{
    const user=userEvent.setup();
    const qb=reportStation(markRep(filed(),activity,'Repeat','QB'),activity,'QB',prompts[1],POSITION_COACH);
    const ol=reportStation(markRep(qb,activity,'Met','OL'),activity,'OL',prompts[2],POSITION_COACH);
    const ui=render(<Demo initial={ol}/>);
    await user.click(screen.getByRole('button',{name:'Switch role'}));
    for(const [group,response] of [['OL',responses[2]],['QB',responses[3]]]){
      const card=within(screen.getByRole('article',{name:new RegExp('^'+group+' ·')}));
      await user.selectOptions(card.getByRole('combobox',{name:'Next step'}),response);
      await user.click(card.getByRole('button',{name:'Confirm next step'}));
      expect(card.getByText('Head coach · '+response)).toBeInTheDocument();
    }
    expect(screen.getByText('0 awaiting reply')).toBeInTheDocument();
    ui.unmount();
    render(<FieldSheet day={ol}/>);
    for(const group of ['WR','QB','OL'])expect(screen.getByText(group+' · Individual skills')).toBeInTheDocument();
    expect(screen.getByText(new RegExp(responses[1]))).toBeInTheDocument();
  });
});
