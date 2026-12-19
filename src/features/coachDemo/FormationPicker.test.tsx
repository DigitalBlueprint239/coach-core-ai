// @vitest-environment jsdom
import React from 'react';
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {confirmProgression,inspectPlayV4} from '../../football-core/checksV4';
import {assignRoute,flipPlay,routeOf,setAlignmentAxis,setBall,setLabel,setRoutePoints} from '../../football-core/playEditsV4';
import {setRoleCue,type PlayDocV4} from '../../football-core/playDocumentV4';
import {setHot,togglePressure} from '../../football-core/pressure';
import {plays} from './catalog';
import {CoachDrafts} from './CoachDrafts';
import {clearDrafts,DRAFTS_KEY,readDraft,saveDraft} from './coachDraftStore';
import {
  applyTemplateToSavedDrafts,clearCoachConcepts,clearCoachFormations,CONCEPTS_KEY,FORMATIONS_KEY,listCoachConcepts,listCoachFormations,
  previewCoachConcept,previewCoachFormation,previewTemplateAcrossDrafts,saveCoachConcept,saveCoachFormation,
} from './coachFormations';
import {FormationPicker} from './FormationPicker';
import {practicePlay} from './rehearsal';

const proto=HTMLDialogElement.prototype;
const original={showModal:proto.showModal,close:proto.close};
beforeEach(()=>{
  proto.showModal=function(){this.open=true;};
  proto.close=function(){this.open=false;};
});
afterEach(()=>{
  cleanup();vi.restoreAllMocks();Object.assign(proto,original);clearCoachFormations();clearCoachConcepts();clearDrafts();
});
const play=(name='slant-flat')=>practicePlay(plays.find(c=>c.id===name)!)!;
const player=(p:PlayDocV4,role:string)=>p.players.find(person=>person.role===role)!;
const move=(p:PlayDocV4,role:string,x:number)=>setAlignmentAxis(p,player(p,role).id,'x',x);
const tight=()=>move(move(play('smash'),'X',-17),'Z',17);

