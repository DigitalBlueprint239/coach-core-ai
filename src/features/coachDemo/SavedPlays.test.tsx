// @vitest-environment jsdom
import React from 'react';
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterAll,afterEach,beforeAll,describe,expect,it,vi} from 'vitest';
import {plays} from './catalog';
import {clearDrafts,DRAFTS_KEY,readDraft,saveDraft,type DraftRef} from './coachDraftStore';
import {freshDay} from './practice';
import {practicePlay} from './rehearsal';
import {SavedPlays} from './SavedPlays';

const proto=HTMLDialogElement.prototype;
const old={showModal:proto.showModal,close:proto.close};
beforeAll(()=>{
  proto.showModal=function(){this.open=true;};
  proto.close=function(){this.open=false;};
});
afterAll(()=>Object.assign(proto,old));
afterEach(()=>{cleanup();sessionStorage.clear();localStorage.clear();});
const base=practicePlay(plays.find(p=>p.id==='slant-flat')!)!;
function mount(recent?:DraftRef){
  const onInstall=vi.fn(),rehearse=vi.fn();
  render(<SavedPlays day={freshDay()} recent={recent} onSavedRef={vi.fn()} rehearse={rehearse} onInstall={onInstall}/>);
  return {onInstall,rehearse};
}
const make=(name:string)=>saveDraft({...base,name},{kind:'new'});
function update(ref:DraftRef,name:string){
  const current=readDraft(ref.id)!;
  return saveDraft({...current,name},{kind:'stored',id:ref.id,revision:current.revision},current);
}
const version=(revision:number)=>fireEvent.change(screen.getByLabelText('Version'),{target:{value:String(revision)}});
const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
const restore=(raw:string)=>act(()=>{
  sessionStorage.setItem(DRAFTS_KEY,raw);
  window.dispatchEvent(new Event('coachcore:staff-change'));
});

describe('Saved plays follows local writes without changing explicit history',()=>{
  it('jumps straight to the real print options without printing or changing a saved revision',async()=>{
    const first=make('Quick Eight');
    const initial=readDraft(first.id);
    const {onInstall,rehearse}=mount();
    expect(screen.queryByRole('list',{name:'Batch print order'})).toBeNull();
    click('Print wristbands & cards');
    await waitFor(()=>expect(screen.getByText(/Batch print wristband/i)).toHaveFocus());
    expect(screen.getByRole('list',{name:'Batch print order'})).toBeVisible();
    expect(readDraft(first.id)).toEqual(initial);
    expect(onInstall).not.toHaveBeenCalled();
    expect(rehearse).not.toHaveBeenCalled();
  });
  it('detects a first save, a clear and a backup restore while mounted, including corrupt data',()=>{
    mount();
    expect(screen.queryByText(/Saved plays/)).toBeNull();
    act(()=>{make('Blue');});
    expect(screen.getByText('Blue · Rev 1')).toBeVisible();
    const saved=sessionStorage.getItem(DRAFTS_KEY)!;
    act(clearDrafts);
    expect(screen.queryByText(/Saved plays/)).toBeNull();
    restore('{');
    expect(screen.getByRole('alert')).toHaveTextContent('Saved plays could not be read');
    expect(sessionStorage.getItem(DRAFTS_KEY)).toBe('{');
    restore(saved);
    expect(screen.getByText('Blue · Rev 1')).toBeVisible();
  });

  it('follows the chosen play after a reuse save and never switches to an unrelated draft',()=>{
    const blue=make('Blue'),white=make('White');
    const {onInstall,rehearse}=mount(white);
    fireEvent.change(screen.getByLabelText('Saved play'),{target:{value:blue.id}});
    act(()=>{update(blue,'Blue hitch');make('Red');});
    expect(screen.getByText('Blue hitch · Rev 2')).toBeVisible();
    expect(screen.getByLabelText('Version')).toHaveValue('2');
    click('Install Rev 2');
    expect(onInstall).toHaveBeenCalledWith({...blue,revision:2});
    click('Rehearse Rev 2');
    expect(rehearse).toHaveBeenCalledWith(readDraft(blue.id,2));
    expect(readDraft(white.id)?.revision).toBe(1);
  });

  it('preserves an explicit older selection and follows the head again after returning to latest',()=>{
    const blue=make('Blue');
    const {rehearse}=mount(blue);
    act(()=>{update(blue,'Blue v2');});
    expect(screen.getByText('Blue v2 · Rev 2')).toBeVisible();
    version(1);
    act(()=>{update(blue,'Blue v3');});
    expect(screen.getByText('Blue · Rev 1')).toBeVisible();
    expect(screen.queryByRole('button',{name:/Install Rev/})).toBeNull();
    click('Rehearse Rev 1');
    expect(rehearse).toHaveBeenCalledWith(readDraft(blue.id,1));
    version(3);
    act(()=>{update(blue,'Blue v4');});
    expect(screen.getByLabelText('Version')).toHaveValue('4');
  });

  it('blocks a restored replacement under the same pin until the coach chooses the latest',()=>{
    const blue=make('Blue');
    const v1=readDraft(blue.id,1)!;
    mount(update(blue,'Blue second'));
    version(1);
    restore(JSON.stringify([{id:blue.id,revisions:[{...v1,name:'Replacement'}]}]));
    expect(screen.getByRole('alert')).toHaveTextContent('changed or is missing');
    expect(screen.queryByRole('button',{name:'Open in editor'})).toBeNull();
    click('Show latest saved version');
    expect(screen.getByText('Replacement · Rev 1')).toBeVisible();
  });

  it('refuses a stale install without a notification, refreshes, and requires another click',()=>{
    const blue=make('Blue');
    const {onInstall}=mount(blue);
    const replacement={...readDraft(blue.id)!,name:'Current'};
    sessionStorage.setItem(DRAFTS_KEY,JSON.stringify([{id:blue.id,revisions:[replacement]}]));
    click('Install Rev 1');
    expect(onInstall).not.toHaveBeenCalled();
    expect(screen.getByText('Current · Rev 1')).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('Check the updated version');
    click('Install Rev 1');
    expect(onInstall).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps unsaved editor changes intact across an empty restore so they can be duplicated',()=>{
    mount(make('Blue'));
    click('Open in editor');
    fireEvent.change(screen.getByLabelText('Play name'),{target:{value:'Unsaved edits'}});
    act(clearDrafts);
    expect(screen.getByLabelText('Play name')).toHaveValue('Unsaved edits');
    click('Duplicate');
    click('Save play');
    expect(screen.getByLabelText('Play name')).toHaveValue('Unsaved edits · Copy');
    click('Close editor');
    expect(screen.getByText('Unsaved edits · Copy · Rev 1')).toBeVisible();
  });
});
