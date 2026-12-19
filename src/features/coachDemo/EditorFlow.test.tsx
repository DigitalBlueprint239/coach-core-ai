// @vitest-environment jsdom
import React from 'react';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterAll,afterEach,beforeAll,describe,expect,it,vi} from 'vitest';
import {flipPlay,routeOf} from '../../football-core/playEditsV4';
import {plays} from './catalog';
import {CoachDrafts} from './CoachDrafts';
import {listDrafts,saveDraft} from './coachDraftStore';
import {practicePlay} from './rehearsal';
import {drawingBounds,origin,strokePoints} from './drawingPoints';

const prototype=HTMLDialogElement.prototype;
const initial={showModal:prototype.showModal,close:prototype.close};
beforeAll(()=>{
  prototype.showModal=function(){this.open=true;};
  prototype.close=function(){this.open=false;};
});
afterEach(()=>{cleanup();vi.restoreAllMocks();sessionStorage.clear();localStorage.clear();});
afterAll(()=>Object.assign(prototype,initial));
const play=practicePlay(plays.find(p=>p.id==='slant-flat')!)!;
const button=(name:string)=>screen.getByRole('button',{name});
const click=(name:string)=>fireEvent.click(button(name));
const select=(name:string,value:string)=>fireEvent.change(screen.getByRole('combobox',{name}),{target:{value}});
function start(){
  const initialDraft=saveDraft(play,{kind:'new'});
  const rehearse=vi.fn(),onInstall=vi.fn();
  render(<CoachDrafts play={play} initialDraft={initialDraft} rehearse={rehearse} onInstall={onInstall}/>);
  return {rehearse,onInstall};
}
function held(){
  for(const label of ['Save play','Add to Practice','Rehearse saved play','Mirror copy'])expect(button(label)).toBeDisabled();
  fireEvent.keyDown(screen.getByRole('dialog',{name:'Edit play'}),{key:'s',ctrlKey:true});
  expect(listDrafts()[0].revisions).toHaveLength(1);
}

