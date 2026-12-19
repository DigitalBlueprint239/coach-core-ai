// @vitest-environment jsdom
import React from 'react';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterAll,afterEach,beforeAll,describe,expect,it,vi} from 'vitest';
import {setAlignmentAxis,flipPlay} from '../../football-core/playEditsV4';
import {plays} from './catalog';
import {CoachDrafts} from './CoachDrafts';
import {listDrafts,saveDraft} from './coachDraftStore';
import {practicePlay} from './rehearsal';

const proto=HTMLDialogElement.prototype;
const old={showModal:proto.showModal,close:proto.close};
beforeAll(()=>{
  proto.showModal=function(){this.open=true;};
  proto.close=function(){this.open=false;};
});
afterEach(()=>{cleanup();vi.restoreAllMocks();sessionStorage.clear();localStorage.clear();});
afterAll(()=>Object.assign(proto,old));
const play=practicePlay(plays.find(p=>p.id==='slant-flat')!)!;
const x=play.players.find(p=>p.role==='X')!;
const button=(name:string)=>screen.getByRole('button',{name});
const click=(name:string)=>fireEvent.click(button(name));
function open(){
  render(<CoachDrafts play={play} rehearse={vi.fn()} onInstall={vi.fn()}/>);
  click('Edit a copy');
  fireEvent.change(screen.getByRole('combobox',{name:'Player'}),{target:{value:x.id}});
}
const change=(field:string,value:string)=>fireEvent.change(screen.getByLabelText(field),{target:{value}});
const upload=(text:()=>Promise<string>)=>fireEvent.change(screen.getByLabelText(/Import demo play/),{target:{files:[{text,size:90}]}});
describe('Editor recovery',()=>{
  it('keeps the edited route and refits the boundary on a mirrored hash change, undo and save',()=>{
    open();
    click('Hitch 7 yd');
    click('Mirror play');
    const spot=screen.getByRole('combobox',{name:'Ball hash'});
    fireEvent.change(spot,{target:{value:'right'}});
    expect(screen.getByLabelText('Across (yd)')).toHaveValue(10.5);
    click('Undo');
    expect(spot).toHaveValue('middle');
    expect(screen.getByLabelText('Across (yd)')).toHaveValue(19);
    click('Redo');
    expect(button('Review QB read')).toBeEnabled();
    click('Save play');
    const saved=listDrafts()[0].revisions[0];
    expect(saved.players.find(p=>p.id===x.id)?.at.x).toBe(10.5);
    expect(saved.assignments.find(a=>a.playerId===x.id&&a.kind==='route')).toMatchObject({template:{routeId:'hitch',depth:7}});
    expect(saved.read).toEqual([]);
  });
  it.each([false,true])('keeps off-field alignments out of new saves and restores only the split, mirror=%s',mirror=>{
    open();
    if(mirror)click('Mirror play');
    const sign=mirror?-1:1;
    change('Across (yd)',String(sign*-45));
    change('Play name','Silver');
    expect(button('Save play')).toBeDisabled();
    fireEvent.keyDown(screen.getByRole('dialog',{name:'Edit play'}),{key:'s',ctrlKey:true});
    expect(listDrafts()).toHaveLength(0);
    expect(button('Add to Practice')).toBeDisabled();
    click('Restore X split');
    expect(screen.getByLabelText('Across (yd)')).toHaveValue(sign*x.at.x);
    expect(screen.getByLabelText('Play name')).toHaveValue('Silver');
    expect(button('Save play')).toBeEnabled();
    click('Undo');
    expect(button('Save play')).toBeDisabled();
    click('Redo');
    click('Save play');
    expect(listDrafts()[0].revisions[0].name).toBe('Silver');
  });
  it('rejects saves on either hash without destroying an older saved draft',()=>{
    const previous=saveDraft(play,{kind:'new'});
    for(const hash of ['left','right'] as const) {
      const current=hash==='left'?play:flipPlay(play);
      const out=setAlignmentAxis({...current,ball:{...current.ball,hash}},x.id,'x',hash==='left'?-26:26);
      expect(()=>saveDraft(out,{kind:'stored',...previous})).toThrow(/out of bounds/);
    }
    expect(listDrafts()[0].revisions).toHaveLength(1);
  });
  it.each([
    ['{}', 'Choose a single play saved with Export V4 JSON'],
    ['{"schemaVersion":4}', 'incomplete or damaged'],
    ['{"format":"coach-core/demo-playbook@2"}', 'Home → Back up or restore'],
  ])('gives a recovery path for the wrong file %s',async(text,expected)=>{
    open();
    fireEvent.click(screen.getByText('Coach notes and files'));
    upload(async()=>text);
    expect(await screen.findByRole('alert')).toHaveTextContent(expected);
    expect(listDrafts()).toHaveLength(0);
  });
  it('shows bad import beside the file field and preserves the drawing',async()=>{
    open();
    change('Play name','My call');
    fireEvent.click(screen.getByText('Coach notes and files'));
    upload(async()=>'{');
    const alert=await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Choose a valid V4 JSON play.');
    expect(alert.closest('details')).toContainElement(screen.getByLabelText(/Import demo play/));
    expect(screen.getByLabelText('Play name')).toHaveValue('My call');
    expect(listDrafts()).toHaveLength(0);
    click('Dismiss import error');
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('never lets a delayed import overwrite an edit or a newer import',async()=>{
    open();
    fireEvent.click(screen.getByText('Coach notes and files'));
    let done!:(v:string)=>void;
    const slow=new Promise<string>(resolve=>{done=resolve});
    upload(()=>slow);
    change('Play name','Newer call');
    done(JSON.stringify({...play,name:'Late'}));
    expect(await screen.findByRole('alert')).toHaveTextContent(/changed/);
    expect(screen.getByLabelText('Play name')).toHaveValue('Newer call');
    let finish!:(v:string)=>void;
    const older=new Promise<string>(resolve=>{finish=resolve});
    upload(()=>older);
    upload(async()=>'{');
    expect(await screen.findByRole('alert')).toHaveTextContent(/valid V4 JSON/);
    finish(JSON.stringify(play));
    await older;
    expect(screen.getByLabelText('Play name')).toHaveValue('Newer call');
  });
});
