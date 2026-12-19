// @vitest-environment jsdom
import React from 'react';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {plays} from '../../../coachDemo/catalog';
import {practicePlay} from '../../../coachDemo/rehearsal';
import {newZoneRehearsal} from '../../../../football-core/zoneRehearsal';
import {RehearsalDialog} from '../RehearsalDialog';
import type {FieldSceneProps} from '../scene/FieldScene';

vi.mock('../scene/FieldScene',()=>({
  default:({onReady}:FieldSceneProps)=><button type="button" onClick={onReady}>Scene ready</button>,
}));
afterEach(()=>{cleanup();localStorage.clear();sessionStorage.clear();});
const play=practicePlay(plays.find(p=>p.id==='slant-flat')!)!;
const qb=play.players.find(p=>p.role==='QB')!.id;
const x=play.players.find(p=>p.role==='X')!.id;
const button=(name:string)=>screen.getByRole('button',{name});
const click=(name:string)=>fireEvent.click(button(name));
const player=()=>screen.getByRole('combobox',{name:'Inspect a player'});
const moment=()=>screen.getByRole('combobox',{name:'Jump to a moment'});
const label='Prepare lesson',add='Add moment to practice';
function open(props:Partial<React.ComponentProps<typeof RehearsalDialog>>={}){
  const onPin=vi.fn();
  render(<RehearsalDialog simple context="My plays" play={play} initialPlayer={x}
    initialTime={.78} onClose={vi.fn()} onPin={onPin} {...props}/>);
  return onPin;
}

it('pauses the saved play and focuses the existing controls without adding a draft until requested',()=>{
  const onPin=open();
  click('Play rehearsal');
  expect(button('Pause rehearsal')).toBeEnabled();
  click(label);
  expect(button('Play rehearsal')).toBeEnabled();
  expect(button('Inspect')).toHaveAttribute('aria-pressed','true');
  expect(player()).toHaveFocus();
  expect(player()).toHaveValue('o/'+x);
  expect(screen.getByLabelText('Rehearsal time')).toHaveValue('0.78');
  expect(screen.getByText('Draft only. Approve for a named player in Practice.')).toBeVisible();
  expect(screen.queryByRole('button',{name:/approve/i})).toBeNull();
  fireEvent.change(player(),{target:{value:'o/'+qb}});
  const read=Array.from((moment() as HTMLSelectElement).options).find(o=>o.text.startsWith('Read · '))!;
  fireEvent.change(moment(),{target:{value:read.value}});
  expect(onPin).not.toHaveBeenCalled();
  click(add);
  expect(onPin).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({time:1.06,selected:qb,three:false,teaching:false}));
});

it('retains the assignment, camera and clock when opened from a loaded installed 3D play',async()=>{
  const onPin=open({cinema:true,staffControls:false,context:'Team install',initialCamera:'receiver'});
  expect(button(label)).toBeDisabled();
  fireEvent.click(await screen.findByText('Scene ready'));
  click('Inspect');
  const defender=play.defense!.defenders.find(p=>p.role==='MIKE')!.id;
  fireEvent.change(player(),{target:{value:'d/'+defender}});
  click(label);
  expect(player()).toHaveValue('d/'+defender);
  expect(onPin).not.toHaveBeenCalled();
  click(add);
  expect(onPin).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    time:.78,selected:x,defenderId:defender,three:true,camera:'receiver',
  }));
});

it('keeps the original Inspect action available and never offers a comparison as the draft',()=>{
  const onPin=open();
  click('Compare');
  expect(screen.queryByRole('button',{name:label})).toBeNull();
  expect(screen.queryByRole('button',{name:add})).toBeNull();
  click('Inspect');
  expect(button(add)).toBeEnabled();
  click('Teach');
  click(label);
  click(add);
  expect(onPin).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({teaching:true,selected:x,time:0}));
});

it('offers no draft action without host permission or on reference revisions',()=>{
  for(const props of [{onPin:undefined},{newer:{...play,revision:play.revision+1}}]){
    open(props);
    click('Inspect');
    expect(screen.queryByRole('button',{name:label})).toBeNull();
    expect(screen.queryByRole('button',{name:add})).toBeNull();
    cleanup();
  }
});

it('does not bypass the Staff Rulebook when a run is held for coaching decisions',()=>{
  open({play:newZoneRehearsal('team')});
  expect(button('3D')).toBeDisabled();
  expect(screen.queryByRole('button',{name:label})).toBeNull();
  expect(screen.queryByRole('button',{name:add})).toBeNull();
});

it('keeps a draft rejection in the lesson area with only one error announcement',()=>{
  open({pinError:'Practice is full'});
  click(label);
  expect(screen.getByRole('alert')).toHaveTextContent('Practice is full');
  expect(button(add).closest('section')).toContainElement(screen.getByRole('alert'));
});
