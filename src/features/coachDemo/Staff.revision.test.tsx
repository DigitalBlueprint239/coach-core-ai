import React,{useState} from 'react';
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {resolveGeometry,type PlayDocV4} from '../../football-core';
import {flipPlay,setDefense} from '../../football-core/playEditsV4';
import {pathD} from '../playbook2/field/geometry';
import {readInstall} from '../playbook2/v4/useInstall';
import {Plan} from './Staff';
import {FieldSheet} from './FieldSheet';
import {plays} from './catalog';
import {clearDrafts,draftRef,readDraft,saveDraft} from './coachDraftStore';
import {draftCallId,installDraft} from './installedDrafts';
import {freshDay,type Day} from './practice';
import {practicePlay} from './rehearsal';
import {markRep,objectives,POSITION_COACH,prompts,reportStation} from './staffState';

afterEach(()=>{cleanup();clearDrafts();localStorage.clear();});

const base=practicePlay(plays.find(p=>p.id==='slant-flat')!)!;
function choose(play:PlayDocV4,...labels:string[]){
  for(const label of labels){
    const install=readInstall(play);
    const finding=install.check.findings.find(f=>f.options?.includes(label));
    expect(finding).toBeDefined();
    expect(install.answer(finding!,label)).toBe(true);
  }
}
function versions(){
  const one=saveDraft({...flipPlay(base),name:'Summit 21'},{kind:'new'});
  const first=readDraft(one.id)!;
  const day=installDraft(freshDay(),one,{target:4,goal:objectives[1]});
  const two=saveDraft(setDefense(flipPlay(first),'cover-2'),{kind:'stored',...one});
  return {one,two,first,day,id:draftCallId(one),next:draftCallId(two)};
}
const rehearsal=()=>vi.fn<(play:PlayDocV4)=>void>();
const button=(name:string)=>screen.getByRole('button',{name});
const select=(name:string,value:string)=>fireEvent.change(screen.getByRole('combobox',{name}),{target:{value}});
function Station({day,rehearse}:{day:Day;rehearse:(play:PlayDocV4)=>void}){
  const [current,change]=useState(day);
  return <Plan assistant day={current} change={change} rehearse={rehearse} library={vi.fn()}/>;
}
function assertDrawing(container:HTMLElement,play:PlayDocV4){
  expect(container.querySelectorAll('[data-testid="offense-player"]')).toHaveLength(11);
  expect(container.querySelectorAll('[data-testid="defender"]')).toHaveLength(11);
  const routes=resolveGeometry(play).routes;
  expect(routes.length).toBeGreaterThan(0);
  for(const route of routes)
    expect(container.querySelector('[data-testid="route"][data-player="'+route.playerId+'"]')).toHaveAttribute('d',pathD(route.path));
}