describe('Drawing and saving from the same play',()=>{
  it('uses the same grid for keyboard, buttons and number fields without shifting the other axis',()=>{
    const zone=practicePlay(plays.find(p=>p.id==='inside-zone@1')!)!;
    const guard=zone.players.find(p=>p.role==='RG')!;
    const {container,baseElement}=render(<CoachDrafts play={zone} rehearse={vi.fn()}/>);
    fireEvent.click(container.querySelector('button')!);
    const dot=baseElement.querySelector('[data-testid="offense-player"][data-player="'+guard.id+'"]')!;
    const across=()=>screen.getByLabelText('Across (yd)');
    const depth=()=>screen.getByLabelText('Upfield (yd)');
    fireEvent.keyDown(dot,{key:'ArrowRight'});
    expect(across()).toHaveValue(2.5);
    expect(depth()).toHaveValue(guard.at.y);
    click('Undo');
    expect(across()).toHaveValue(2.3);
    click('Move right to 2.5 yards');
    expect(across()).toHaveValue(2.5);
    click('Undo');
    fireEvent.keyDown(across(),{key:'ArrowUp'});
    expect(across()).toHaveValue(2.5);
    click('Undo');
    fireEvent.keyDown(dot,{key:'ArrowUp'});
    expect(across()).toHaveValue(2.3);
    expect(depth()).toHaveValue((Math.floor(guard.at.y*2)+1)/2);
  });

  it('recovers the mirrored line in one undoable edit while retaining coach labels, name and strength',()=>{
    const zone=practicePlay(plays.find(p=>p.id==='inside-zone@1')!)!;
    const guard=zone.players.find(p=>p.role==='RG')!;
    render(<CoachDrafts play={zone} rehearse={vi.fn()}/>);
    click('Edit a copy');
    select('Player',guard.id);
    fireEvent.change(screen.getByLabelText('Play name'),{target:{value:'Gold left'}});
    fireEvent.change(screen.getByLabelText('Label'),{target:{value:'Puller'}});
    click('Move right to 2.5 yards');
    click('Mirror play');
    click('Restore LG alignment');
    expect(screen.getByLabelText('Across (yd)')).toHaveValue(-2.3);
    expect(screen.getByLabelText('Label')).toHaveValue('Puller');
    click('Undo');
    expect(screen.getByLabelText('Across (yd)')).toHaveValue(-2.5);
    click('Redo');
    click('Save play');
    const saved=listDrafts()[0].revisions[0];
    expect(saved.formation.strength).toBe('left');
    expect(saved.name).toBe('Gold left');
    expect(saved.players.find(p=>p.id===guard.id)).toMatchObject({role:'LG',label:'Puller',at:{x:-2.3,y:guard.at.y}});
    expect(saved.players.filter(p=>p.id!==guard.id)).toEqual(flipPlay(zone).players.filter(p=>p.id!==guard.id));
  });

  it('keeps breaks, removes jitter and mirrors both screen sides consistently',()=>{
    const points=[{x:0,y:.5},{x:0,y:2},{x:.5,y:3},{x:0,y:5},{x:1.5,y:6},{x:6,y:9}];
    const mirror=({x,y}:typeof origin)=>({x:-x||0,y});
    const expected=[{x:0,y:5},{x:6,y:9}];
    expect(strokePoints(origin,points)).toEqual(expected);
    expect(strokePoints(origin,points.map(mirror))).toEqual(expected.map(mirror));
    expect(strokePoints(origin,[origin])).toEqual([]);
    expect(strokePoints(origin,[origin,{x:0,y:10},{x:0,y:8}])).toEqual([{x:0,y:10},{x:0,y:8}]);
    const a={...play,ball:{...play.ball,hash:'left' as const}},b=flipPlay(a);
    const spot={x:-12,y:-1};
    const left=drawingBounds(a,spot),right=drawingBounds(b,mirror(spot));
    expect(left.left).toBe(-right.right);expect(left.right).toBe(-right.left);
  });
  it('never commits an unfinished QB read, even from the keyboard or on a close attempt',()=>{
    const {onInstall,rehearse}=start();
    const answer=vi.spyOn(window,'confirm').mockReturnValue(false);
    click('Set QB progression');
    held();
    click('Close editor');expect(answer).toHaveBeenCalledOnce();
    click('Finish choice');click('Cancel');
    expect(button('Add to Practice')).toBeEnabled();
    expect(onInstall).not.toHaveBeenCalled();expect(rehearse).not.toHaveBeenCalled();
  });
  it('holds a changed rush or slide until applied, and undo does not reopen the preview',()=>{
    start();
    click('Combine calls');select('Blitz','double-fire');held();
    click('Cancel');expect(button('Add to Practice')).toBeEnabled();
    fireEvent.click(screen.getByText(/^Pass protection ·/));
    click('Full slide left');held();
    click('Apply protection');expect(button('Save play')).toBeEnabled();
    click('Undo');expect(button('Add to Practice')).toBeEnabled();
    expect(screen.queryByText('Finish choice')).toBeNull();
  });
  it('preserves the original on a mirrored copy and creates a separate saved identity',()=>{
    start();
    const first=listDrafts()[0];
    click('Mirror copy');
    expect(screen.getByLabelText('Play name')).toHaveValue(play.name+' · Mirror');
    fireEvent.keyDown(screen.getByLabelText('Play name'),{key:'s',ctrlKey:true});
    const [copy,unchanged]=listDrafts();
    expect(unchanged).toEqual(first);
    expect(copy.id).not.toBe(first.id);
    expect(copy.revisions).toHaveLength(1);
    expect(copy.revisions[0].formation.strength).toEqual(flipPlay(play).formation.strength);
    expect(copy.revisions[0].players).toEqual(flipPlay(play).players);
    const x=play.players.find(p=>p.role==='X')!.id;
    expect(routeOf(copy.revisions[0],x)).toEqual(routeOf(flipPlay(play),x));
  });
});