describe('Reusable offensive alignment',()=>{
  it('stores only positions and context and retains exact destination identities, assignments and decimal alignments',()=>{
    const source=tight(),x=player(source,'X');
    const template=saveCoachFormation(setLabel({...source,notes:'private note'},x.id,'Example'),'  Tight   pair  ');
    expect(template.name).toBe('Tight pair');
    expect(listCoachFormations()).toEqual([template]);
    expect(sessionStorage.getItem(FORMATIONS_KEY)).not.toMatch(/Example|private note|assignments|routeId|playerId|revision/);
    const dest=play();
    const read=confirmProgression(dest,[player(dest,'Z').id,player(dest,'X').id]);
    const customized=setRoleCue(setLabel(read,x.id,'Home'), 'offense',x.id,'en','Hold your stem');
    const target={...customized,players:[...customized.players].reverse()};
    const original=JSON.stringify(target);
    const preview=previewCoachFormation(target,template);
    expect(preview.issue).toBeUndefined();
    expect(preview.changes!.map(c=>c.before.role).sort()).toEqual(['X','Z']);
    const next=preview.next!;
    expect(player(next,'X')).toMatchObject({id:x.id,label:'Home',at:{x:-17,y:-.8}});
    expect(player(next,'LT')).toEqual(player(target,'LT'));
    expect(next.assignments).toEqual(target.assignments);
    expect(next.defense).toEqual(target.defense);
    expect(next.protection).toEqual(target.protection);
    expect(next.coachingCues).toEqual(target.coachingCues);
    expect(next.read).toEqual([]);
    expect(next.install).toBeUndefined();
    expect(inspectPlayV4(next).qb.kind).toBe('review');
    expect(JSON.stringify(target)).toBe(original);
    expect(previewCoachFormation(next,template).issue).toMatch(/already match/);
  });

  it('withdraws the exact hot answer when receiver spacing changes',()=>{
    const base=play(),sam=base.defense!.defenders.find(d=>d.role==='SAM')!.id;
    const ordered=confirmProgression(togglePressure(base,sam),[player(base,'Y').id]);
    const hot=setHot(ordered,sam,player(base,'Y').id);
    expect(hot.hot).toBeDefined();
    const next=previewCoachFormation(hot,saveCoachFormation(tight(),'Tight')).next!;
    expect(next.hot).toBeUndefined();
    expect(next.read).toEqual([]);
    expect(next.defense?.pressureIds).toEqual([sam]);
  });

  it('rejects incompatible looks, formats, and a flat that no longer fits the destination',()=>{
    const template=saveCoachFormation(tight(),'Tight');
    expect(previewCoachFormation(play('inside-zone@1'),template).issue).toMatch(/pass play/);
    expect(previewCoachFormation(play('flood'),template).issue).toMatch(/same set/);
    expect(previewCoachFormation(flipPlay(play()),template).issue).toMatch(/Mirror play/);
    expect(previewCoachFormation(setBall(play(),'left'),template).issue).toMatch(/hash/);
    const base=play();
    expect(previewCoachFormation({...base,players:base.players.slice(1)},template).next).toBeUndefined();
    expect(previewCoachFormation({...base,ruleProfileId:'unknown'},template).next).toBeUndefined();
    expect(previewCoachFormation({...base,formation:{...base.formation,personnel:'11'}},template).next).toBeUndefined();
    expect(()=>saveCoachFormation(move(play(),'X',19),'Stack')).toThrow(/Separate/);
    const wide=saveCoachFormation(move(move(play('smash'),'X',-22),'H',-17.5),'Wide');
    expect(previewCoachFormation(base,wide).issue).toMatch(/route leaves the field|sideline/);
  });

  it('protects saved templates on name collision, invalid data and reset',()=>{
    const template=saveCoachFormation(tight(),'Tight');
    expect(()=>saveCoachFormation(play(),' tight ')).toThrow(/taken/);
    expect(listCoachFormations()).toEqual([template]);
    const damaged=JSON.stringify([{...template,spots:template.spots.slice(1)}]);
    sessionStorage.setItem(FORMATIONS_KEY,damaged);
    expect(()=>saveCoachFormation(play(),'Alternative')).toThrow(/could not be read/);
    expect(sessionStorage.getItem(FORMATIONS_KEY)).toBe(damaged);
    expect(clearCoachFormations()).toBe(true);
    expect(listCoachFormations()).toEqual([]);
  });

  it('previews before applying, restores both changes with one undo, and never mutates a saved or installed play',()=>{
    const save=vi.fn(),install=vi.fn();
    const first=render(<CoachDrafts play={tight()} rehearse={vi.fn()} onSavedRef={save}/>);
    fireEvent.click(screen.getByText('Edit a copy'));
    fireEvent.click(screen.getByText('Save or reuse a formation'));
    fireEvent.change(screen.getByLabelText('Formation name'),{target:{value:'Tight'}});
    fireEvent.click(screen.getByRole('button',{name:'Save formation'}));
    expect(screen.getByText(/Saved “Tight”/)).toBeVisible();
    expect(save).not.toHaveBeenCalled();
    first.unmount();
    const base=play(),ref=saveDraft(base,{kind:'new'});
    render(<CoachDrafts play={base} rehearse={vi.fn()} initialDraft={ref} hideLauncher
      onInstall={install} isInstalled={()=>true}/>);
    const dialog=within(screen.getByRole('dialog',{name:'Edit play'}));
    const button=(name:string)=>dialog.getByRole('button',{name});
    fireEvent.click(dialog.getByText('Save or reuse a formation'));
    fireEvent.change(dialog.getByLabelText('Saved formations'),{target:{value:'Tight'}});
    const preview=within(dialog.getByRole('region',{name:'Formation preview'}));
    expect(preview.getAllByRole('listitem')).toHaveLength(2);
    expect(preview.getByText('X')).toBeVisible();
    expect(preview.getByText('Z')).toBeVisible();
    expect(button('Undo')).toBeDisabled();
    expect(dialog.getByLabelText('Across (yd)')).toHaveValue(-19);
    fireEvent.click(button('Apply formation'));
    expect(dialog.getByText(/Applied “Tight”/)).toBeVisible();
    expect(dialog.getByLabelText('Across (yd)')).toHaveValue(-17);
    expect(button('Add to Practice')).toBeDisabled();
    expect(button('Review QB read')).toBeVisible();
    fireEvent.click(button('Undo'));
    expect(dialog.queryByText(/Applied “Tight”/)).toBeNull();
    expect(button('Undo')).toBeDisabled();
    expect(button('In Practice · v1')).toBeDisabled();
    expect(dialog.getByLabelText('Across (yd)')).toHaveValue(-19);
    fireEvent.click(button('Redo'));
    expect(dialog.getByLabelText('Across (yd)')).toHaveValue(-17);
    expect(readDraft(ref.id)).toEqual(base);
    expect(install).not.toHaveBeenCalled();
  });
});