describe('staff practice uses the exact saved revision',()=>{
  it('lands on the installed revision and passes the actual saved identity with mirrored routes, even after a new save',()=>{
    const {one,day,id,first}=versions();
    const rehearse=rehearsal();
    const {container}=render(<Plan day={day} change={vi.fn()} library={vi.fn()} rehearse={rehearse} focusInstall={id}/>);
    expect(screen.getByRole('heading',{name:'Team install'})).toHaveFocus();
    expect(screen.getByRole('combobox',{name:'Approved calls'})).toHaveValue(id);
    expect(container).toHaveTextContent('Summit 21 · Rev 1');
    expect(container).toHaveTextContent('Practice still uses Rev 1');
    expect(container).toHaveTextContent('0 of 4 planned reps');
    assertDrawing(container,first);
    fireEvent.click(button('Run in 3D'));
    const [actual]=rehearse.mock.calls[0];
    expect(actual).toEqual(first);
    expect(draftRef(actual)).toEqual(one);
  });
  it('keeps counts, reported goals and rehearsal identity separate for calls with identical names',()=>{
    const {one,two,day,id,next}=versions();
    const both=installDraft(day,two);
    const rehearse=rehearsal();
    render(<Station day={both} rehearse={rehearse}/>);
    expect(screen.getByRole('combobox',{name:'What are you working on?'})).toHaveValue(next);
    expect(screen.queryByRole('button',{name:/Approve|Remove|Add a play/})).toBeNull();
    select('Follow up with','WR');
    fireEvent.click(button('Repeat'));
    select('Station report',prompts[0]);
    expect(screen.getByRole('article',{name:/WR · Summit 21 · Rev 2/})).toHaveTextContent('0 of 1 met');
    fireEvent.click(button('Run in 3D'));
    expect(draftRef(rehearse.mock.calls[0][0])).toEqual(two);
    select('What are you working on?',id);
    expect(button('Undo last rep')).toBeDisabled();
    expect(screen.queryByRole('article',{name:/Rev 2/})).toBeNull();
    fireEvent.click(button('Met goal'));
    select('Station report',prompts[1]);
    expect(screen.getByRole('article',{name:/WR · Summit 21 · Rev 1/})).toHaveTextContent('1 of 1 met');
    fireEvent.click(button('Run in 3D'));
    expect(draftRef(rehearse.mock.calls[1][0])).toEqual(one);
    select('What are you working on?',next);
    expect(screen.getByRole('article',{name:/WR · Summit 21 · Rev 2/})).toHaveTextContent('0 of 1 met');
  });
  it('prints the approved calls with matching routes, coverage reads and revision-specific station totals',()=>{
    const {two,first,day,id}=versions();
    choose(readDraft(two.id)!,'Read CB-S and check SAM inside');
    const both=installDraft(day,two);
    const filed=reportStation(markRep(both,id,'Met','WR'),id,'WR',prompts[0],POSITION_COACH);
    const {container}=render(<FieldSheet day={filed}/>);
    expect(container).toHaveTextContent('WR · Summit 21 · Rev 1');
    expect(container).toHaveTextContent('1 of 4 reps logged · 1 met goal');
    expect(container).toHaveTextContent('0 of 3 reps logged · 0 met goal');
    const printed=container.querySelectorAll<HTMLElement>('.staff-pinned');
    expect(printed).toHaveLength(2);
    assertDrawing(printed[0],first);
    assertDrawing(printed[1],readDraft(two.id)!);
    for(const [index,node] of Array.from(printed).entries()){
      expect(node).toHaveTextContent('Summit 21 · Rev '+(index+1));
      expect(node).toHaveTextContent('Staff example · Cover '+(index===0?3:2));
      expect(within(node).getAllByRole('listitem').length).toBeGreaterThan(0);
      expect(node).toHaveTextContent('Draft — Coach Verify');
    }
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('shows the actual staff choice needed instead of guessing an undecided Cover 2 key',()=>{
    const {two}=versions();
    const {container}=render(<FieldSheet day={installDraft(freshDay(),two)}/>);
    expect(container).toHaveTextContent('Confirm the Cover 2 key before teaching Slant Flat');
    expect(container.querySelector('ol')).toBeNull();
  });
  it('keeps existing counts visible but withdraws diagram, 3D and read when a new staff call conflicts',()=>{
    const {two,next}=versions();
    const saved=readDraft(two.id)!;
    choose(saved,'Read CB-S and check SAM inside');
    const day=markRep(installDraft(freshDay(),two),next,'Met','WR');
    const book=readInstall(saved);
    expect(book.reconsider('slant-flat-cover-2@1')).toBe(true);
    choose(saved,'Linebacker key — hold for a different install');
    const {container}=render(<><Station day={day} rehearse={rehearsal()}/><FieldSheet day={day}/></>);
    expect(container).toHaveTextContent('1 of 3 reps logged · 1 met goal');
    expect(container).toHaveTextContent('Rehearsal paused.');
    expect(container).toHaveTextContent('Print paused.');
    expect(container).not.toHaveTextContent('Staff example · Cover 2');
    expect(container.querySelector('.pb4-sheet')).toBeNull();
    expect(screen.queryByRole('button',{name:'Run in 3D'})).toBeNull();
  });
  it('cannot fall back to a catalog rehearsal or print job when the saved revision disappears',()=>{
    const {day}=versions();
    clearDrafts();
    const {container}=render(<><Plan day={day} change={vi.fn()} library={vi.fn()} rehearse={rehearsal()}/><FieldSheet day={day}/></>);
    expect(container).toHaveTextContent('Rehearsal paused.');
    expect(container).toHaveTextContent('Print paused.');
    expect(container).toHaveTextContent('Summit 21 · Rev 1');
    expect(container.querySelectorAll('.pb4-sheet')).toHaveLength(0);
    expect(screen.queryByRole('button',{name:'Run in 3D'})).toBeNull();
  });
  it('keeps the called handoff distinct from a passing read on the installed run sheet',()=>{
    const zone=practicePlay(plays.find(p=>p.id==='inside-zone@1')!)!;
    choose(zone,'C to MIKE','LT to WILL','Leave DE-W unblocked by design');
    const call=saveDraft({...flipPlay(zone),name:'North 14'},{kind:'new'});
    const day=installDraft(freshDay(),call);
    const {container}=render(<FieldSheet day={day}/>);
    expect(container).toHaveTextContent('North 14 · Rev 1');
    expect(container).toHaveTextContent('called handoff');
    expect(container).not.toHaveTextContent(/give or keep|QB order/i);
  });
});
