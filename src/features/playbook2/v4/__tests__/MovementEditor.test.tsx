import React from 'react';
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {afterEach,describe,it,expect,vi} from 'vitest';
import {plays} from '../../../coachDemo/catalog';
import {practicePlay} from '../../../coachDemo/rehearsal';
import {motionIssues,motionPaths,motionStart} from '../../../../football-core/preSnapPath';
import type {PlayDocV4} from '../../../../football-core/playDocumentV4';
import {flipPlay} from '../../../../football-core/playEditsV4';
import {MovementButton} from '../MovementEditor';

afterEach(()=>{cleanup();vi.restoreAllMocks()});
function setup(){
  const proto=HTMLDialogElement.prototype;
  if(!proto.showModal)proto.showModal=function(){this.setAttribute('open','')};
  if(!proto.close)proto.close=function(){this.removeAttribute('open')};
  const input=practicePlay(plays.find(p=>p.id==='slant-flat')!)!;
  const who=(role:string)=>input.players.find(p=>p.role===role)!.id;
  const edit=vi.fn<(fn:(p:PlayDocV4)=>PlayDocV4)=>void>();
  const select=vi.fn();
  render(<MovementButton play={input} selected={who('QB')} edit={edit} select={select}/>);
  const click=(name:string|RegExp)=>fireEvent.click(screen.getByRole('button',{name}));
  click('Motion & shifts');
  const move=(role:string)=>fireEvent.change(screen.getByLabelText('Move a player'),{target:{value:who(role)}});
  const submit=()=>screen.getByRole('button',{name:/^Apply/});
  return {click,edit,select,move,who,input,submit};
}
describe('Movement editor',()=>{
  it('keeps a preview local and restores the launch button on cancel',()=>{
    const {click,edit,select,who}=setup();
    expect(screen.getByLabelText('Move a player')).toHaveValue(who('H'));
    expect(screen.queryByRole('option',{name:'QB'})).toBeNull();
    click('Orbit');
    expect(screen.getByLabelText('Time before snap')).toBeEnabled();
    const confirm=vi.spyOn(window,'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    click('Cancel');
    expect(screen.getByRole('button',{name:'Orbit'})).toHaveAttribute('aria-pressed','true');
    expect(edit).not.toHaveBeenCalled();
    fireEvent(screen.getByRole('dialog'),new Event('cancel',{cancelable:true}));
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button',{name:'Motion & shifts'})).toHaveFocus();
    expect(edit).not.toHaveBeenCalled();
    expect(select).not.toHaveBeenCalled();
  });

  it('exits an untouched board without a discard prompt',()=>{
    const {click,edit}=setup();
    const confirm=vi.spyOn(window,'confirm').mockReturnValue(false);
    click('Close movement editor');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(confirm).not.toHaveBeenCalled();
    expect(edit).not.toHaveBeenCalled();
  });

  it('clears rejected timing on blur without locking Apply or saving a different sequence',()=>{
    const {click,submit,edit,input}=setup();
    click('Shift');
    const arrival=screen.getByLabelText(/Set before snap/);
    fireEvent.change(screen.getByLabelText(/Travel time/),{target:{value:'2.5'}});
    fireEvent.change(arrival,{target:{value:'2'}});
    fireEvent.change(arrival,{target:{value:'29'}});
    expect(submit()).toBeDisabled();
    fireEvent.pointerDown(submit());
    fireEvent.blur(arrival);
    fireEvent.click(submit(),{detail:1});
    expect(edit).not.toHaveBeenCalled();
    expect(arrival).toHaveValue(2);
    expect(submit()).toBeEnabled();
    fireEvent.change(arrival,{target:{value:''}});
    expect(submit()).toBeDisabled();
    fireEvent.blur(arrival);
    click('Apply move');
    expect(motionPaths(edit.mock.calls[0][0](input))[0].timing.endsAt).toBe(-2);
  });

  it('requires a reset, then applies shifts and motion in one edit without losing any post-snap job',()=>{
    const {move,click,input,edit,submit,select,who}=setup();
    move('X');expect(screen.getByRole('button',{name:'Jet'})).toBeDisabled();click('Shift');
    move('Z');click('Shift');move('Y');click('Jet');
    expect(submit()).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent(/before starting motion/);
    click(/^Set shifts /);
    expect(submit()).toBeEnabled();
    expect(within(screen.getByRole('group',{name:'Movement order'})).getAllByRole('button')).toHaveLength(3);
    click('Apply sequence');
    expect(edit).toHaveBeenCalledTimes(1);
    expect(select).toHaveBeenCalledWith(who('Y'));
    const applied=edit.mock.calls[0][0](input);
    expect(applied.assignments.filter(a=>a.kind!=='motion')).toEqual(input.assignments);
    expect(applied.players).toEqual(input.players);
    expect(motionIssues(applied)).toEqual([]);
    const mirrored=flipPlay(applied);
    expect(motionIssues(mirrored)).toEqual([]);
    expect(motionStart(mirrored)).toBeLessThan(-3);
    expect(motionPaths(flipPlay(mirrored))).toEqual(motionPaths(applied));
  });

  it('holds a second moving back, supports undo and accurately previews the snap position',()=>{
    const {click,move,submit}=setup();
    click('Jet');
    const marker=screen.getByRole('img').querySelector('[data-role="H"]')!;
    const end=marker.getAttribute('data-spot');
    fireEvent.change(screen.getByLabelText('Time before snap'),{target:{value:'-1'}});
    expect(marker.getAttribute('data-spot')).not.toBe(end);
    click('Snap');expect(marker.getAttribute('data-spot')).toBe(end);
    move('Y');click('Across');
    expect(submit()).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Choose one moving back');
    click('Undo');expect(submit()).toBeEnabled();
  });

  it('checks travel time, custom waypoints and the last step, and can remove a movement',()=>{
    const {click,submit}=setup();
    click('Jet');
    const change=(label:RegExp,n:string)=>fireEvent.change(screen.getByLabelText(label),{target:{value:n}});
    change(/Travel time/,'0.3');expect(submit()).toBeDisabled();
    change(/Travel time/,'4.5');expect(submit()).toBeEnabled();
    fireEvent.click(screen.getByText('Fine-tune the path'));
    click('Add turn');expect(screen.getByLabelText('Point to move')).toHaveValue('1');
    change(/Depth · yd/,'4');expect(submit()).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent(/finish moving laterally/);
    click('Remove turn');expect(submit()).toBeEnabled();
    click('Remove H move');expect(screen.queryByLabelText(/Travel time/)).toBeNull();
  });
});
