// @vitest-environment jsdom
import React from 'react';
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';
import {afterAll, afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {plays} from './catalog';
import {practicePlay} from './rehearsal';
import {CoachDrafts} from './CoachDrafts';
import {clearDrafts, DRAFTS_KEY, listDrafts, readDraft, saveDraft} from './coachDraftStore';

const proto = HTMLDialogElement.prototype;
const original = {showModal: proto.showModal, close: proto.close};
beforeAll(() => {
  proto.showModal = function () { this.open = true; };
  proto.close = function () { this.open = false; };
});
afterAll(() => { Object.assign(proto, original); });
afterEach(() => { cleanup(); clearDrafts(); });
const play = practicePlay(plays.find(p => p.id === 'slant-flat')!)!;
const click = (name:string) => fireEvent.click(screen.getByRole('button',{name}));
const rename = (value:string) => fireEvent.change(screen.getByLabelText('Play name'),{target:{value}});

describe('My plays uses the current drawing and keeps explicit pins', () => {
  it('follows edits in the other launcher and preserves a separately requested old revision', () => {
    const initial = saveDraft({...play,name:'Original'}, {kind:'new'});
    const run = vi.fn();
    render(<CoachDrafts play={play} rehearse={run}/>);
    click('My plays (1)');
    click('Close editor');
    const other = render(<CoachDrafts hideLauncher initialDraft={initial} play={play} rehearse={run}/>);
    rename('Edited in Saved plays');
    click('Save play');
    click('Close editor');
    other.unmount();
    act(() => {saveDraft({...play,name:'Unrelated'}, {kind:'new'});});
    click('My plays (2)');
    expect(screen.getByLabelText('Play name')).toHaveValue('Edited in Saved plays');
    expect(screen.getByText('Saved · v2')).toBeVisible();
    expect(screen.getByLabelText('My plays')).toHaveValue(initial.id+'/2');
    click('Close editor');
    render(<CoachDrafts hideLauncher initialDraft={initial} play={play} rehearse={run}/>);
    expect(screen.getByLabelText('Play name')).toHaveValue('Original');
    expect(screen.getByText('Saved · v1')).toBeVisible();
    expect(run).not.toHaveBeenCalled();
  });

  it('refreshes a previously empty shelf after a restore and removes its launcher after a clear', () => {
    saveDraft(play,{kind:'new'});
    const restored = sessionStorage.getItem(DRAFTS_KEY)!;
    clearDrafts();
    render(<CoachDrafts play={play} rehearse={vi.fn()}/>);
    act(() => {
      sessionStorage.setItem(DRAFTS_KEY,restored);
      window.dispatchEvent(new Event('coachcore:staff-change'));
    });
    expect(screen.getByRole('button',{name:'My plays (1)'})).toBeVisible();
    act(() => {clearDrafts();});
    expect(screen.queryByRole('button',{name:'My plays (1)'})).toBeNull();
  });

  it('refuses repeated saves based on a replaced v1 until the coach explicitly opens that drawing', () => {
    const initial = saveDraft(play,{kind:'new'});
    const original = readDraft(initial.id)!;
    const restored = {...original, name:'Restored file'};
    const raw = JSON.stringify([{id:initial.id,revisions:[restored]}]);
    sessionStorage.setItem(DRAFTS_KEY,raw);
    const source = {kind:'stored',...initial} as const;
    for(let n=0;n<2;n++){
      expect(()=>saveDraft({...original,name:'Stale'},source,original)).toThrow(/changed while you were editing/);
      expect(sessionStorage.getItem(DRAFTS_KEY)).toBe(raw);
    }
    const reopened = readDraft(initial.id)!;
    expect(saveDraft({...reopened,name:'Current'},source,reopened)).toEqual({...initial,revision:2});
    expect(listDrafts()[0].revisions.map(p=>p.name)).toEqual(['Restored file','Current']);
  });

  it('keeps both the restored v1 and the open edits safe when the coach retries Save twice', () => {
    const initial = saveDraft({...play,name:'Before restore'},{kind:'new'});
    render(<CoachDrafts play={play} rehearse={vi.fn()} initialDraft={initial}/>);
    rename('My unsaved edits');
    const replacement = {...readDraft(initial.id)!,name:'Restored version'};
    const raw = JSON.stringify([{id:initial.id,revisions:[replacement]}]);
    act(() => {
      sessionStorage.setItem(DRAFTS_KEY,raw);
      window.dispatchEvent(new Event('coachcore:staff-change'));
    });
    for (let attempt=0;attempt<2;attempt++) {
      click('Save play');
      expect(screen.getByLabelText('Play name')).toHaveValue('My unsaved edits');
      expect(screen.getByText(/changed while you were editing/)).toBeVisible();
      expect(sessionStorage.getItem(DRAFTS_KEY)).toBe(raw);
    }
    click('Duplicate');
    click('Save play');
    expect(listDrafts()).toHaveLength(2);
    expect(readDraft(initial.id)).toEqual(replacement);
    expect(listDrafts()[0].revisions[0].name).toContain('My unsaved edits');
  });
});
