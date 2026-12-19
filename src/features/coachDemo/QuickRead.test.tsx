// @vitest-environment jsdom
import React from 'react';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterAll,afterEach,beforeAll,describe,expect,it,vi} from 'vitest';
import {inspectPlayV4} from '../../football-core/checksV4';
import {plays} from './catalog';
import {CoachDrafts} from './CoachDrafts';
import {listDrafts} from './coachDraftStore';
import {practicePlay} from './rehearsal';

const prototype=HTMLDialogElement.prototype;
const initial={showModal:prototype.showModal,close:prototype.close};
beforeAll(()=>{
  prototype.showModal=function(){this.open=true;};
  prototype.close=function(){this.open=false;};
});
afterEach(()=>{cleanup();sessionStorage.clear();localStorage.clear();});
afterAll(()=>Object.assign(prototype,initial));
const play=practicePlay(plays.find(p=>p.id==='slant-flat')!)!;
const button=(name:string|RegExp)=>screen.getByRole('button',{name});
const click=(name:string|RegExp)=>fireEvent.click(button(name));
function start(){
  render(<CoachDrafts play={play} rehearse={vi.fn()} onInstall={vi.fn()}/>);
  click('Edit a copy');
  click('Hitch 7 yd');
  click('Mirror play');
}
describe('Coach read on the field',()=>{
  it('lets a coach pick only receivers, remove one and save the exact order with Ctrl+S',()=>{
    start();
    click('QB read');
    expect(screen.queryByText('What is the receiver order for this drawing?')).toBeNull();
    expect(screen.queryByRole('button',{name:/^Pick (QB|LT|RT|C) as QB target/})).toBeNull();
    expect(screen.getAllByRole('button',{name:/^Pick .* as QB target/})).toHaveLength(4);
    click('Pick Z as QB target 1');
    expect(button('Save play')).toBeDisabled();
    expect(button('Add to Practice')).toBeDisabled();
    expect(button('Remove Z from progression')).toHaveAttribute('aria-pressed','true');
    click('Add X to progression');
    fireEvent.keyDown(button('Remove Z as QB target 1'),{key:' '});
    expect(button('Remove X as QB target 1')).toHaveAttribute('aria-pressed','true');
    fireEvent.keyDown(button('Pick Z as QB target 2'),{key:'Enter'});
    click('Review order');
    click('Confirm progression');
    expect(button('Save play')).toHaveFocus();
    fireEvent.keyDown(document.activeElement!,{key:'s',ctrlKey:true});
    expect(button('Rehearse saved play')).toHaveFocus();
    const saved=listDrafts()[0].revisions[0];
    expect(inspectPlayV4(saved).qb.orderedIds.map(id=>saved.players.find(p=>p.id===id)?.role)).toEqual(['X','Z']);
  });
  it('keeps a cancelled preview out of the drawing and returns keyboard focus',()=>{
    start();
    click('Set QB progression');
    expect(document.activeElement).toHaveAccessibleName(/^Add .* to progression/);
    click('Pick on drawing');
    expect(document.activeElement).toHaveAccessibleName(/^Pick .* as QB target 1/);
    click('Pick X as QB target 1');
    click('Finish choice');
    click('Cancel');
    expect(button('Set QB progression')).toHaveFocus();
    expect(document.querySelector('[data-read-order]')).toBeNull();
    click('Save play');
    expect(inspectPlayV4(listDrafts()[0].revisions[0]).qb.kind).toBe('review');
    expect(button('Rehearse saved play')).toBeDisabled();
  });
  it('invalidates the unfinished read when the drawing changes',()=>{
    start();
    click('QB read');
    click('Pick X as QB target 1');
    click('Mirror play');
    expect(screen.queryByText('Confirm progression')).toBeNull();
    expect(button('Review QB read')).toBeEnabled();
    expect(document.querySelector('[data-read-order]')).toBeNull();
  });
});
