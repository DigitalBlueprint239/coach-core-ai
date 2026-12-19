// @vitest-environment jsdom
import React from 'react';
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {inspectPlayV4} from '../../football-core/checksV4';
import {FieldSheetV4} from '../playbook2/v4/FieldSheetV4';
import {plays} from './catalog';
import {practicePlay} from './rehearsal';
import {freshDay} from './practice';
import {listDrafts} from './coachDraftStore';
import {Study} from './Study';

const proto=HTMLDialogElement.prototype;
const original={showModal:proto.showModal,close:proto.close};
beforeEach(()=>{
  proto.showModal=function(){this.open=true;};
  proto.close=function(){this.open=false;};
});
afterEach(()=>{
  cleanup();Object.assign(proto,original);sessionStorage.clear();localStorage.clear();
});
const toggle='DL techniques';
const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
const start=(canEdit=true,initialChoice='slant-flat')=>{
  const change=vi.fn(),rehearse=vi.fn();
  const {container}=render(<Study initial="Plays" day={freshDay()} initialChoice={initialChoice}
    canEdit={canEdit} coordinator={!canEdit} change={change} rehearse={rehearse}/>);
  return {board:container.querySelector('.pb-board')!,change,rehearse};
};

it('shows all 11 by default, respects a hidden defense and keeps the original alignment when tracing and mirroring',()=>{
  const {board,change,rehearse}=start();
  expect(board.querySelectorAll('[data-front-role]')).toHaveLength(11);
  expect(board.querySelectorAll('[data-technique]')).toHaveLength(0);
  expect(screen.getByRole('combobox',{name:'Defense in 3D'})).toBeVisible();
  click('Hide defense');
  expect(board.querySelectorAll('[data-front-role]')).toHaveLength(0);
  click('Show defense');
  expect(board.querySelectorAll('[data-front-role]')).toHaveLength(11);
  click('Hide defense');
  expect(board.querySelectorAll('[data-front-role]')).toHaveLength(0);
  click(toggle);
  expect(board.querySelectorAll('[data-front-role]')).toHaveLength(11);
  expect(board.querySelectorAll('[data-technique]')).toHaveLength(4);
  const nose=board.querySelector('[data-front-role="NT"]')!;
  expect(nose).toHaveAttribute('data-technique','1');
  expect(board).toHaveAccessibleName(/NT · 1 technique · Left shoulder of center/);
  const before=nose.getAttribute('transform');
  fireEvent.change(screen.getByRole('slider',{name:'Diagram progress'}),{target:{value:'.7'}});
  expect(nose.getAttribute('transform')).not.toEqual(before);
  expect(nose).toHaveAttribute('data-technique','1');
  click('Mirror drawing');
  expect(board).toHaveAccessibleName(/NT · 1 technique · Right shoulder of center/);
  click('Run in 3D');
  const play=rehearse.mock.calls[0][0] as ReturnType<typeof practicePlay>;
  expect(board.querySelector('[data-front-role="NT"]')).toHaveAttribute('data-defender-id',
    play!.defense!.defenders.find(d=>d.role==='NT')!.id);
  click(toggle);
  expect(board.querySelectorAll('[data-front-role]')).toHaveLength(0);
  expect(change).not.toHaveBeenCalled();
  expect(listDrafts()).toHaveLength(0);
});

it('carries the coach overlay into a copy and follows a changed guard, undo and front selection',()=>{
  start();
  click(toggle);
  click('Edit a copy');
  const editor=screen.getByRole('dialog',{name:'Edit play'});
  const area=within(editor);
  const sheet=editor.querySelector('.pb4-sheet')!;
  const tackle=()=>sheet.querySelector('[data-front-role="DT-S"]');
  expect(area.getByRole('button',{name:toggle})).toHaveAttribute('aria-pressed','true');
  expect(tackle()).toHaveAttribute('data-technique','3');
  const player=area.getByRole('combobox',{name:'Player'});
  const guard=within(player).getByRole('option',{name:'RG'}) as HTMLOptionElement;
  fireEvent.change(player,{target:{value:guard.value}});
  fireEvent.change(area.getByLabelText('Across (yd)'),{target:{value:'3'}});
  expect(tackle()).toHaveAttribute('data-technique','2');
  expect(tackle()).toHaveAccessibleName(/Head up on right guard/);
  fireEvent.click(area.getByRole('button',{name:'Undo'}));
  expect(tackle()).toHaveAttribute('data-technique','3');
  fireEvent.change(area.getByRole('combobox',{name:'Defensive front'}),{target:{value:'34-base'}});
  expect(sheet.querySelectorAll('[data-technique]')).toHaveLength(3);
  expect(sheet.querySelector('[data-front-role="NT"]')).toHaveAttribute('data-technique','0');
  expect(sheet.querySelector('[data-front-role="JACK"]')).not.toHaveAttribute('data-technique');
  fireEvent.click(area.getByRole('button',{name:toggle}));
  expect(sheet.querySelectorAll('[data-technique]')).toHaveLength(0);
  expect(listDrafts()).toHaveLength(0);
});

it('keeps unblocked warnings on a numbered defender and restores the standard label on exit',()=>{
  const play=practicePlay(plays.find(p=>p.id==='inside-zone@1')!)!;
  const end=play.defense!.defenders.find(d=>d.role==='DE-W')!;
  const zone={...inspectPlayV4(play).zone!,issues:[{code:'run.unblocked-box-defender',
    message:'Check this end',playerIds:[],defenderIds:[end.id]}]};
  const {container,rerender}=render(<FieldSheetV4 play={play} zone={zone} techniqueStyle="classic"/>);
  const marker=()=>container.querySelector('[data-unblocked="DE-W"]');
  expect(marker()).toHaveTextContent('5');
  expect(marker()?.parentElement).toHaveAccessibleName(/Unblocked/);
  expect(marker()?.querySelector('circle')).toBeInTheDocument();
  rerender(<FieldSheetV4 play={play} zone={zone}/>);
  expect(marker()).toHaveTextContent('DE-W');
});

it.each([[false,'slant-flat'],[true,'snag']] as const)('limits the overlay to editable live plays (%s, %s)',(canEdit,id)=>{
  start(canEdit,id);
  expect(screen.queryByRole('button',{name:toggle})).toBeNull();
});