describe('Reusable route concepts, Cancel/keyboard, storage failures & explicit multi-draft apply',()=>{
  it('rejects a restored snapshot at the same ID and revision while saving the other selected draft',()=>{
    const a=saveDraft({...play(),name:'A'},{kind:'new'});
    const b=saveDraft({...play(),name:'B'},{kind:'new'});
    const preview=previewTemplateAcrossDrafts('formation',saveCoachFormation(tight(),'Tight'),[a,b].map(r=>({...r,play:readDraft(r.id)!})));
    const restored=JSON.parse(sessionStorage.getItem(DRAFTS_KEY)!);
    restored.find((r:{id:string})=>r.id===a.id).revisions[0].notes='Changed on restore';
    sessionStorage.setItem(DRAFTS_KEY,JSON.stringify(restored));
    const result=applyTemplateToSavedDrafts(preview.map(r=>({
      id:r.id,expected:r.expected!,expectedRevision:r.revision,next:r.next!,name:r.name,
    })));
    expect(result.applied).toBe(1);
    expect(result.failed[0]).toMatchObject({id:a.id,name:'A'});
    expect(readDraft(a.id)).toMatchObject({revision:1,notes:'Changed on restore'});
    expect(readDraft(b.id)!.revision).toBe(2);
  });

  it('rejects a concept that crosses a sideline on the target and copies compatible hand drawings through V4',()=>{
    const src=play(),x=player(src,'X');
    const custom=saveCoachConcept(setRoutePoints(src,x.id,[{x:-4,y:6}]),'Bend');
    const result=previewCoachConcept(play('smash'),custom);
    expect(routeOf(result.next!,player(result.next!,'X').id)?.points).toEqual([{x:-4,y:6}]);
    expect(result.next!.read).toEqual([]);
    const wide=move(assignRoute(src,x.id,'go',10),'X',-24);
    expect(previewCoachConcept(wide,custom).issue).toMatch(/route leaves the field|sideline/);
  });

  it('requires a fresh selection for a changed preview and rejects a stale concept before saving',()=>{
    const ref=saveDraft({...play(),name:'Other'},{kind:'new'});
    const concept=saveCoachConcept(play('smash'),'Smash');
    render(<FormationPicker play={play()} edit={vi.fn()}/>);
    fireEvent.click(screen.getByText('Save or reuse a formation'));
    fireEvent.change(screen.getByLabelText('Saved concepts'),{target:{value:'Smash'}});
    fireEvent.click(screen.getByText('Other saved plays'));
    const checkbox=()=>screen.getByRole('checkbox',{name:/Other/});
    fireEvent.click(checkbox());
    fireEvent.click(screen.getByLabelText('Keep hand-drawn custom routes untouched'));
    expect(checkbox()).not.toBeChecked();
    fireEvent.click(checkbox());
    sessionStorage.setItem(CONCEPTS_KEY,JSON.stringify([{...concept,routes:concept.routes.slice(1)}]));
    fireEvent.click(screen.getByRole('button',{name:'Apply to 1 selected play'}));
    expect(screen.getByRole('alert')).toHaveTextContent('saved template changed');
    expect(readDraft(ref.id)!.revision).toBe(1);
  });
  it('saves concept routes cleanly without labels/notes, protects custom routes and incompatible slots, and rejects duplicate/corrupt storage',()=>{
    const src=play('smash');
    const x=player(src,'X');
    const concept=saveCoachConcept(setLabel({...src,notes:'coach secret'},x.id,'WR1'),'  Smash   base  ');
    expect(concept.name).toBe('Smash base');
    expect(listCoachConcepts()).toHaveLength(1);
    expect(sessionStorage.getItem(CONCEPTS_KEY)).not.toMatch(/WR1|coach secret|revision|playerId/);
    expect(()=>saveCoachConcept(src,'smash base')).toThrow(/taken/);

    // Destination play has a hand-drawn custom route on X (template removed)
    const destBase=play('slant-flat');
    const destX=player(destBase,'X');
    const customDest=setRoutePoints(destBase,destX.id,[{x:0,y:6},{x:3,y:9}]);
    expect(routeOf(customDest,destX.id)?.template).toBeUndefined();

    // Default preserveCustomRoutes keeps X's hand-drawn route untouched while updating other routes
    const preview=previewCoachConcept(customDest,concept);
    expect(preview.issue).toBeUndefined();
    expect(preview.skipped!.some(s=>s.role==='X'&&/Custom route kept/.test(s.reason))).toBe(true);
    expect(routeOf(preview.next!,destX.id)?.points).toEqual(routeOf(customDest,destX.id)?.points);
    expect(preview.changes!.length).toBeGreaterThan(0);
    expect(preview.next!.read).toEqual([]);
    expect(preview.next!.install).toBeUndefined();

    // Corrupt concept storage leaves raw data untouched and reports error
    const bad='[{"name":"Bad","routes":[]}]';
    sessionStorage.setItem(CONCEPTS_KEY,bad);
    expect(()=>saveCoachConcept(src,'New concept')).toThrow(/could not be read/);
    expect(sessionStorage.getItem(CONCEPTS_KEY)).toBe(bad);

    // Storage write failure leaves play untouched and reports clean error
    clearCoachConcepts();
    const setSpy=vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw new Error('QuotaExceededError');});
    expect(()=>saveCoachConcept(src,'Quota test')).toThrow(/could not save the concept/);
    setSpy.mockRestore();
  });

  it('supports Cancel button and Escape keyboard cancel without editing the play, plus one-step undo on concept apply',()=>{
    const src=play('smash');
    saveCoachConcept(src,'Smash routes');
    const dest=play('slant-flat');
    const destZ=player(dest,'Z');
    const ref=saveDraft(dest,{kind:'new'});
    render(<CoachDrafts play={dest} rehearse={vi.fn()} initialDraft={ref} hideLauncher/>);
    const dialog=within(screen.getByRole('dialog',{name:'Edit play'}));

    fireEvent.click(dialog.getByText('Save or reuse a formation'));
    fireEvent.change(dialog.getByLabelText('Saved concepts'),{target:{value:'Smash routes'}});
    const preview=within(dialog.getByRole('region',{name:'Concept preview'}));
    expect(preview.getByText('Routes that will change')).toBeVisible();

    // Keyboard Escape cancels preview cleanly without mutating play or enabling Undo
    fireEvent.keyDown(dialog.getByRole('region',{name:'Concept preview'}),{key:'Escape'});
    expect(dialog.queryByRole('region',{name:'Concept preview'})).toBeNull();
    expect(dialog.getByRole('button',{name:'Undo'})).toBeDisabled();

    // Reopen preview and click Cancel button
    fireEvent.change(dialog.getByLabelText('Saved concepts'),{target:{value:'Smash routes'}});
    fireEvent.click(within(dialog.getByRole('region',{name:'Concept preview'})).getByRole('button',{name:'Cancel'}));
    expect(dialog.queryByRole('region',{name:'Concept preview'})).toBeNull();
    expect(dialog.getByRole('button',{name:'Undo'})).toBeDisabled();

    // Reopen preview and Apply concept -> one-step undo restores exact prior routes
    fireEvent.change(dialog.getByLabelText('Saved concepts'),{target:{value:'Smash routes'}});
    fireEvent.click(dialog.getByRole('button',{name:'Apply concept'}));
    expect(dialog.getByText(/Applied concept “Smash routes”/)).toBeVisible();
    expect(dialog.getByRole('button',{name:'Undo'})).not.toBeDisabled();
    fireEvent.click(dialog.getByRole('button',{name:'Undo'}));
    expect(dialog.getByRole('button',{name:'Undo'})).toBeDisabled();
    // Saved draft Rev 1 was never mutated
    expect(routeOf(readDraft(ref.id,1)!,destZ.id)).toEqual(routeOf(dest,destZ.id));
  });

  it('previews across saved drafts, skips incompatible ones, applies only to explicitly checked drafts as Rev N+1, and preserves installed Rev 1',()=>{
    const template=saveCoachFormation(tight(),'Tight pair');
    const d1=play('slant-flat');
    const d2=play('curl-flat');
    const d3WrongHash=setBall(play('mesh'),'left');
    const ref1=saveDraft({...d1,name:'Slant A'},{kind:'new'});
    const ref2=saveDraft({...d2,name:'Curl B'},{kind:'new'});
    const ref3=saveDraft({...d3WrongHash,name:'Mesh Left'},{kind:'new'});

    const targets=[
      {id:ref1.id,revision:1,play:readDraft(ref1.id,1)!,installed:true},
      {id:ref2.id,revision:1,play:readDraft(ref2.id,1)!,installed:false},
      {id:ref3.id,revision:1,play:readDraft(ref3.id,1)!,installed:false},
    ];
    const rows=previewTemplateAcrossDrafts('formation',template,targets);
    expect(rows.find(r=>r.id===ref1.id)?.status).toBe('ready');
    expect(rows.find(r=>r.id===ref2.id)?.status).toBe('ready');
    expect(rows.find(r=>r.id===ref3.id)?.status).toBe('blocked');
    expect(rows.find(r=>r.id===ref3.id)?.issue).toMatch(/hash/i);

    const onApply=vi.fn(items=>({applied:items.length,failed:[]}));
    const current=play('mesh');
    render(<FormationPicker play={current} edit={vi.fn()} savedDrafts={targets} onApplyDrafts={onApply}/>);
    fireEvent.click(screen.getByText('Save or reuse a formation'));
    fireEvent.change(screen.getByLabelText('Saved formations'),{target:{value:'Tight pair'}});

    fireEvent.click(screen.getByText('Other saved plays'));
    const multi=within(screen.getByRole('group',{name:'Apply to selected saved plays'}));
    const applyBtn=multi.getByRole('button',{name:/Apply to 0 selected plays/i});
    expect(applyBtn).toBeDisabled();
    expect(multi.getByText(/Practice keeps Rev 1/)).toBeVisible();
    expect(multi.getByText(/Skipped: Choose the middle hash/)).toBeVisible();

    // Check ONLY Slant A (leave Curl B unchecked)
    fireEvent.click(multi.getByRole('checkbox',{name:/Slant A/i}));
    const applyOne=multi.getByRole('button',{name:/Apply to 1 selected play$/i});
    expect(applyOne).not.toBeDisabled();
    fireEvent.click(applyOne);

    expect(onApply).toHaveBeenCalledTimes(1);
    const passed=onApply.mock.calls[0][0];
    expect(passed).toHaveLength(1);
    expect(passed[0].id).toBe(ref1.id);
    expect(passed[0].expectedRevision).toBe(1);
    // Original Rev 1 snapshots remain untouched
    expect(readDraft(ref1.id,1)!.name).toBe('Slant A');
    expect(readDraft(ref2.id,1)!.name).toBe('Curl B');
  });
});
