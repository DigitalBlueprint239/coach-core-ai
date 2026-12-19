// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { plays } from './catalog';
import { CoachDrafts } from './CoachDrafts';
import {routeOf} from '../../football-core/playEditsV4';
import { clearDrafts, listDrafts, readDraft, saveDraft } from './coachDraftStore';
import { practicePlay } from './rehearsal';
import { Study } from './Study';
import { freshDay } from './practice';

const proto = HTMLDialogElement.prototype;
const original = { showModal: proto.showModal, close: proto.close };
beforeAll(() => {
  proto.showModal = function() { this.open = true; };
  proto.close = function() { this.open = false; };
});
afterAll(() => { Object.assign(proto, original); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); clearDrafts(); });
const play = (id: string) => practicePlay(plays.find(c => c.id === id)!)!;
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const button = (name: string) => screen.getByRole('button', { name });

describe('Coach copy and install boundaries', () => {
  it('jumps between the selected player and the right settings without changing the drawing', () => {
    const base = play('slant-flat');
    render(<CoachDrafts play={base} rehearse={vi.fn()}/>);
    click('Edit a copy');
    const players = screen.getByRole('combobox', {name:'Player'});
    for (const role of ['X','LT']) {
      const id = base.players.find(player => player.role === role)!.id;
      fireEvent.change(players,{target:{value:id}});
      click(role === 'X' ? 'Edit X route' : 'Edit LT alignment');
      expect(role === 'X' ? screen.getByRole('combobox',{name:'Route'}) : players).toHaveFocus();
      click('Back to drawing · ' + role);
      expect(document.activeElement).toHaveAttribute('data-player',id);
      expect(button('Undo')).toBeDisabled();
    }
  });

  it('returns to a clean exact revision on undo and preserves the old-version guard', () => {
    const base = play('slant-flat');
    const first = saveDraft({ ...base, name: 'One' }, { kind: 'new' });
    saveDraft({ ...base, name: 'Two' }, { kind: 'stored', ...first });
    const discard = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const run = vi.fn();
    render(<CoachDrafts play={base} rehearse={run}/>);
    click('My plays (1)');
    const dialog = within(screen.getByRole('dialog', {name:'Edit play'}));
    const versions = dialog.getByRole('combobox', {name:'My plays'});
    fireEvent.change(versions, { target: { value: first.id + '/1' } });
    fireEvent.change(dialog.getByLabelText('Play name'), { target: { value: 'Unsaved' } });
    expect(button('Save play')).toBeDisabled();
    click('Undo');
    expect(dialog.getByText('Saved · v1')).toBeVisible();
    expect(button('Rehearse saved play')).toHaveAccessibleDescription(/Earlier revision/);
    click('Redo');
    expect(button('Save play')).toBeDisabled();
    click('Close editor');
    expect(discard).toHaveBeenCalledOnce();
    click('Undo');
    fireEvent.change(versions, { target: { value: first.id + '/2' } });
    expect(dialog.getByText('Saved · v2')).toBeVisible();
    expect(button('Rehearse saved play')).toHaveAccessibleDescription('Saved in this tab. To draft a lesson, rehearse this play and choose Prepare lesson.');
    click('Mirror play');
    expect(button('Rehearse saved play')).toBeDisabled();
    click('Undo');
    click('Rehearse saved play');
    expect(discard).toHaveBeenCalledOnce();
    expect(run.mock.calls[0][0]).toMatchObject({name:'Two',revision:2});
  });

  it('identifies the base call on the install control in both directions', () => {
    render(<Study day={freshDay()} change={vi.fn()} coordinator={false} initial="Plays"
      initialChoice="slant-flat" canEdit rehearse={vi.fn()}/>);
    expect(button('Add to team install')).toHaveAccessibleDescription(/base call for Slant-flat.*My plays/);
    click('Mirror drawing');
    expect(button('Add to team install')).toHaveAccessibleDescription(/mirrored base call for Slant-flat/);
  });

  it('withdraws projected perimeter assignments on unsupported splits, including a mirror', () => {
    render(<CoachDrafts play={play('inside-zone@1')} rehearse={vi.fn()}/>);
    click('Edit a copy');
    const editor = within(screen.getByRole('dialog', {name:'Edit play'}));
    const player = editor.getByRole('combobox',{name:'Player'});
    const z = within(player).getByRole('option',{name:'Z'}) as HTMLOptionElement;
    fireEvent.change(player,{target:{value:z.value}});
    expect(editor.getByRole('button',{name:/^Z, flanker.*Stalk/})).toBeVisible();
    fireEvent.change(editor.getByLabelText('Across (yd)'), {target:{value:'12'}});
    expect(editor.getByText(/Review jobs for X, H, Y, Z/)).toBeVisible();
    click('Mirror play');
    expect(editor.getByText(/Review jobs for X, H, Y, Z/)).toBeVisible();
    expect(editor.getByRole('button',{name:/^Z, flanker.*no assignment/})).toBeVisible();
    fireEvent.change(editor.getByLabelText('Across (yd)'), {target:{value:'-19'}});
    expect(editor.queryByText(/Review jobs for/)).toBeNull();
    expect(editor.getByRole('button',{name:/^Z, flanker.*Stalk/})).toBeVisible();
  });

  it('installs an exact mirrored X hitch only after a confirmed progression and an explicit save',()=>{
    const base=play('slant-flat');
    const x=base.players.find(p=>p.role==='X')!;
    const add=vi.fn(),saved=vi.fn(),closed=vi.fn(),run=vi.fn();
    render(<CoachDrafts play={base} rehearse={run} onInstall={add} onSavedRef={saved} onDraftClose={closed}/>);
    click('Edit a copy');
    const editor=within(screen.getByRole('dialog',{name:'Edit play'}));
    fireEvent.change(editor.getByRole('combobox',{name:'Player'}),{target:{value:x.id}});
    click('Hitch 7 yd');
    expect(editor.getByLabelText('Depth (yd)')).toHaveValue(7);
    click('Undo');
    expect(editor.getByLabelText('Route')).toHaveValue('slant');
    click('Redo');
    click('Mirror play');
    expect(editor.getByLabelText('Across (yd)')).toHaveValue(-x.at.x);
    expect(button('Add to Practice')).toBeDisabled();
    click('Save play');
    expect(button('Add to Practice')).toBeDisabled();
    click('Review QB read');
    expect(button('Set QB progression')).toHaveFocus();
    click('Set QB progression');
    click('Add X to progression');
    click('Add Z to progression');
    click('Confirm progression');
    expect(button('Add to Practice')).toBeDisabled();
    click('Save play');
    expect(button('Add to Practice')).toBeEnabled();
    const first=listDrafts()[0];
    const revision=first.revisions[1];
    expect(revision.players.find(p=>p.id===x.id)?.at.x).toBe(-x.at.x);
    expect(routeOf(revision,x.id)?.template).toMatchObject({routeId:'hitch',depth:7});
    expect(revision.read.map(step=>step.text)).toEqual(['X · Hitch at 7 yd','Z · Slant']);
    click('Add to Practice');
    const exact={id:first.id,revision:2};
    expect(add).toHaveBeenCalledExactlyOnceWith(exact);
    expect(saved).toHaveBeenCalledExactlyOnceWith(exact);
    expect(closed).toHaveBeenCalledOnce();
    expect(run).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(readDraft(first.id,2)).toEqual(revision);
  });

  it('reopens a pinned revision without another launcher and rejects older or duplicate installs',()=>{
    const base=play('slant-flat');
    const first=saveDraft({...base,name:'Pinned'},{kind:'new'});
    const next=saveDraft({...base,name:'Current'},{kind:'stored',...first});
    const props={play:base,rehearse:vi.fn(),onInstall:vi.fn(),onDraftClose:vi.fn(),onSavedRef:vi.fn(),hideLauncher:true};
    const {rerender}=render(<CoachDrafts {...props} initialDraft={first}/>);
    expect(screen.queryByText('Edit a copy')).toBeNull();
    expect(screen.getByLabelText('Play name')).toHaveValue('Pinned');
    expect(button('Add to Practice')).toBeDisabled();
    click('Close editor');
    expect(props.onSavedRef).toHaveBeenCalledExactlyOnceWith(first);
    rerender(<CoachDrafts {...props} initialDraft={next} isInstalled={ref=>ref.revision===2}/>);
    expect(screen.getByLabelText('Play name')).toHaveValue('Current');
    expect(button('In Practice · v2')).toBeDisabled();
    click('Rehearse saved play');
    expect(props.onSavedRef).toHaveBeenLastCalledWith(next);
    expect(props.onInstall).not.toHaveBeenCalled();
    expect(props.onDraftClose).toHaveBeenCalledTimes(2);
    rerender(<CoachDrafts {...props} initialDraft={{...first,revision:3}}/>);
    expect(screen.getByRole('alert')).toHaveTextContent('saved revision is unavailable');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps the editor open on rejection and refuses a newer save made while open',()=>{
    const base=play('slant-flat');
    const ref=saveDraft(base,{kind:'new'});
    const add=vi.fn(()=>false),closed=vi.fn();
    render(<CoachDrafts play={base} rehearse={vi.fn()} initialDraft={ref} hideLauncher onInstall={add} onDraftClose={closed}/>);
    click('Add to Practice');
    expect(add).toHaveBeenCalledExactlyOnceWith(ref);
    expect(screen.getByText(/Could not add this revision/)).toBeVisible();
    saveDraft({...base,name:'Updated'},{kind:'stored',...ref});
    click('Add to Practice');
    expect(screen.getByText(/saved play changed/)).toBeVisible();
    expect(button('Add to Practice')).toBeDisabled();
    expect(closed).not.toHaveBeenCalled();
    expect(add).toHaveBeenCalledOnce();
  });

  it('copies a route and depth on the receiver’s own side and supports half-yard nudges without touching teammates',()=>{
    const base=play('slant-flat');
    const x=base.players.find(p=>p.role==='X')!,z=base.players.find(p=>p.role==='Z')!;
    render(<CoachDrafts play={base} rehearse={vi.fn()}/>);
    click('Edit a copy');
    const select=(value:string)=>fireEvent.change(screen.getByRole('combobox',{name:'Player'}),{target:{value}});
    select(z.id);
    click('Out 5 yd');
    click('Deepen route half a yard');
    select(x.id);
    fireEvent.change(screen.getByLabelText('Route'),{target:{value:'from/'+z.id}});
    expect(screen.getByLabelText('Depth (yd)')).toHaveValue(5.5);
    click('Move right half a yard');
    expect(screen.getByLabelText('Across (yd)')).toHaveValue(x.at.x+.5);
    click('Undo');
    expect(screen.getByLabelText('Across (yd)')).toHaveValue(x.at.x);
    click('Save play');
    const copy=listDrafts()[0].revisions[0];
    expect(routeOf(copy,x.id)?.template).toMatchObject({routeId:'out',depth:5.5,side:'left'});
    expect(routeOf(copy,z.id)?.template).toMatchObject({routeId:'out',depth:5.5,side:'right'});
    expect(routeOf(copy,x.id)?.points.at(-1)?.x).toBe(-routeOf(copy,z.id)!.points.at(-1)!.x);
    expect(copy.players).toEqual(base.players);
  });
});
